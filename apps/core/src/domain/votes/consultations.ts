import {
  type AnyColumn,
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  notInArray,
  or,
  type SQL,
  sql,
} from 'drizzle-orm'
import { authorize, holderScope, type Rights } from '../access/authorize'
import { digest, newCode, seal } from '../auth/secrets'
import { personaOf } from '../auth/signIn'
import type { Database } from '../db/client'
import { currentVisitor, UUID } from '../db/context'
import * as t from '../db/schema'
import { visible } from '../demo/visitors'
import {
  atomically,
  forbidden,
  invalid,
  notFound,
  type Outcome,
  ok,
  tooMany,
  wrongStatus,
} from '../outcome'
import { holderNames } from '../reads'
import {
  CODE_VALID_MINUTES,
  CODES_PER_ORDER_PER_HOUR,
  checkConfirmation,
  consumeConfirmation,
  maskAddress,
  spendCodes,
} from '../signing/service'
import { record, type Writer } from '../write'

/**
 * Votes of a fund's holders (INV-28, INV-29; back-office PRD BO-82; D1 `AssembleesVotes`,
 * `Consultation`, `ConsultationVotee`, `ConsultationResultat`): what an investor reads of a
 * fund's assemblies and consultations, and her entity's vote, cast once by one of its signatories
 * and confirmed by a code sent by e-mail.
 *
 * A holder's weight is its commitment over the consultation's `commitments_total`, both read
 * when the vote opened. The result is read once the vote is closed, never before, and is a read:
 * the share of the commitments that voted for, against, abstained, or did not vote, with the
 * other holders' invented votes of an example (`resolution.example_*_bp`), marked.
 */

export type Choice = 'for' | 'against' | 'abstain'
export const CHOICES: readonly Choice[] = ['for', 'against', 'abstain']
export type Majority = 'simple' | 'two_thirds' | 'unanimity'
/** `upcoming` (opened, its day not come), `open`, `closed` (its time passed); `draft`, `cancelled`. */
export type ConsultationState = 'draft' | 'upcoming' | 'open' | 'closed' | 'cancelled'

type ConsultationRow = typeof t.consultation.$inferSelect

/** Paris's day of a moment, `YYYY-MM-DD`. */
const parisDay = (at: Date) => at.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })

export function stateOf(c: Pick<ConsultationRow, 'status' | 'opensOn' | 'closesAt'>, now: Date) {
  if (c.status === 'draft' || c.status === 'cancelled') return c.status
  if (c.closesAt && c.closesAt.getTime() <= now.getTime()) return 'closed'
  if (c.opensOn && c.opensOn > parisDay(now)) return 'upcoming'
  return 'open'
}

/**
 * The share of the commitments, in parts per million, of each answer to a resolution: the
 * example's invented votes of the other holders, and the votes cast, each weighing its
 * commitment over the total. `novote` is the rest. Adopted by the majority the middle office
 * chose, never inferred: more than half, at least two thirds, or all of the commitments.
 */
export function tally(
  total: number,
  example: { forBp: number | null; againstBp: number | null; abstainBp: number | null },
  cast: { choice: string; amount: number }[],
  majority: string,
) {
  const T = BigInt(total)
  // Each share as a numerator over 10 000 × total, exact.
  const share = (bp: number | null, choice: Choice) =>
    BigInt(bp ?? 0) * T +
    cast.filter((c) => c.choice === choice).reduce((n, c) => n + BigInt(c.amount) * 10_000n, 0n)
  const forN = share(example.forBp, 'for')
  const againstN = share(example.againstBp, 'against')
  const abstainN = share(example.abstainBp, 'abstain')
  const whole = 10_000n * T
  const ppm = (n: bigint) => Number((n * 1_000_000n + whole / 2n) / whole)
  const adopted =
    majority === 'unanimity'
      ? forN >= whole
      : majority === 'two_thirds'
        ? 3n * forN >= 2n * whole
        : 2n * forN > whole
  const votedN = forN + againstN + abstainN
  return {
    for: ppm(forN),
    against: ppm(againstN),
    abstain: ppm(abstainN),
    novote: Math.max(0, 1_000_000 - ppm(votedN)),
    adopted,
  }
}

