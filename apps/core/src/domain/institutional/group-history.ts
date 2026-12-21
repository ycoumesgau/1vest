import { and, desc, eq, inArray, or } from 'drizzle-orm'
import { type Rights, readsSensitive } from '../access/authorize'
import { STAFF_RIGHTS } from '../access/policy'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { notFound, type Outcome, ok } from '../outcome'

/**
 * BO-32 « Historique » (D3 v174 `BO-32-historique`): what happened to the group, newest first,
 * for 1vest's staff. Read only; each line keeps who acted, from where, and the reason of an
 * exceptional action (a change by 1vest, BO-34 rule 3).
 *
 * - The group: created from its Salesforce account, its owner set, its list of accesses
 *   confirmed (« Tout est exact »).
 * - Its accesses: each right given, changed or ended, by the team or by 1vest; each invitation
 *   sent, sent again, accepted or revoked.
 * - Its opportunities received from Salesforce.
 * - The powers compliance accepted or refused on its entities: compliance's lines (auth ADR,
 *   `COMPLIANCE_ONLY_LINES`), read by compliance only.
 */

export type GroupHistoryLine = {
  id: string
  action: string
  at: Date
  actorName: string | null
  /** The side the author acts from: the LP's team, 1vest, or a machine (null). */
  actorSide: 'investor' | 'staff' | 'partner' | null
  /** A machine's line: Salesforce, the scheduler. */
  service: string | null
  source: string
  reason: string | null
  /** What the line is about, kept for its filter: access, powers, entities, Salesforce, orders. */
  family: 'access' | 'powers' | 'entities' | 'salesforce' | 'subscriptions'
  /** The person the line is about (the grantee, the invitee), when there is one. */
  person: string | null
  role: string | null
  scope: { kind: 'client_group' | 'holder' | 'subscription'; name: string } | null
  /** The order a line is about (an opportunity received), for its link. */
  subscription: { id: string; reference: string; fund: string; amount: number | null } | null
  /** A change: what the right was (`role`, `scope`) before it. */
  before: { role: string | null; scope: string | null } | null
  /** Whether a change by 1vest rested on the LP's written request. */
  onRequest: boolean
}

const LIMIT = 500

const POWER_LINES = ['file.power_accepted', 'file.power_refused', 'file.power_decision_cancelled']
/** « Entités »: an entity added to the group, its file sent and approved (BO-32 Historique). */
const ENTITY_LINES = ['holder.created', 'file.submitted', 'file.approved']
/** « Souscriptions »: the steps of an order the client and its adviser see too (`ACTIVITY_ACTIONS`). */
const SUBSCRIPTION_LINES = [
  'subscription.signed',
  'subscription.approved',
  'subscription.funded',
  'subscription.units_issued',
  'subscription.rejected',
]

