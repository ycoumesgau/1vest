import { and, desc, eq, gt, inArray, isNotNull, isNull, lte, or } from 'drizzle-orm'
import type { Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { administratorsOf } from '../institutional/tunnel'
import { atomically, forbidden, invalid, notFound, type Outcome, ok } from '../outcome'
import { record, type Tx, type Writer } from '../write'

const LOCALES = ['fr', 'en'] as const

/**
 * INV-04, « Bienvenue »: the investor accepts the retail-client notice once and chooses the
 * language (the owner, 2026-11-30). The first acceptance is kept: a later call changes the
 * language only. An investor's own act, never on behalf.
 *
 * `notice: false` (D1 v270 `BienvenueInstit`, #721 point 16): a member of an LP team passes the
 * same gate without the notice, which is not shown to them. It records `user.welcomed`, never
 * `user.notice_accepted`, and is refused to anyone who is not a member of a client group (a grant
 * on the group, or on one of its legal entities). The gate's date is the first pass, whichever
 * way; a later call with the notice by one who passed without records its acceptance once.
 * `notice` must be a boolean when given. Widened after D1 (suite) v4 (#721 point 16, #723 point
 * 17): an outside adviser too, one whose only investor grants are subscription-scope grants in
 * force, one of them on an LP's subscription (a legal entity's, or the group's before its entity
 * is chosen); expired, the grant is gone and the call is refused.
 */
export async function acceptWelcome(
  db: Database,
  w: Writer,
  locale: unknown,
  notice: unknown = true,
): Promise<Outcome<{ noticeAcceptedAt: Date; locale: 'fr' | 'en' }>> {
  if (w.rights.audience !== 'investor' || w.onBehalfOfHolderId) return forbidden()
  const chosen = LOCALES.find((l) => l === locale)
  if (!chosen) return invalid({ locale: 'fr|en' })
  if (notice !== true && notice !== false) return invalid({ notice: 'boolean' })
  if (!notice && !(await inClientGroup(db, w.rights)) && !(await outsideAdviser(db, w.rights))) {
    return forbidden()
  }
  return atomically(db, async (tx) => {
    const [user] = await tx
      .select({ acceptedAt: t.appUser.noticeAcceptedAt })
      .from(t.appUser)
      .where(eq(t.appUser.id, w.rights.userId))
      .for('update')
    if (!user) return notFound()
    const acceptedAt = user.acceptedAt ?? w.now
    await tx
      .update(t.appUser)
      .set({ noticeAcceptedAt: acceptedAt, locale: chosen, updatedAt: w.now })
      .where(eq(t.appUser.id, w.rights.userId))
    // The notice is accepted once: at the first pass with it, or later by one who passed without
    // it (`user.welcomed`); a seeded account, past the gate with no row, records nothing.
    const action = !user.acceptedAt
      ? notice
        ? 'user.notice_accepted'
        : 'user.welcomed'
      : notice &&
          (await passed(tx, w.rights.userId, 'user.welcomed')) &&
          !(await passed(tx, w.rights.userId, 'user.notice_accepted'))
        ? 'user.notice_accepted'
        : null
    if (action) {
      await record(tx, w, {
        subjectType: 'user',
        subjectId: w.rights.userId,
        action,
        after: { locale: chosen },
      })
    }
    return ok({ noticeAcceptedAt: acceptedAt, locale: chosen })
  })
}

/** Whether the user's timeline holds this action. */
async function passed(db: Tx, userId: string, action: 'user.notice_accepted' | 'user.welcomed') {
  const [row] = await db
    .select({ id: t.timelineEvent.id })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'user'),
        eq(t.timelineEvent.subjectId, userId),
        eq(t.timelineEvent.action, action),
      ),
    )
    .limit(1)
  return Boolean(row)
}

/**
 * A member of a client group: a grant on the group, or on one of its legal entities (a legal
 * entity in no group, an adviser's client company, is not one).
 */