/** `amount` over `total` in parts per million, rounded half up, exact. */
export function ppmOf(amount: number, total: number) {
  const T = BigInt(total)
  return Number((BigInt(amount) * 1_000_000n + T / 2n) / T)
}

/** The holders the session reads, of those that vote in these consultations. */
async function scopedVoters(db: Database, rights: Rights, consultationIds: string[]) {
  if (consultationIds.length === 0) return []
  return db
    .select({
      consultationId: t.consultationVoter.consultationId,
      holderId: t.consultationVoter.holderId,
      commitmentAmount: t.consultationVoter.commitmentAmount,
    })
    .from(t.consultationVoter)
    .innerJoin(t.holder, eq(t.holder.id, t.consultationVoter.holderId))
    .where(
      and(
        inArray(t.consultationVoter.consultationId, consultationIds),
        holderScope(rights, 'holder.read'),
        visible([t.holder.visitorId]),
      ),
    )
}

/** The holders among these that the session votes for (a signatory's right on each). */
async function votingHolders(db: Database, rights: Rights, holderIds: string[]) {
  if (holderIds.length === 0) return new Set<string>()
  const rows = await db
    .select({ id: t.holder.id })
    .from(t.holder)
    .where(and(inArray(t.holder.id, holderIds), holderScope(rights, 'consultation.vote')))
  return new Set(rows.map((r) => r.id))
}

/**
 * The votes a request reads as cast: the seed's (no mark) and its own visitor's, never another
 * visitor's, whatever the display switch (`docs/adr/2026-12-14-consultations-and-votes.md`,
 * Limits): each visitor of a profile votes once, and a result never adds two visits' votes.
 */
export function castHere(mark: AnyColumn | SQL): SQL {
  const own = currentVisitor()?.visitor
  return own && UUID.test(own)
    ? sql`(${mark} IS NULL OR ${mark} = ${own}::uuid)`
    : sql`(${mark} IS NULL)`
}

export async function votesOf(db: Database, consultationIds: string[], holderIds?: string[]) {
  if (consultationIds.length === 0) return []
  return db
    .select({
      consultationId: t.consultationVote.consultationId,
      resolutionId: t.consultationVote.resolutionId,
      holderId: t.consultationVote.holderId,
      choice: t.consultationVote.choice,
      votedBy: t.consultationVote.votedBy,
      votedByName: t.appUser.displayName,
      votedAt: t.consultationVote.votedAt,
    })
    .from(t.consultationVote)
    .innerJoin(t.appUser, eq(t.appUser.id, t.consultationVote.votedBy))
    .where(
      and(
        inArray(t.consultationVote.consultationId, consultationIds),
        castHere(t.consultationVote.visitorId),
        ...(holderIds ? [inArray(t.consultationVote.holderId, holderIds)] : []),
      ),
    )
}

export async function fundNames(db: Database, ids: string[]) {
  if (ids.length === 0) return new Map<string, string>()
  const rows = await db
    .select({ id: t.fund.id, name: t.fund.name })
    .from(t.fund)
    .where(inArray(t.fund.id, ids))
  return new Map(rows.map((r) => [r.id, r.name]))
}

export type AssemblyItem = {
  id: string
  fund: { id: string; name: string }
  holders: { id: string; name: string }[]
  date: string
  status: 'announced' | 'held' | 'cancelled'
  /** « Assemblée annuelle », « extraordinaire »; null, « Assemblée ». */
  type: 'annual' | 'extraordinary' | null
  example: boolean
  /** Absent until 1vest files it (BO-82): D1 (suite) v57 « Convocation à venir ». */
  convocation: { id: string } | null
  minutes: { id: string } | null
  /** D1 (suite) v57 `AssembleesVotesEtats` 5: « Annulée le … : <reason> ». */
  cancelled: { at: string; reason: string } | null
}

export type ConsultationItem = {
  id: string
  fund: { id: string; name: string }
  assemblyId: string | null
  state: 'open' | 'closed'
  opensOn: string | null
  closesAt: string | null
  resolutions: number
  example: boolean
  /** The session's entities that vote in it: whether the session signs for each, and its vote. */
  holders: { id: string; name: string; canVote: boolean; voted: { at: string } | null }[]
  /** Once closed: how many resolutions were adopted, of how many. */
  result: { adopted: number; of: number } | null
}

