import { and, desc, eq, gt, isNull, lte, or } from 'drizzle-orm'
import type { Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { parisDay } from '../documents/received'
import { notFound, type Outcome, ok } from '../outcome'

/**
 * « Vous n'avez plus accès au Groupe Montclar » (D1 v257 `GroupeSansEntite`, v260
 * `GroupeSansEntiteRetrait`, #647): what a person whose access to a client group has ended may
 * still read of it. Only for a session that holds no grant in force (on a group, an entity or an
 * order): its most recently ended grant reached through a client group, one of the group's
 * entities or one of their orders. The group's name, the day it ended, who set its end at the
 * invitation or who withdrew it and the planned end, and the names of the team's administrators
 * to ask; nothing of an entity, an order or a document, and never an address. The rules are
 * `docs/adr/2026-12-03-ended-access.md`'s.
 */
export type EndedAccess = {
  group: { id: string; name: string }
  /** The day the access ended: its withdrawal's (Paris), else the last day of its planned end. */
  endedAt: string
  /** Withdrawn before its planned end, or with none (v260), rather than ended at its date. */
  revoked: boolean
  /** The last day the access was to hold, set at the invitation; null for none. */
  endsAt: string | null
  /** Who set the access, and its end, at the invitation (`granted_by`); null when unknown. */
  setBy: string | null
  /** Who withdrew it, from the grant's last timeline row; null when not withdrawn or unknown. */
  revokedBy: string | null
  /** The group's team administrators in force, by name, to ask for an access again. */
  admins: string[]
}

type Grant = typeof t.accessGrant.$inferSelect

/** Withdrawn before its planned end, or with none: one that had already ended ended at its date. */
const withdrawn = (g: Grant) =>
  g.revokedAt !== null && (g.endsAt === null || g.revokedAt < g.endsAt)
const endOf = (g: Grant) => (withdrawn(g) ? g.revokedAt : (g.endsAt ?? g.revokedAt)) as Date

/**
 * The last day a planned end lets the access hold: it is stored as the start of the next day
 * (UTC), « the right holds through its last day » (`invitations/service.ts`, `endOfDay`).
 */
export const lastDay = (endsAt: Date) => new Date(endsAt.getTime() - 1).toISOString().slice(0, 10)

export async function endedAccess(
  db: Database,
  rights: Rights,
  now: Date = new Date(),
): Promise<Outcome<EndedAccess>> {
  // A grant in force on anything: the space, not this state.
  if (rights.audience !== 'investor' || rights.grants.length > 0) return notFound()
  const own = await db.select().from(t.accessGrant).where(eq(t.accessGrant.userId, rights.userId))
  // Not withdrawn and not ended: in force, or still to come; either way, not an access that ended.
  // Read again at this read's own instant, so that a grant starting between the session's rights
  // and this read counts as in force.
  if (own.some((g) => g.revokedAt === null && (!g.endsAt || g.endsAt > now))) return notFound()
  // Withdrawn before it started, a grant never gave an access: none ended.
  const ended = own.filter(
    (g) =>
      !(g.revokedAt !== null && g.revokedAt <= g.startsAt) &&
      (g.revokedAt !== null || (g.endsAt !== null && g.endsAt <= now)),
  )
  // The most recent end first, then by id so that two equal ends always answer the same; the
  // first that reaches a client group answers.
  ended.sort((a, b) => endOf(b).getTime() - endOf(a).getTime() || a.id.localeCompare(b.id))
  for (const grant of ended) {
    const groupId = await groupOf(db, grant)
    if (!groupId) continue
    const [group] = await db
      .select({ id: t.organisation.id, name: t.organisation.legalName })
      .from(t.organisation)
      .where(and(eq(t.organisation.id, groupId), eq(t.organisation.kind, 'client_group')))
    if (!group) continue
    const revoked = withdrawn(grant)
    return ok({
      group,
      endedAt: revoked ? parisDay(grant.revokedAt as Date) : lastDay(grant.endsAt as Date),
      revoked,
      endsAt: grant.endsAt ? lastDay(grant.endsAt) : null,
      setBy: grant.grantedBy ? await nameOf(db, grant.grantedBy) : null,
      revokedBy: revoked ? await revokerOf(db, grant.id) : null,
      admins: await adminsOf(db, groupId, now),
    })
  }
  return notFound()
}

/**
 * The client group a grant reaches: its own, its entity's, or its order's: the order's entity's,
 * else, for an order with no entity yet, the order's own group (as `authorize` places it).
 */
async function groupOf(db: Database, grant: Grant) {
  if (grant.clientGroupId) return grant.clientGroupId
  if (grant.holderId) return holderGroup(db, grant.holderId)
  if (!grant.subscriptionId) return null
  const [sub] = await db
    .select({ holderId: t.subscription.holderId, groupId: t.subscription.clientGroupId })
    .from(t.subscription)
    .where(eq(t.subscription.id, grant.subscriptionId))
  if (!sub) return null
  return sub.holderId ? holderGroup(db, sub.holderId) : sub.groupId
}

async function holderGroup(db: Database, holderId: string) {
  const [holder] = await db
    .select({ groupId: t.holder.clientGroupId })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  return holder?.groupId ?? null
}

async function nameOf(db: Database, userId: string) {
  const [user] = await db
    .select({ name: t.appUser.displayName })
    .from(t.appUser)
    .where(eq(t.appUser.id, userId))
  return user?.name ?? null
}

/**
 * Who withdrew a grant: the person of its last timeline row, the withdrawal the one write path
 * records; none when that row has no person (a withdrawal by the system).
 */
async function revokerOf(db: Database, grantId: string) {
  const [row] = await db
    .select({ actor: t.timelineEvent.actorUserId })
    .from(t.timelineEvent)
    .where(
      and(eq(t.timelineEvent.subjectType, 'access_grant'), eq(t.timelineEvent.subjectId, grantId)),
    )
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  return row?.actor ? nameOf(db, row.actor) : null
}

/**
 * The group's team administrators in force, by name: a `team_admin` grant on the group or on one
 * of its entities, as the invitations service counts them (`teamAdminsOf`), not withdrawn,
 * started and not ended; a disabled user counts for none.
 */
export async function adminsOf(db: Database, groupId: string, now: Date) {
  const rows = await db
    .select({ name: t.appUser.displayName })
    .from(t.accessGrant)
    .innerJoin(t.appUser, eq(t.appUser.id, t.accessGrant.userId))
    .leftJoin(t.holder, eq(t.holder.id, t.accessGrant.holderId))
    .where(
      and(
        eq(t.accessGrant.role, 'team_admin'),
        or(eq(t.accessGrant.clientGroupId, groupId), eq(t.holder.clientGroupId, groupId)),
        isNull(t.accessGrant.revokedAt),
        lte(t.accessGrant.startsAt, now),
        or(isNull(t.accessGrant.endsAt), gt(t.accessGrant.endsAt, now)),
        isNull(t.appUser.disabledAt),
      ),
    )
  return [...new Set(rows.map((r) => r.name))].sort((a, b) => a.localeCompare(b, 'fr'))
}