async function inClientGroup(db: Database, rights: Rights): Promise<boolean> {
  if (rights.grants.some((g) => g.scope === 'client_group')) return true
  const holders = rights.grants.filter((g) => g.scope === 'holder').map((g) => g.targetId)
  if (holders.length === 0) return false
  const [entity] = await db
    .select({ id: t.holder.id })
    .from(t.holder)
    .where(
      and(
        inArray(t.holder.id, holders),
        eq(t.holder.type, 'legal_entity'),
        isNotNull(t.holder.clientGroupId),
      ),
    )
    .limit(1)
  return Boolean(entity)
}

/**
 * An outside adviser (#721 point 16 widened): every investor grant in force is on one
 * subscription, and each of them is an LP's: its entity a legal entity of a client group, or,
 * before the entity is chosen, an institutional order. `loadRights` keeps only grants in force:
 * an expired one is none.
 */
async function outsideAdviser(db: Database, rights: Rights): Promise<boolean> {
  if (rights.grants.length === 0 || rights.grants.some((g) => g.scope !== 'subscription')) {
    return false
  }
  // Two grants on one order (a preparer's and a viewer's) are one order.
  const ids = [...new Set(rights.grants.map((g) => g.targetId))]
  const rows = await db
    .select({
      channel: t.subscription.channel,
      type: t.holder.type,
      groupId: t.holder.clientGroupId,
    })
    .from(t.subscription)
    .leftJoin(t.holder, eq(t.holder.id, t.subscription.holderId))
    .where(inArray(t.subscription.id, ids))
  // Every granted subscription an LP's: a grant on a retail order makes this no outside adviser,
  // nor one on the order of a company in no group (an adviser's client, #721 point 19).
  return (
    rows.length === ids.length &&
    rows.every((r) =>
      r.type === null
        ? r.channel === 'institutional'
        : r.type === 'legal_entity' && r.groupId !== null,
    )
  )
}

type Role = 'viewer' | 'preparer' | 'signatory'

/** What « Bienvenue » says to an LP team member, by the reach of their access (#721 point 19). */
export type WelcomeScope =
  | { scope: 'group' }
  | {
      scope: 'entities'
      entities: { holderId: string; name: string }[]
      role: Role
      admins: string[]
      /** The caller's highest role on each entity, by its name (D1 (suite) v22, #723 point 20.8). */
      roles: { entity: string; role: Role }[]
    }
  | {
      scope: 'subscription'
      subscriptionId: string
      role: Role
      group: string
      setBy: string | null
      endsOn: string | null
      fund: string
      entity: string | null
    }

// A team administrator of an entity reads it and manages the team (`policy.ts`): a reader here.
const RANK: Record<string, number> = { viewer: 1, team_admin: 1, preparer: 2, signatory: 3 }
const highest = (roles: string[]) =>
  roles.reduce<Role>((a, b) => ((RANK[b] ?? 0) > (RANK[a] ?? 0) ? (b as Role) : a), 'viewer')

/**
 * The last day a planned end lets the access hold: stored as the start of the next day (UTC), as
 * `ended.ts` reads it.
 */
const lastDay = (endsAt: Date) => new Date(endsAt.getTime() - 1).toISOString().slice(0, 10)

/**
 * `GET me/welcome` (#721 point 19, D1 (suite) v4, v6, v11 `BienvenueInstitPerimetre`): what the
 * LP welcome says, from the session's own grants in force. A grant on a client group: the team's
 * welcome (`BienvenueInstit`), nothing more. Grants on legal entities of a group only: those
 * entities by name, the highest role, the team's administrators. An outside adviser: the order,
 * its group, who opened the access and its last day, the fund and the entity once chosen. Names
 * only, never an address or an account id. Another audience, 403; anyone else (a retail investor), 404.
 */