/** A subscription that has not ended: an entity's commitment to come (D1 (suite) v57 2 a). */
const ENDED = ['cancelled', 'rejected', 'units_issued', 'commitment_confirmed'] as const

/**
 * INV-29 « Assemblées et votes » (D1 v269 `AssembleesVotes`, (suite) v57 `AssembleesVotesEtats`):
 * the consultations of the session's entities, open or closed, and the assemblies of the funds
 * they are committed to, with their convocation and minutes, cancelled ones included. Every row
 * of the scope, unfiltered: the page filters, and counts each option and the scope.
 */
export async function listAssemblies(
  db: Database,
  rights: Rights,
  now = new Date(),
): Promise<
  Outcome<{
    consultations: ConsultationItem[]
    assemblies: AssemblyItem[]
    funds: { id: string; name: string }[]
    /** Every entity of the scope; `ongoing`, the funds of its subscriptions in progress. */
    entities: { id: string; name: string; ongoing: string[] }[]
    toVote: number
  }>
> {
  if (rights.audience !== 'investor') return forbidden()
  // The session's committed entities: an assembly concerns a fund's committed holders.
  const committed = await db
    .selectDistinct({ holderId: t.commitment.holderId, fundId: t.commitment.fundId })
    .from(t.commitment)
    .innerJoin(t.holder, eq(t.holder.id, t.commitment.holderId))
    .where(and(holderScope(rights, 'holder.read'), visible([t.holder.visitorId])))
  const scoped = await db
    .select({ id: t.holder.id })
    .from(t.holder)
    .where(
      and(
        holderScope(rights, 'holder.read'),
        visible([t.holder.visitorId]),
        isNotNull(t.holder.organisationId),
      ),
    )
  const ongoing = await db
    .select({ holderId: t.subscription.holderId, fundId: t.subscription.fundId })
    .from(t.subscription)
    .innerJoin(t.holder, eq(t.holder.id, t.subscription.holderId))
    .where(
      and(
        holderScope(rights, 'holder.read'),
        visible([t.holder.visitorId]),
        isNotNull(t.holder.organisationId),
        notInArray(t.subscription.status, [...ENDED]),
      ),
    )
  const holderIds = [...new Set([...committed.map((c) => c.holderId), ...scoped.map((h) => h.id)])]
  const fundIds = [...new Set(committed.map((c) => c.fundId))]
  const [names, funds] = await Promise.all([
    holderNames(db, holderIds),
    fundNames(db, [...new Set([...fundIds, ...ongoing.map((o) => o.fundId)])]),
  ])

  const consultations =
    fundIds.length === 0
      ? []
      : await db
          .select()
          .from(t.consultation)
          .where(and(inArray(t.consultation.fundId, fundIds), eq(t.consultation.status, 'open')))
          .orderBy(asc(t.consultation.closesAt))
  const ids = consultations.map((c) => c.id)
  const voters = await scopedVoters(db, rights, ids)
  const voterIds = [...new Set(voters.map((v) => v.holderId))]
  const [canVote, cast, resolutions] = await Promise.all([
    votingHolders(db, rights, voterIds),
    votesOf(db, ids, voterIds),
    ids.length === 0
      ? []
      : db
          .select()
          .from(t.resolution)
          .where(inArray(t.resolution.consultationId, ids))
          .orderBy(asc(t.resolution.rank)),
  ])
  // A closed consultation's result needs every holder's vote, not only the session's.
  const closedIds = consultations.filter((c) => stateOf(c, now) === 'closed').map((c) => c.id)
  const all = await everyVote(db, closedIds)
  const items: ConsultationItem[] = []
  for (const c of consultations) {
    const state = stateOf(c, now)
    // Before its day, nothing is asked yet (BO-82 opens it on its day).
    if (state !== 'open' && state !== 'closed') continue
    const mine = voters.filter((v) => v.consultationId === c.id)
    if (mine.length === 0) continue
    const own = resolutions.filter((r) => r.consultationId === c.id)
    const total = c.commitmentsTotal ?? 0
    items.push({
      id: c.id,
      fund: { id: c.fundId, name: funds.get(c.fundId) ?? '' },
      assemblyId: c.fundEventId,
      state,
      opensOn: c.opensOn,
      closesAt: c.closesAt?.toISOString() ?? null,
      resolutions: own.length,
      example: c.example,
      holders: mine.map((v) => {
        const vote = cast.find((x) => x.consultationId === c.id && x.holderId === v.holderId)
        return {
          id: v.holderId,
          name: names.get(v.holderId) ?? '',
          canVote: canVote.has(v.holderId),
          voted: vote ? { at: vote.votedAt.toISOString() } : null,
        }
      }),
      result:
        state === 'closed' && total > 0
          ? {
              adopted: own.filter((r) => resultOf(r, total, all).adopted).length,
              of: own.length,
            }
          : null,
    })
  }

  const events =
    fundIds.length === 0
      ? []
      : await db
          .select()
          .from(t.fundEvent)
          .where(and(eq(t.fundEvent.kind, 'assembly'), inArray(t.fundEvent.fundId, fundIds)))
          .orderBy(desc(t.fundEvent.dueDate))
  const assemblies: AssemblyItem[] = []
  for (const e of events) {
    const concerned = committed.filter((c) => c.fundId === e.fundId).map((c) => c.holderId)
    if (concerned.length === 0) continue
    assemblies.push({
      id: e.id,
      fund: { id: e.fundId, name: funds.get(e.fundId) ?? '' },
      holders: concerned.map((id) => ({ id, name: names.get(id) ?? '' })),
      date: e.dueDate,
      status: e.status as AssemblyItem['status'],
      type: e.assemblyType as AssemblyItem['type'],
      example: e.example,
      convocation: e.noticeDocumentId ? { id: e.noticeDocumentId } : null,
      minutes: e.minutesDocumentId ? { id: e.minutesDocumentId } : null,
      cancelled:
        e.status === 'cancelled' && e.cancelledAt
          ? { at: e.cancelledAt.toISOString(), reason: e.cancelReason ?? '' }
          : null,
    })
  }
  const toVote = items
    .filter((c) => c.state === 'open')
    .reduce((n, c) => n + c.holders.filter((h) => h.canVote && !h.voted).length, 0)
  const entityIds = [...new Set([...committed.map((c) => c.holderId), ...scoped.map((h) => h.id)])]
  return ok({
    consultations: items,
    assemblies,
    funds: [...new Set([...fundIds, ...ongoing.map((o) => o.fundId)])]
      .map((id) => ({ id, name: funds.get(id) ?? '' }))
      .sort((a, b) => a.name.localeCompare(b.name, 'fr')),
    entities: entityIds
      .map((id) => ({
        id,
        name: names.get(id) ?? '',
        ongoing: [
          ...new Set(
            ongoing.filter((o) => o.holderId === id).map((o) => funds.get(o.fundId) ?? ''),
          ),
        ],
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'fr')),
    toVote,
  })
}

/** Every holder's vote in these consultations, with its weight: the result, once closed. */
export async function everyVote(db: Database, consultationIds: string[]) {
  if (consultationIds.length === 0) return []
  return db
    .select({
      resolutionId: t.consultationVote.resolutionId,
      choice: t.consultationVote.choice,
      amount: t.consultationVoter.commitmentAmount,
    })
    .from(t.consultationVote)
    .innerJoin(
      t.consultationVoter,
      and(
        eq(t.consultationVoter.consultationId, t.consultationVote.consultationId),
        eq(t.consultationVoter.holderId, t.consultationVote.holderId),
      ),
    )
    .where(
      and(
        inArray(t.consultationVote.consultationId, consultationIds),
        castHere(t.consultationVote.visitorId),
      ),
    )
}

export function resultOf(
  r: typeof t.resolution.$inferSelect,
  total: number,
  all: { resolutionId: string; choice: string; amount: number }[],
) {
  return tally(
    total,
    { forBp: r.exampleForBp, againstBp: r.exampleAgainstBp, abstainBp: r.exampleAbstainBp },
    all.filter((x) => x.resolutionId === r.id),
    r.majority,
  )
}

/** The votes the session's entities still have to give, for the menu (D1 v286 « payer-voter »). */
export async function votesToGive(db: Database, rights: Rights, now = new Date()) {
  if (rights.audience !== 'investor') return 0
  const rows = await db
    .select({ consultation: t.consultation, holderId: t.consultationVoter.holderId })
    .from(t.consultationVoter)
    .innerJoin(t.consultation, eq(t.consultation.id, t.consultationVoter.consultationId))
    .innerJoin(t.holder, eq(t.holder.id, t.consultationVoter.holderId))
    .where(
      and(
        eq(t.consultation.status, 'open'),
        holderScope(rights, 'consultation.vote'),
        visible([t.holder.visitorId]),
        sql`NOT EXISTS (SELECT 1 FROM app.consultation_vote v
              WHERE v.consultation_id = ${t.consultationVoter.consultationId}
                AND v.holder_id = ${t.consultationVoter.holderId}
                AND ${castHere(sql.raw('v.visitor_id'))})`,
      ),
    )
  return rows.filter((r) => stateOf(r.consultation, now) === 'open').length
}

export type ConsultationDetail = {
  id: string
  fund: { id: string; name: string }
  assembly: { id: string; date: string } | null
  state: ConsultationState
  opensOn: string | null
  closesAt: string | null
  openedAt: string | null
  example: boolean
  letter: { id: string } | null
  commitmentsTotal: number | null
  /** The session's entities that vote in it. */
  voters: {
    holderId: string
    name: string
    commitmentAmount: number
    /** Its weight, in parts per million of the commitments. */
    weightPpm: number
    /** The session signs for it (a signatory's grant), whatever the vote's state. */
    signatory: boolean
    /** The session can confirm its vote now: signatory, open, not yet voted. */
    canVote: boolean
    /** Who signs for it in its team (D1 (suite) v57 7 a: « Pour … : Hugues Montclar »). */
    signatories: { id: string; name: string; me: boolean }[]
    /** Who manages its team, and whether the session does (7 c, « Équipe et droits »). */
    teamAdmins: { id: string; name: string; me: boolean }[]
    vote: { at: string; by: { id: string; name: string; me: boolean } } | null
  }[]
  /** The session's entities with no commitment in the fund: they do not vote. */
  notConcerned: { id: string; name: string }[]
  resolutions: {
    id: string
    rank: number
    title: string
    text: string
    textDocument: { id: string } | null
    majority: Majority
    /** The choice of each of the session's entities that voted. */
    choices: Record<string, Choice>
    /** Once closed: the shares, in parts per million of the commitments, and whether adopted. */
    result: ReturnType<typeof tally> | null
  }[]
}

/**
 * The users with a live grant of these roles on each holder, on the holder itself or on its
 * group: who signs for an entity, who manages its team.
 */
export async function usersWithRole(
  db: Database,
  holderIds: string[],
  role: 'signatory' | 'team_admin',
  now: Date,
) {
  const out = new Map<string, { id: string; name: string }[]>()
  if (holderIds.length === 0) return out
  const rows = await db
    .selectDistinct({
      holderId: t.holder.id,
      userId: t.appUser.id,
      name: t.appUser.displayName,
    })
    .from(t.holder)
    .innerJoin(
      t.accessGrant,
      or(
        eq(t.accessGrant.holderId, t.holder.id),
        and(
          isNotNull(t.holder.clientGroupId),
          eq(t.accessGrant.clientGroupId, t.holder.clientGroupId),
        ),
      ),
    )
    .innerJoin(t.appUser, eq(t.appUser.id, t.accessGrant.userId))
    .where(
      and(
        inArray(t.holder.id, holderIds),
        eq(t.accessGrant.role, role),
        isNull(t.accessGrant.revokedAt),
        sql`${t.accessGrant.startsAt} <= ${now.toISOString()}::timestamptz`,
        sql`(${t.accessGrant.endsAt} IS NULL OR ${t.accessGrant.endsAt} > ${now.toISOString()}::timestamptz)`,
      ),
    )
    .orderBy(asc(t.appUser.displayName))
  for (const r of rows) {
    const list = out.get(r.holderId) ?? []
    list.push({ id: r.userId, name: r.name ?? '' })
    out.set(r.holderId, list)
  }
  return out
}

/** INV-28: one consultation, as the session's entities that vote in it read it. */
export async function getConsultation(
  db: Database,
  rights: Rights,
  id: string,
  now = new Date(),
): Promise<Outcome<ConsultationDetail>> {
  if (rights.audience !== 'investor') return forbidden()
  const [c] = await db.select().from(t.consultation).where(eq(t.consultation.id, id))
  // A draft is the middle office's; a cancelled vote is gone (BO-82).
  if (!c || c.status !== 'open') return notFound()
  const state = stateOf(c, now)
  // Before its day, it is not asked yet.
  if (state === 'upcoming') return notFound()
  const voters = await scopedVoters(db, rights, [c.id])
  if (voters.length === 0) return notFound()
  const holderIds = voters.map((v) => v.holderId)
  const [names, funds, signs, mineCast, resolutions, signatories, admins] = await Promise.all([
    holderNames(db, holderIds),
    fundNames(db, [c.fundId]),
    votingHolders(db, rights, holderIds),
    votesOf(db, [c.id], holderIds),
    db
      .select()
      .from(t.resolution)
      .where(eq(t.resolution.consultationId, c.id))
      .orderBy(asc(t.resolution.rank)),
    usersWithRole(db, holderIds, 'signatory', now),
    usersWithRole(db, holderIds, 'team_admin', now),
  ])
  // The session's other entities, which do not vote here (D1 `Consultation`'s banner).
  const others = await db
    .select({ id: t.holder.id })
    .from(t.holder)
    .where(
      and(
        holderScope(rights, 'holder.read'),
        visible([t.holder.visitorId]),
        sql`${t.holder.id} NOT IN (SELECT holder_id FROM app.consultation_voter WHERE consultation_id = ${c.id})`,
        isNotNull(t.holder.organisationId),
      ),
    )
  const otherNames = await holderNames(
    db,
    others.map((o) => o.id),
  )
  let assembly: ConsultationDetail['assembly'] = null
  if (c.fundEventId) {
    const [e] = await db
      .select({ id: t.fundEvent.id, date: t.fundEvent.dueDate })
      .from(t.fundEvent)
      .where(eq(t.fundEvent.id, c.fundEventId))
    assembly = e ?? null
  }
  // The result once closed: every holder's vote, never before.
  const all = state === 'closed' ? await everyVote(db, [c.id]) : []
  const total = c.commitmentsTotal ?? 0
  const me = (u: { id: string; name: string }) => ({ ...u, me: u.id === rights.userId })
  return ok({
    id: c.id,
    fund: { id: c.fundId, name: funds.get(c.fundId) ?? '' },
    assembly,
    state,
    opensOn: c.opensOn,
    closesAt: c.closesAt?.toISOString() ?? null,
    openedAt: c.openedAt?.toISOString() ?? null,
    example: c.example,
    letter: c.letterDocumentId ? { id: c.letterDocumentId } : null,
    commitmentsTotal: c.commitmentsTotal,
    voters: voters.map((v) => {
      const vote = mineCast.find((x) => x.holderId === v.holderId)
      return {
        holderId: v.holderId,
        name: names.get(v.holderId) ?? '',
        commitmentAmount: v.commitmentAmount,
        // Exact past 90 M€ (`Number` would lose cents × 10⁶ above 2⁵³).
        weightPpm: total > 0 ? ppmOf(v.commitmentAmount, total) : 0,
        signatory: signs.has(v.holderId),
        canVote: signs.has(v.holderId) && state === 'open' && !vote,
        signatories: (signatories.get(v.holderId) ?? []).map(me),
        teamAdmins: (admins.get(v.holderId) ?? []).map(me),
        vote: vote
          ? {
              at: vote.votedAt.toISOString(),
              by: {
                id: vote.votedBy,
                name: vote.votedByName ?? '',
                me: vote.votedBy === rights.userId,
              },
            }
          : null,
      }
    }),
    notConcerned: others
      .map((o) => ({ id: o.id, name: otherNames.get(o.id) ?? '' }))
      .sort((a, b) => a.name.localeCompare(b.name, 'fr')),
    resolutions: resolutions.map((r) => ({
      id: r.id,
      rank: r.rank,
      title: r.title,
      text: r.text,
      textDocument: r.textDocumentId ? { id: r.textDocumentId } : null,
      majority: r.majority as Majority,
      choices: Object.fromEntries(
        mineCast.filter((x) => x.resolutionId === r.id).map((x) => [x.holderId, x.choice]),
      ) as Record<string, Choice>,
      result: state === 'closed' && total > 0 ? resultOf(r, total, all) : null,
    })),
  })
}

export type VoteInput = { holderId?: unknown; choices?: unknown }

/**
 * What a vote confirms, checked before a code goes and again when it is cast: an open vote, a
 * holder that votes in it and has not voted, the session its signatory, one answer for each
 * resolution. The act a code is sealed for names every choice: a code asked for other choices
 * never confirms these.
 */
async function voteToConfirm(
  db: Database,
  w: Writer,
  consultationId: string,
  input: VoteInput,
): Promise<Outcome<{ holderId: string; choices: Map<string, Choice>; act: string }>> {
  if (w.rights.audience !== 'investor') return forbidden()
  if (typeof input.holderId !== 'string') return invalid({ holderId: 'required' })
  const holderId = input.holderId
  const [c] = await db.select().from(t.consultation).where(eq(t.consultation.id, consultationId))
  if (!c || c.status !== 'open') return notFound()
  const [voter] = await db
    .select()
    .from(t.consultationVoter)
    .where(
      and(eq(t.consultationVoter.consultationId, c.id), eq(t.consultationVoter.holderId, holderId)),
    )
  const decision = await authorize(db, w.rights, 'consultation.vote', {
    kind: 'holder',
    id: holderId,
  })
  if (!decision.allowed) return decision.status === 403 ? forbidden() : notFound()
  if (!voter) return invalid({ holderId: 'not_concerned' })
  const state = stateOf(c, w.now)
  if (state !== 'open') return wrongStatus(state)
  const [voted] = await db
    .select({ id: t.consultationVote.id })
    .from(t.consultationVote)
    .where(
      and(
        eq(t.consultationVote.consultationId, c.id),
        eq(t.consultationVote.holderId, holderId),
        castHere(t.consultationVote.visitorId),
      ),
    )
    .limit(1)
  if (voted) return wrongStatus('voted')
  const resolutions = await db
    .select({ id: t.resolution.id })
    .from(t.resolution)
    .where(eq(t.resolution.consultationId, c.id))
    .orderBy(asc(t.resolution.rank))
  const given =
    input.choices && typeof input.choices === 'object' && !Array.isArray(input.choices)
      ? (input.choices as Record<string, unknown>)
      : null
  if (!given) return invalid({ choices: 'required' })
  const choices = new Map<string, Choice>()
  for (const r of resolutions) {
    const choice = CHOICES.find((x) => x === given[r.id])
    if (!choice) return invalid({ [`choices.${r.id}`]: 'required' })
    choices.set(r.id, choice)
  }
  if (Object.keys(given).some((k) => !choices.has(k))) return invalid({ choices: 'unknown' })
  const act = `vote:${c.id}:${resolutions.map((r) => `${r.id}=${choices.get(r.id)}`).join(',')}`
  return ok({ holderId, choices, act })
}

/** « Recevoir le code » (D1 `Consultation`): the code that confirms the entity's vote, by e-mail. */
export async function requestVoteCode(
  db: Database,
  w: Writer,
  consultationId: string,
  input: VoteInput,
  secret: string,
): Promise<Outcome<{ to: string; expiresAt: Date; code: string }>> {
  const asked = await voteToConfirm(db, w, consultationId, input)
  if (!asked.ok) return asked
  const { holderId, act } = asked.value
  return atomically(db, async (tx) => {
    // Each code brings three attempts and an e-mail: the asks are bounded, as an order's.
    const [count] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(t.signatureCode)
      .where(
        and(
          eq(t.signatureCode.holderId, holderId),
          eq(t.signatureCode.userId, w.rights.userId),
          sql`${t.signatureCode.createdAt} > ${new Date(w.now.getTime() - 3_600_000).toISOString()}::timestamptz`,
        ),
      )
    if ((count?.n ?? 0) >= CODES_PER_ORDER_PER_HOUR) return tooMany()
    const [user] = await tx
      .select({ email: t.appUser.email, locale: t.appUser.locale })
      .from(t.appUser)
      .where(eq(t.appUser.id, w.rights.userId))
    if (!user) return notFound()
    const id = crypto.randomUUID()
    const code = newCode()
    const expiresAt = new Date(w.now.getTime() + CODE_VALID_MINUTES * 60_000)
    // A new code replaces the earlier ones of this holder's vote: they end now and are spent.
    await spendCodes(tx, w.now, { holderId }, 'vote', w.rights.userId)
    await tx.insert(t.signatureCode).values({
      id,
      holderId,
      userId: w.rights.userId,
      purpose: 'vote',
      codeHash: digest(secret, 'code', `${act}:${id}:${code}`),
      expiresAt,
      createdAt: w.now,
    })
    await tx.insert(t.outboxMessage).values({
      channel: 'email',
      recipientUserId: w.rights.userId,
      recipientAddress: user.email,
      template: 'signature-code',
      persona: personaOf(user.email),
      sendingApp: 'investor',
      params: {
        locale: user.locale,
        requestedAt: w.now.toISOString(),
        validMinutes: String(CODE_VALID_MINUTES),
        mode: 'vote',
        // The code confirms a vote: never in clear outside the sender.
        sealed: seal(secret, { code }),
      },
      createdAt: w.now,
    })
    await record(tx, w, {
      subjectType: 'consultation',
      subjectId: consultationId,
      holderId,
      action: 'consultation.code_sent',
      after: { expiresAt: expiresAt.toISOString() },
      staffOnly: true,
    })
    return ok({ to: maskAddress(user.email, 5), expiresAt, code })
  })
}

/**
 * « Confirmer le vote » (D1 `Consultation` → `ConsultationVotee`): the entity's vote on every
 * resolution, at once, confirmed by the code; it can no longer be changed.
 */
export async function castVotes(
  db: Database,
  w: Writer,
  consultationId: string,
  input: VoteInput & { code?: unknown },
  secret: string,
): Promise<Outcome<{ votedAt: Date }>> {
  const asked = await voteToConfirm(db, w, consultationId, input)
  if (!asked.ok) return asked
  const { holderId, choices, act } = asked.value
  const checked = await checkConfirmation(
    db,
    w,
    { holderId },
    'vote',
    { method: 'email_code', code: input.code },
    secret,
    act,
  )
  if (!checked.ok) return checked
  return atomically(db, async (tx) => {
    const [c] = await tx
      .select()
      .from(t.consultation)
      .where(eq(t.consultation.id, consultationId))
      .for('update')
    if (!c || stateOf(c, w.now) !== 'open') return wrongStatus(c ? stateOf(c, w.now) : 'gone')
    const [voted] = await tx
      .select({ id: t.consultationVote.id })
      .from(t.consultationVote)
      .where(
        and(
          eq(t.consultationVote.consultationId, c.id),
          eq(t.consultationVote.holderId, holderId),
          castHere(t.consultationVote.visitorId),
        ),
      )
      .limit(1)
    if (voted) return wrongStatus('voted')
    // Still one of its voters under the lock (the weights may have been read again meanwhile).
    const [voter] = await tx
      .select({ holderId: t.consultationVoter.holderId })
      .from(t.consultationVoter)
      .where(
        and(
          eq(t.consultationVoter.consultationId, c.id),
          eq(t.consultationVoter.holderId, holderId),
        ),
      )
    if (!voter) return notFound()
    await consumeConfirmation(tx, checked.value, w.now)
    await tx.insert(t.consultationVote).values(
      [...choices].map(([resolutionId, choice]) => ({
        consultationId: c.id,
        resolutionId,
        holderId,
        choice,
        votedBy: w.rights.userId,
        votedAt: w.now,
        createdAt: w.now,
      })),
    )
    await record(tx, w, {
      subjectType: 'consultation',
      subjectId: c.id,
      holderId,
      action: 'consultation.voted',
      // Secret until the close: the choices stay in `consultation_vote`, never on the timeline,
      // which the register serves whole to compliance (BO-82, ADR consultations-and-votes).
      after: { resolutions: choices.size },
    })
    return ok({ votedAt: w.now })
  })
}
