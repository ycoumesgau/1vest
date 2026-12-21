import { and, asc, desc, eq, gt, inArray, isNull, lte, or, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import type { Rights } from '../access/authorize'
import { STAFF_RIGHTS } from '../access/policy'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { SALESFORCE_SILENCE_MS } from '../integrations/read'
import { notFound, type Outcome, ok } from '../outcome'
import { TERMINAL } from '../subscriptions/machine'
import { type ContactValues, type GroupContact, readContact } from './onevest-contact'

/**
 * BO-32 « Fiche groupe client » (D3 v174 `BO-32-groupe`, v226 `BO-32-groupe-etats`): what the
 * head of the group's record and its « Salesforce » tab read, for 1vest's staff (every role
 * that reads holders). The entities, the subscriptions and the team are read by their own routes
 * (`holders/{id}`, `subscriptions?holderId=`, `client-groups/{id}/team`), each with its rights.
 *
 * - People (« 6, dont 5 avec un accès »): the people of the entities' files (their links, not
 *   rejected, not removed) and the users with a right in force on the group, an entity or one of
 *   their subscriptions, counted once each; those with a right are « avec un accès ».
 * - The Salesforce account: none when the group was made in 1vest (no `salesforceId`); its last
 *   exchange is the link's (BO-93): synchronised while Salesforce read `core` within the hour,
 *   failed past it, with the last read that succeeded.
 */

export type GroupRecord = {
  group: { id: string; name: string; createdAt: Date; salesforceId: string | null }
  counts: { entities: number; people: number; withAccess: number }
  /**
   * « Entités » (D3 v226 `BO-32-groupe-etats` 1): each entity, its legal form, its current file
   * and when it was approved, its subscriptions under way and done, and the funds it holds.
   */
  entities: {
    holderId: string
    name: string
    legalForm: string | null
    file: { status: string; approvedAt: Date | null } | null
    subscriptions: { open: number; done: number }
    funds: number
  }[]
  /** The group's team administrators in force (« Administrateur de l'équipe »). */
  admins: string[]
  /** The sales user who owns the group: the Salesforce account's owner (« Propriétaire »). */
  owner: {
    name: string
    email: string
    phone: string | null
  } | null
  /**
   * « Contact 1vest » as the client's card names it (D3 v226 `BO-32-groupe-etats` 3): the
   * owner's values, or staff's correction; `fromSalesforce`, the account's values a correction
   * hides (« Reprendre les valeurs de Salesforce »); `mayCorrect`, the reader's « Corriger ».
   */
  contact: GroupContact | null
  fromSalesforce: ContactValues | null
  mayCorrect: boolean
  salesforce: {
    state: 'none' | 'synced' | 'failed'
    /** The last exchange with Salesforce, failed or not; null before any. */
    lastAt: Date | null
    /** The last read that succeeded. */
    lastSuccessAt: Date | null
    /** The group's opportunities: its subscriptions Salesforce started. */
    opportunities: {
      subscriptionId: string
      salesforceId: string
      reference: string
      fund: string
      amount: number | null
      currency: string
      status: string
    }[]
  }
}

export type GroupLine = {
  id: string
  name: string
  entities: number
  people: number
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const reads = (rights: Rights) =>
  rights.audience === 'backoffice' &&
  rights.staffRoles.some((r) => STAFF_RIGHTS[r].includes('holder.read'))

/** The people of each group: who is linked to its entities, and who has a right in force. */
async function peopleOf(db: Database, groupIds: string[], now: Date) {
  const out = new Map<string, { people: Set<string>; withAccess: Set<string> }>()
  for (const id of groupIds) out.set(id, { people: new Set(), withAccess: new Set() })
  if (groupIds.length === 0) return out
  const today = now.toISOString().slice(0, 10)
  const linked = await db
    .select({ groupId: t.holder.clientGroupId, personId: t.relationship.fromPersonId })
    .from(t.relationship)
    .innerJoin(t.holder, eq(t.holder.organisationId, t.relationship.toOrganisationId))
    .where(
      and(
        inArray(t.holder.clientGroupId, groupIds),
        sql`${t.relationship.fromPersonId} IS NOT NULL`,
        sql`${t.relationship.status}::text NOT IN ('rejected')`,
        isNull(t.relationship.removedAt),
        or(isNull(t.relationship.endsOn), sql`${t.relationship.endsOn} >= ${today}`),
      ),
    )
  for (const r of linked) {
    if (r.groupId && r.personId) out.get(r.groupId)?.people.add(`p:${r.personId}`)
  }
  const h = alias(t.holder, 'gh')
  const s = alias(t.subscription, 'gs')
  const sh = alias(t.holder, 'gsh')
  const groupOf = sql<string>`coalesce(${t.accessGrant.clientGroupId}, ${h.clientGroupId}, ${s.clientGroupId}, ${sh.clientGroupId})`
  const granted = await db
    .select({ groupId: groupOf, userId: t.accessGrant.userId, personId: t.appUser.personId })
    .from(t.accessGrant)
    .innerJoin(t.appUser, eq(t.appUser.id, t.accessGrant.userId))
    .leftJoin(h, eq(h.id, t.accessGrant.holderId))
    .leftJoin(s, eq(s.id, t.accessGrant.subscriptionId))
    .leftJoin(sh, eq(sh.id, s.holderId))
    .where(
      and(
        isNull(t.accessGrant.revokedAt),
        lte(t.accessGrant.startsAt, now),
        or(isNull(t.accessGrant.endsAt), gt(t.accessGrant.endsAt, now)),
        isNull(t.appUser.disabledAt),
        or(
          inArray(t.accessGrant.clientGroupId, groupIds),
          inArray(h.clientGroupId, groupIds),
          inArray(s.clientGroupId, groupIds),
          inArray(sh.clientGroupId, groupIds),
        ),
      ),
    )
  for (const r of granted) {
    const entry = out.get(r.groupId)
    if (!entry) continue
    const key = r.personId ? `p:${r.personId}` : `u:${r.userId}`
    entry.people.add(key)
    entry.withAccess.add(key)
  }
  return out
}

/**
 * `GET /v1/backoffice/client-groups`: every client group, with its number of entities and of
 * people, for its line in BO-30 (D3 v226 `BO-32-groupe-etats` 7, « 2 entités, 6 personnes »).
 */
export async function listGroups(
  db: Database,
  rights: Rights,
  now: Date = new Date(),
): Promise<Outcome<{ items: GroupLine[] }>> {
  if (!reads(rights)) return notFound()
  const groups = await db
    .select({ id: t.organisation.id, name: t.organisation.legalName })
    .from(t.organisation)
    .where(eq(t.organisation.kind, 'client_group'))
    .orderBy(asc(t.organisation.legalName))
  const ids = groups.map((g) => g.id)
  const entities = ids.length
    ? await db
        .select({ groupId: t.holder.clientGroupId, n: sql<number>`count(*)::int` })
        .from(t.holder)
        .where(inArray(t.holder.clientGroupId, ids))
        .groupBy(t.holder.clientGroupId)
    : []
  const people = await peopleOf(db, ids, now)
  return ok({
    items: groups.map((g) => ({
      id: g.id,
      name: g.name,
      entities: entities.find((e) => e.groupId === g.id)?.n ?? 0,
      people: people.get(g.id)?.people.size ?? 0,
    })),
  })
}

/** `GET /v1/backoffice/client-groups/{id}`: the head of BO-32 and its « Salesforce » tab. */
export async function getGroupRecord(
  db: Database,
  rights: Rights,
  groupId: string,
  now: Date = new Date(),
): Promise<Outcome<GroupRecord>> {
  if (!reads(rights) || !UUID.test(groupId)) return notFound()
  const [group] = await db
    .select({
      id: t.organisation.id,
      name: t.organisation.legalName,
      createdAt: t.organisation.createdAt,
      salesforceId: t.organisation.salesforceId,
      ownerUserId: t.organisation.ownerUserId,
    })
    .from(t.organisation)
    .where(and(eq(t.organisation.id, groupId), eq(t.organisation.kind, 'client_group')))
  if (!group) return notFound()
  const entities = await entitiesOf(db, groupId)
  const people = (await peopleOf(db, [groupId], now)).get(groupId)
  const admins = await db
    .select({ name: t.appUser.displayName })
    .from(t.accessGrant)
    .innerJoin(t.appUser, eq(t.appUser.id, t.accessGrant.userId))
    .where(
      and(
        eq(t.accessGrant.clientGroupId, groupId),
        eq(t.accessGrant.role, 'team_admin'),
        isNull(t.accessGrant.revokedAt),
        lte(t.accessGrant.startsAt, now),
        or(isNull(t.accessGrant.endsAt), gt(t.accessGrant.endsAt, now)),
        isNull(t.appUser.disabledAt),
      ),
    )
    .orderBy(asc(t.accessGrant.startsAt))
  const [owner] = group.ownerUserId
    ? await db
        .select({
          name: t.appUser.displayName,
          email: t.appUser.email,
          contactEmail: t.appUser.contactEmail,
          phone: t.appUser.contactPhone,
        })
        .from(t.appUser)
        .where(
          and(
            eq(t.appUser.id, group.ownerUserId),
            eq(t.appUser.audience, 'backoffice'),
            isNull(t.appUser.disabledAt),
          ),
        )
    : []
  const opportunities = group.salesforceId
    ? await db
        .select({
          subscriptionId: t.subscription.id,
          salesforceId: t.subscription.salesforceId,
          reference: t.subscription.reference,
          fund: t.fund.name,
          amount: t.subscription.amount,
          currency: t.subscription.currency,
          status: t.subscription.status,
        })
        .from(t.subscription)
        .innerJoin(t.fund, eq(t.fund.id, t.subscription.fundId))
        .leftJoin(t.holder, eq(t.holder.id, t.subscription.holderId))
        .where(
          and(
            sql`${t.subscription.salesforceId} IS NOT NULL`,
            or(eq(t.subscription.clientGroupId, groupId), eq(t.holder.clientGroupId, groupId)),
          ),
        )
        .orderBy(desc(t.subscription.createdAt))
    : []
  const link = group.salesforceId ? await salesforceLink(db, now) : null
  const contact = await readContact(db, groupId)
  return ok({
    group: {
      id: group.id,
      name: group.name,
      createdAt: group.createdAt,
      salesforceId: group.salesforceId,
    },
    counts: {
      entities: entities.length,
      people: people?.people.size ?? 0,
      withAccess: people?.withAccess.size ?? 0,
    },
    entities,
    admins: admins.map((a) => a.name),
    owner: owner
      ? { name: owner.name, email: owner.contactEmail ?? owner.email, phone: owner.phone }
      : null,
    contact: contact?.contact ?? null,
    fromSalesforce: contact?.salesforce ?? null,
    mayCorrect: rights.staffRoles.some((r) => STAFF_RIGHTS[r].includes('client_group.contact')),
    salesforce: {
      state: link ? link.state : 'none',
      lastAt: link?.lastAt ?? null,
      lastSuccessAt: link?.lastSuccessAt ?? null,
      opportunities: opportunities.map((o) => ({ ...o, salesforceId: o.salesforceId as string })),
    },
  })
}

/** The group's entities as « Entités » lists them, by name. */
async function entitiesOf(db: Database, groupId: string): Promise<GroupRecord['entities']> {
  const rows = await db
    .select({
      holderId: t.holder.id,
      name: t.organisation.legalName,
      legalForm: t.organisation.legalForm,
    })
    .from(t.holder)
    .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.holder.clientGroupId, groupId))
    .orderBy(asc(t.organisation.legalName))
  const ids = rows.map((r) => r.holderId)
  if (ids.length === 0) return []
  const [files, subs, positions, commitments] = await Promise.all([
    db
      .select({
        holderId: t.investorFile.holderId,
        status: t.investorFile.status,
        approvedAt: t.investorFile.approvedAt,
      })
      .from(t.investorFile)
      .where(and(inArray(t.investorFile.holderId, ids), eq(t.investorFile.isCurrent, 'yes'))),
    db
      .select({ holderId: t.subscription.holderId, status: t.subscription.status })
      .from(t.subscription)
      .where(inArray(t.subscription.holderId, ids)),
    db
      .select({ holderId: t.position.holderId, fundId: t.shareClass.fundId })
      .from(t.position)
      .innerJoin(t.shareClass, eq(t.shareClass.id, t.position.shareClassId))
      .where(and(inArray(t.position.holderId, ids), gt(t.position.unitsScaled, 0))),
    db
      .select({ holderId: t.commitment.holderId, fundId: t.commitment.fundId })
      .from(t.commitment)
      .where(inArray(t.commitment.holderId, ids)),
  ])
  return rows.map((r) => {
    const file = files.find((f) => f.holderId === r.holderId)
    const own = subs.filter((s) => s.holderId === r.holderId)
    const done = own.filter(
      (s) => s.status === 'units_issued' || s.status === 'commitment_confirmed',
    )
    const open = own.filter((s) => !TERMINAL.includes(s.status))
    const funds = new Set(
      [...positions, ...commitments].filter((p) => p.holderId === r.holderId).map((p) => p.fundId),
    )
    return {
      ...r,
      file: file ? { status: file.status, approvedAt: file.approvedAt } : null,
      subscriptions: { open: open.length, done: done.length },
      funds: funds.size,
    }
  })
}

