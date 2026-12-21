import { and, desc, eq, gt, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm'
import type { GrantRole } from '../access/policy'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { shownAddress } from '../outbox/mailbox'

/**
 * What 1vest's staff read of an LP's team beyond what its administrator reads (BO-32
 * « Personnes et accès », D3 v226 `BO-32-groupe-etats` 2): the accesses revoked and the
 * invitations revoked in the last year, greyed under the active ones with who did it and why
 * ([P] of #1157); each signatory's powers as compliance decided them (« Acceptés », « À
 * accepter », « Refusés »); every address as the back office shows one (issue #160, point 8).
 */

/** How long a revoked access or invitation stays listed. */
const PAST_LISTED_DAYS = 365

type By = { kind: 'onevest' } | { kind: 'member'; name: string }

export type PastAccess = {
  /** A right ended by someone (« Accès révoqué »), or an invitation revoked before it was taken. */
  kind: 'grant_revoked' | 'invitation_revoked'
  /** The grant's or the invitation's id. */
  id: string
  name: string | null
  email: string | null
  role: GrantRole | null
  scope: { kind: 'client_group' | 'holder' | 'subscription'; id: string }
  /** The right's start, or the invitation's sending. */
  since: Date
  /** When it was revoked. */
  at: Date
  by: By
  /** The reason 1vest gave (BO-34 rule 3); an LP's own revocation has none. */
  reason: string | null
}

/** A person's powers on the group's entities as compliance decided them (BO-32 « Pouvoirs »). */
export type Signing = {
  state: 'accepted' | 'pending' | 'refused'
  holderId: string
  /** Accepted: when compliance accepted them; pending: when the piece came; refused: null. */
  at: Date | null
  /** Accepted: the title of the piece they rest on (« Extrait Kbis »). */
  document: string | null
  /** Refused: the reason the team reads (`refusedReason`), when there is one. */
  reason: string | null
}

const byOf = (audience: string | null, name: string | null): By =>
  audience === 'investor' && name ? { kind: 'member', name } : { kind: 'onevest' }

/** The accesses revoked and the invitations revoked in the last year, newest first. */
export async function pastOf(
  db: Database,
  groupId: string,
  holderIds: string[],
  subscriptionIds: string[],
  now: Date,
): Promise<PastAccess[]> {
  const since = new Date(now.getTime() - PAST_LISTED_DAYS * 86_400_000)
  const inGroup = <
    C extends { clientGroupId: unknown; holderId: unknown; subscriptionId: unknown },
  >(
    table: C,
  ) =>
    or(
      eq(table.clientGroupId as never, groupId),
      holderIds.length ? inArray(table.holderId as never, holderIds) : sql`false`,
      subscriptionIds.length ? inArray(table.subscriptionId as never, subscriptionIds) : sql`false`,
    )
  const grants = await db
    .select({ grant: t.accessGrant, name: t.appUser.displayName, email: t.appUser.email })
    .from(t.accessGrant)
    .innerJoin(t.appUser, eq(t.appUser.id, t.accessGrant.userId))
    .where(
      and(
        isNotNull(t.accessGrant.revokedAt),
        gt(t.accessGrant.revokedAt, since),
        inGroup(t.accessGrant),
      ),
    )
  const invitations = await db
    .select()
    .from(t.invitation)
    .where(
      and(
        eq(t.invitation.kind, 'colleague_by_team_admin'),
        isNull(t.invitation.acceptedAt),
        isNotNull(t.invitation.revokedAt),
        gt(t.invitation.revokedAt, since),
        inGroup(t.invitation),
      ),
    )
  const ids = [...grants.map((g) => g.grant.id), ...invitations.map((i) => i.id)]
  if (ids.length === 0) return []
  // A right changed is revoked too, and a new one written: only an end is « Accès révoqué ». An
  // invitation sent again is revoked and replaced: only a revocation is « Invitation révoquée ».
  const events = await db
    .select({
      subjectId: t.timelineEvent.subjectId,
      action: t.timelineEvent.action,
      after: t.timelineEvent.after,
      reason: t.timelineEvent.reason,
      at: t.timelineEvent.occurredAt,
      name: t.appUser.displayName,
      audience: t.appUser.audience,
    })
    .from(t.timelineEvent)
    .leftJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
    .where(
      and(
        inArray(t.timelineEvent.subjectId, ids),
        inArray(t.timelineEvent.action, [
          'team.right_ended',
          'team.changed_by_house',
          'invitation.revoked',
        ]),
      ),
    )
    .orderBy(desc(t.timelineEvent.occurredAt))
  const endOf = (id: string) =>
    events.find(
      (e) =>
        e.subjectId === id &&
        (e.action === 'team.right_ended' ||
          e.action === 'invitation.revoked' ||
          (e.action === 'team.changed_by_house' &&
            typeof (e.after as Record<string, unknown> | null)?.revokedAt === 'string')),
    )
  const out: PastAccess[] = []
  for (const g of grants) {
    const ended = endOf(g.grant.id)
    if (!ended || !g.grant.revokedAt) continue
    out.push({
      kind: 'grant_revoked',
      id: g.grant.id,
      name: g.name,
      email: g.email,
      role: g.grant.role,
      scope: scopeOf(g.grant),
      since: g.grant.startsAt,
      at: g.grant.revokedAt,
      by: byOf(ended.audience, ended.name),
      reason: ended.reason,
    })
  }
  for (const i of invitations) {
    const ended = endOf(i.id)
    if (!ended || !i.revokedAt) continue
    const p = i.payload as Record<string, unknown>
    out.push({
      kind: 'invitation_revoked',
      id: i.id,
      name: typeof p.name === 'string' ? p.name : null,
      email: i.email,
      role: i.grantRole,
      scope: scopeOf(i),
      since: i.createdAt,
      at: i.revokedAt,
      by: byOf(ended.audience, ended.name),
      reason: ended.reason,
    })
  }
  return out.sort((a, b) => b.at.getTime() - a.at.getTime())
}

function scopeOf(row: {
  clientGroupId: string | null
  holderId: string | null
  subscriptionId: string | null
}): PastAccess['scope'] {
  if (row.subscriptionId) return { kind: 'subscription', id: row.subscriptionId }
  if (row.holderId) return { kind: 'holder', id: row.holderId }
  return { kind: 'client_group', id: row.clientGroupId as string }
}

/**
 * Each person's signing links to the group's entities, as compliance decided them: accepted
 * first, then waiting, then refused; a link the team removed is none.
 */
export async function signingOf(
  db: Database,
  personIds: string[],
  groupId: string,
  now: Date,
): Promise<Map<string, Signing[]>> {
  const out = new Map<string, Signing[]>()
  const wanted = [...new Set(personIds)]
  if (wanted.length === 0) return out
  const today = now.toISOString().slice(0, 10)
  const rows = await db
    .select({
      personId: t.relationship.fromPersonId,
      holderId: t.holder.id,
      status: t.relationship.status,
      validatedBy: t.relationship.validatedBy,
      validatedAt: t.relationship.validatedAt,
      createdAt: t.relationship.createdAt,
      declaredAt: t.relationship.declaredAt,
      refusedReason: t.relationship.refusedReason,
      document: t.document.title,
    })
    .from(t.relationship)
    .innerJoin(t.holder, eq(t.holder.organisationId, t.relationship.toOrganisationId))
    .leftJoin(t.document, eq(t.document.id, t.relationship.sourceDocumentId))
    .where(
      and(
        inArray(t.relationship.fromPersonId, wanted),
        eq(t.holder.clientGroupId, groupId),
        inArray(t.relationship.type, ['legal_representative', 'authorised_signatory']),
        isNull(t.relationship.removedAt),
        or(isNull(t.relationship.endsOn), sql`${t.relationship.endsOn} >= ${today}`),
      ),
    )
  const order = { accepted: 0, pending: 1, refused: 2 } as const
  for (const r of rows) {
    if (!r.personId) continue
    const state: Signing['state'] =
      r.status === 'validated' && r.validatedBy !== null
        ? 'accepted'
        : r.status === 'rejected' || r.status === 'to_correct'
          ? 'refused'
          : 'pending'
    const list = out.get(r.personId) ?? []
    list.push({
      state,
      holderId: r.holderId,
      at:
        state === 'accepted'
          ? r.validatedAt
          : state === 'pending'
            ? (r.declaredAt ?? r.createdAt)
            : null,
      document: state === 'accepted' ? r.document : null,
      reason: state === 'refused' ? r.refusedReason : null,
    })
    out.set(
      r.personId,
      list.sort((a, b) => order[a.state] - order[b.state]),
    )
  }
  return out
}

/** An address as the back office shows it (#160): the demo mailbox's in clear, others masked. */
export const houseAddress = (email: string | null, mailbox: string | undefined) =>
  email ? shownAddress(email, mailbox) : null