/** `GET /v1/backoffice/client-groups/{id}/history`: the group's lines, newest first. */
export async function groupHistory(
  db: Database,
  rights: Rights,
  groupId: string,
): Promise<Outcome<{ items: GroupHistoryLine[]; createdAt: Date }>> {
  if (
    rights.audience !== 'backoffice' ||
    !rights.staffRoles.some((r) => STAFF_RIGHTS[r].includes('holder.read')) ||
    !/^[0-9a-f-]{36}$/i.test(groupId)
  ) {
    return notFound()
  }
  const [group] = await db
    .select({ id: t.organisation.id, name: t.organisation.legalName, at: t.organisation.createdAt })
    .from(t.organisation)
    .where(and(eq(t.organisation.id, groupId), eq(t.organisation.kind, 'client_group')))
  if (!group) return notFound()
  const holders = await db
    .select({ id: t.holder.id, name: t.organisation.legalName })
    .from(t.holder)
    .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.holder.clientGroupId, groupId))
  const holderIds = holders.map((h) => h.id)
  const subs = await db
    .select({
      id: t.subscription.id,
      reference: t.subscription.reference,
      fund: t.fund.name,
      amount: t.subscription.amount,
    })
    .from(t.subscription)
    .innerJoin(t.fund, eq(t.fund.id, t.subscription.fundId))
    .where(
      or(
        eq(t.subscription.clientGroupId, groupId),
        holderIds.length ? inArray(t.subscription.holderId, holderIds) : undefined,
      ),
    )
  const subIds = subs.map((s) => s.id)
  const inGroup = <C extends { clientGroupId: never; holderId: never; subscriptionId: never }>(
    table: C,
  ) =>
    or(
      eq(table.clientGroupId, groupId as never),
      holderIds.length ? inArray(table.holderId, holderIds as never[]) : undefined,
      subIds.length ? inArray(table.subscriptionId, subIds as never[]) : undefined,
    )
  const grants = await db
    .select({ grant: t.accessGrant, name: t.appUser.displayName })
    .from(t.accessGrant)
    .innerJoin(t.appUser, eq(t.appUser.id, t.accessGrant.userId))
    .where(inGroup(t.accessGrant as never))
  const invitations = await db
    .select()
    .from(t.invitation)
    .where(
      and(
        inArray(t.invitation.kind, ['colleague_by_team_admin', 'lp_by_sales']),
        inGroup(t.invitation as never),
      ),
    )
  const files = holderIds.length
    ? await db
        .select({ id: t.investorFile.id, holderId: t.investorFile.holderId })
        .from(t.investorFile)
        .where(inArray(t.investorFile.holderId, holderIds))
    : []
  const sensitive = readsSensitive(rights)
  const subjects = [
    groupId,
    ...grants.map((g) => g.grant.id),
    ...invitations.map((i) => i.id),
    ...subIds,
    ...holderIds,
    ...files.map((f) => f.id),
  ]
  const rows = await db
    .select({
      id: t.timelineEvent.id,
      subjectId: t.timelineEvent.subjectId,
      subjectType: t.timelineEvent.subjectType,
      action: t.timelineEvent.action,
      at: t.timelineEvent.occurredAt,
      actorName: t.appUser.displayName,
      actorAudience: t.appUser.audience,
      service: t.timelineEvent.actorServiceKind,
      source: t.timelineEvent.source,
      reason: t.timelineEvent.reason,
      before: t.timelineEvent.before,
      after: t.timelineEvent.after,
    })
    .from(t.timelineEvent)
    .leftJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
    .where(
      and(
        inArray(t.timelineEvent.subjectId, subjects),
        inArray(t.timelineEvent.action, [
          'client_group.created',
          'salesforce.account_owner_set',
          // BO-32 « Corriger » the contact, and its values taken back from Salesforce.
          'client_group.contact_corrected',
          'client_group.contact_reset',
          'team.access_reviewed',
          'team.right_changed',
          'team.right_ended',
          'team.changed_by_house',
          'invitation.sent',
          'invitation.resent',
          'invitation.accepted',
          'invitation.revoked',
          'subscription.salesforce.started',
          ...ENTITY_LINES,
          ...SUBSCRIPTION_LINES,
          ...(sensitive ? POWER_LINES : []),
        ]),
      ),
    )
    .orderBy(desc(t.timelineEvent.occurredAt), desc(t.timelineEvent.id))
    .limit(LIMIT)

  const scopeName = (kind: string | null | undefined, id: unknown) => {
    if (typeof id !== 'string') return null
    if (kind === 'client_group') return { kind: 'client_group' as const, name: group.name }
    if (kind === 'holder') {
      const h = holders.find((x) => x.id === id)
      return h ? { kind: 'holder' as const, name: h.name } : null
    }
    const s = subs.find((x) => x.id === id)
    return s ? { kind: 'subscription' as const, name: s.fund } : null
  }
  const ofRow = (row: {
    clientGroupId: string | null
    holderId: string | null
    subscriptionId: string | null
  }) =>
    row.subscriptionId
      ? scopeName('subscription', row.subscriptionId)
      : row.holderId
        ? scopeName('holder', row.holderId)
        : scopeName('client_group', row.clientGroupId)
  const text = (v: unknown) => (typeof v === 'string' ? v : null)

  // An invitation by 1vest is one line, « invité par 1vest »: its reason and the LP's request,
  // recorded beside `invitation.sent` as `team.changed_by_house`, are carried onto it.
  const houseInvite = new Map(
    rows
      .filter(
        (r) =>
          r.action === 'team.changed_by_house' && invitations.some((i) => i.id === r.subjectId),
      )
      .map((r) => [r.subjectId, r]),
  )
  const kept = rows.filter(
    (r) => !(r.action === 'team.changed_by_house' && houseInvite.get(r.subjectId) === r),
  )
  const items: GroupHistoryLine[] = kept.map((r) => {
    const after = (r.after ?? {}) as Record<string, unknown>
    const before = (r.before ?? {}) as Record<string, unknown>
    const grant = grants.find((g) => g.grant.id === r.subjectId)
    const invitation = invitations.find((i) => i.id === r.subjectId)
    const sub = subs.find((s) => s.id === r.subjectId)
    const base = {
      id: r.id,
      action: r.action,
      at: r.at,
      actorName: r.actorName,
      actorSide: r.actorAudience
        ? r.actorAudience === 'backoffice'
          ? ('staff' as const)
          : r.actorAudience
        : null,
      service: r.service,
      source: r.source,
      reason: r.reason,
      person: null as string | null,
      role: null as string | null,
      scope: null as GroupHistoryLine['scope'],
      subscription: null as GroupHistoryLine['subscription'],
      before: null as GroupHistoryLine['before'],
      onRequest: typeof after.evidenceDocumentId === 'string',
    }
    if (grant) {
      const g = grant.grant
      return {
        ...base,
        family: 'access' as const,
        person: grant.name,
        role: text(after.role) ?? g.role,
        scope: ofRow(g),
        before:
          r.action === 'team.right_changed' ||
          (r.action === 'team.changed_by_house' && typeof after.revokedAt !== 'string')
            ? {
                role: text(before.role),
                scope: scopeName(text(before.scope), before.targetId)?.name ?? null,
              }
            : null,
      }
    }
    if (invitation) {
      const p = invitation.payload as Record<string, unknown>
      const house = r.action === 'invitation.sent' ? houseInvite.get(r.subjectId) : undefined
      return {
        ...base,
        ...(house
          ? {
              reason: house.reason,
              onRequest:
                typeof (house.after as Record<string, unknown> | null)?.evidenceDocumentId ===
                'string',
            }
          : {}),
        family: 'access' as const,
        person: text(p.name),
        role: invitation.grantRole,
        scope: ofRow(invitation),
      }
    }
    if (sub) {
      return {
        ...base,
        family: SUBSCRIPTION_LINES.includes(r.action)
          ? ('subscriptions' as const)
          : ('salesforce' as const),
        subscription: { id: sub.id, reference: sub.reference, fund: sub.fund, amount: sub.amount },
      }
    }
    const holder = holders.find((h) => h.id === r.subjectId)
    const entityFile = files.find((f) => f.id === r.subjectId)
    if (ENTITY_LINES.includes(r.action) && (holder || entityFile)) {
      return {
        ...base,
        family: 'entities' as const,
        scope: scopeName('holder', holder?.id ?? entityFile?.holderId),
      }
    }
    if (POWER_LINES.includes(r.action)) {
      const file = files.find((f) => f.id === r.subjectId)
      return {
        ...base,
        family: 'powers' as const,
        scope: file ? scopeName('holder', file.holderId) : null,
      }
    }
    return {
      ...base,
      family: r.action === 'team.access_reviewed' ? ('access' as const) : ('salesforce' as const),
    }
  })
  return ok({ items, createdAt: group.at })
}