/** The Salesforce link as BO-93 reads it: its last read, and its last call of any kind. */
async function salesforceLink(db: Database, now: Date) {
  const [account] = await db
    .select({ id: t.serviceAccount.id })
    .from(t.serviceAccount)
    .where(and(eq(t.serviceAccount.kind, 'salesforce'), isNull(t.serviceAccount.revokedAt)))
    .limit(1)
  const [read] = account
    ? await db
        .select({ at: t.timelineEvent.occurredAt })
        .from(t.timelineEvent)
        .where(
          and(
            eq(t.timelineEvent.subjectId, account.id),
            eq(t.timelineEvent.action, 'salesforce.changes_read'),
          ),
        )
        .orderBy(desc(t.timelineEvent.occurredAt))
        .limit(1)
    : []
  const [call] = await db
    .select({ at: t.timelineEvent.occurredAt })
    .from(t.timelineEvent)
    .where(eq(t.timelineEvent.actorServiceKind, 'salesforce'))
    .orderBy(desc(t.timelineEvent.occurredAt))
    .limit(1)
  const fresh = read && now.getTime() - read.at.getTime() < SALESFORCE_SILENCE_MS
  return {
    state: fresh ? ('synced' as const) : ('failed' as const),
    lastAt: call?.at ?? read?.at ?? null,
    lastSuccessAt: read?.at ?? null,
  }
}