export async function welcomeScope(
  db: Database,
  rights: Rights,
  now: Date = new Date(),
): Promise<Outcome<WelcomeScope>> {
  if (rights.audience !== 'investor') return forbidden()
  if (rights.grants.some((g) => g.scope === 'client_group')) return ok({ scope: 'group' })
  const held = rights.grants.filter((g) => g.scope === 'holder')
  if (held.length > 0) {
    const rows = await db
      .select({ id: t.holder.id, groupId: t.holder.clientGroupId, name: t.organisation.legalName })
      .from(t.holder)
      .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
      .where(
        and(
          inArray(
            t.holder.id,
            held.map((g) => g.targetId),
          ),
          eq(t.holder.type, 'legal_entity'),
          isNotNull(t.holder.clientGroupId),
        ),
      )
    if (rows.length > 0) {
      const ids = new Set(rows.map((r) => r.id))
      const groups = [...new Set(rows.map((r) => r.groupId as string))]
      const admins: string[] = []
      for (const groupId of groups) {
        for (const a of await administratorsOf(db, groupId, rights.userId, now)) {
          if (!admins.includes(a.name)) admins.push(a.name)
        }
      }
      return ok({
        scope: 'entities',
        entities: rows
          .map((r) => ({ holderId: r.id, name: r.name }))
          .sort((a, b) => a.name.localeCompare(b.name, 'fr')),
        role: highest(held.filter((g) => ids.has(g.targetId)).map((g) => g.role)),
        admins,
        roles: rows
          .map((r) => ({
            entity: r.name,
            role: highest(held.filter((g) => g.targetId === r.id).map((g) => g.role)),
          }))
          .sort((a, b) => a.entity.localeCompare(b.entity, 'fr')),
      })
    }
  }
  if (!(await outsideAdviser(db, rights))) return notFound()
  // The grants in force, read again with their dates and who set them; the most recent answers.
  const grants = await db
    .select()
    .from(t.accessGrant)
    .where(
      and(
        eq(t.accessGrant.userId, rights.userId),
        eq(t.accessGrant.scope, 'subscription'),
        // Only the orders the session's rights hold, and those grants still in force now.
        inArray(
          t.accessGrant.subscriptionId,
          rights.grants.map((g) => g.targetId),
        ),
        isNull(t.accessGrant.revokedAt),
        lte(t.accessGrant.startsAt, now),
        or(isNull(t.accessGrant.endsAt), gt(t.accessGrant.endsAt, now)),
      ),
    )
    .orderBy(desc(t.accessGrant.createdAt), desc(t.accessGrant.id))
  const latest = grants[0]
  if (!latest?.subscriptionId) return notFound()
  const subscriptionId = latest.subscriptionId
  const onOrder = grants.filter((g) => g.subscriptionId === subscriptionId)
  const role = highest(onOrder.map((g) => g.role))
  // Who opened the access: the grant that gives the role, the most recent of them.
  const giving = onOrder.find((g) => g.role === role) ?? latest
  const ends = onOrder.map((g) => g.endsAt)
  const [order] = await db
    .select({
      holderId: t.subscription.holderId,
      ownGroup: t.subscription.clientGroupId,
      fund: t.fund.name,
    })
    .from(t.subscription)
    .innerJoin(t.fund, eq(t.fund.id, t.subscription.fundId))
    .where(eq(t.subscription.id, subscriptionId))
  if (!order) return notFound()
  let entity: string | null = null
  let groupId = order.ownGroup
  if (order.holderId) {
    const [h] = await db
      .select({ name: t.organisation.legalName, groupId: t.holder.clientGroupId })
      .from(t.holder)
      .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
      .where(eq(t.holder.id, order.holderId))
    entity = h?.name ?? null
    groupId = h?.groupId ?? groupId
  }
  const group = groupId ? await nameOfOrganisation(db, groupId) : null
  if (!group) return notFound()
  return ok({
    scope: 'subscription',
    subscriptionId,
    role,
    group,
    setBy: giving.grantedBy ? await nameOfUser(db, giving.grantedBy) : null,
    endsOn: ends.some((e) => e === null)
      ? null
      : lastDay(new Date(Math.max(...ends.map((e) => (e as Date).getTime())))),
    fund: order.fund,
    entity,
  })
}

async function nameOfOrganisation(db: Database, id: string) {
  const [row] = await db
    .select({ name: t.organisation.legalName })
    .from(t.organisation)
    .where(eq(t.organisation.id, id))
  return row?.name ?? null
}

async function nameOfUser(db: Database, id: string) {
  const [row] = await db
    .select({ name: t.appUser.displayName })
    .from(t.appUser)
    .where(eq(t.appUser.id, id))
  return row?.name ?? null
}
