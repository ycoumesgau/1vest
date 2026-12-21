import { and, asc, eq, gt, inArray, lte, ne, sql } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { visible } from '../demo/visitors'
import { parisDay } from '../documents/received'
import { investorUsersOf } from '../events/service'
import {
  atomically,
  forbidden,
  invalid,
  notFound,
  type Outcome,
  ok,
  type Refusal,
  wrongStatus,
} from '../outcome'
import { holderNames } from '../reads'
import { notify, record, type Tx, type Writer } from '../write'
import {
  type Choice,
  type ConsultationState,
  everyVote,
  fundNames,
  type Majority,
  ppmOf,
  resultOf,
  stateOf,
  type tally,
  usersWithRole,
  votesOf,
} from './consultations'

/**
 * BO-82, the vote of an assembly as the middle office runs it (back-office PRD BO-82; D3 v145
 * `BO-82-resolutions`, `BO-82-resultat`; v228 `BO-82-vote-etats`, `BO-82-resultat-pdf`, #1199):
 * the resolutions written while the vote is a draft, « Ouvrir le vote » with its opening day and
 * its closing time, then who voted, and the weighted result once closed.
 *
 * Secrecy before the close: until the vote is closed, this read serves who voted, when and by
 * which signatory, never a choice (none is served before the close), so no screen can show them.
 * The weights are read when the vote starts, on its opening day: « Ouvrir le vote » reads them for
 * « Qui vote », and on a later opening day the scheduler reads them again before anyone is told,
 * unless a vote was already cast (`startScheduledVotes`).
 */

type Consultation = typeof t.consultation.$inferSelect
type FundEvent = typeof t.fundEvent.$inferSelect

export const MAJORITIES: readonly Majority[] = ['simple', 'two_thirds', 'unanimity']
const TITLE_MAX = 200
const TEXT_MAX = 4000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isId = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)
const isDay = (v: unknown): v is string =>
  typeof v === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) &&
  new Date(`${v}T00:00:00Z`).toISOString().startsWith(v)

/** Where the voters' notice opens (INV-29 « Assemblées et votes »). */
export const VOTE_TARGET = '/engagements/assemblees'

/**
 * The other holders' example votes on a fund with an example total, by resolution in turn, in
 * basis points of the whole total (for, against, abstention; the rest did not vote, real votes
 * included): invented, marked. They sum to at most 95 %, so the real holders' part (under 1 % of
 * VDL VIII's example total) always fits beside them.
 */
const EXAMPLE_SHARES: readonly (readonly [number, number, number])[] = [
  [6_300, 2_600, 500],
  [4_200, 3_200, 2_100],
  [8_000, 1_000, 500],
]

async function manager(db: Database | Tx, rights: Rights): Promise<Refusal | null> {
  const decision = await authorize(db, rights, 'fund_event.manage', { kind: 'house' })
  return decision.allowed ? null : decision.status === 404 ? notFound() : forbidden()
}

/** Paris's offset from UTC at an instant, in minutes (60 in winter, 120 in summer). */
function offsetAt(at: Date) {
  // Paris's wall clock read as if it were UTC, minus the instant: independent of the server's zone.
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Paris',
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(at)
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value)
  const wall = Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second'))
  return Math.round((wall - Math.floor(at.getTime() / 1000) * 1000) / 60_000)
}

/**
 * The start of a Paris day, as an instant: the offset taken at midnight itself, twice, so the days
 * the clocks change read right (00:00 on 28 March is 23:00 UTC, on 31 October 22:00 UTC).
 */
export function parisMidnight(day: string) {
  const wall = Date.parse(`${day}T00:00:00Z`)
  let at = wall - offsetAt(new Date(wall)) * 60_000
  at = wall - offsetAt(new Date(at)) * 60_000
  return new Date(at)
}

/**
 * The example total of a fund's commitments, from the seed's example consultation of that fund
 * (VDL VIII's, D1), other than `except`; null on any other fund.
 */
async function exampleTotalOf(db: Database | Tx, fundId: string, except?: string) {
  const [model] = await db
    .select({ total: t.consultation.commitmentsTotal })
    .from(t.consultation)
    .where(
      and(
        eq(t.consultation.fundId, fundId),
        eq(t.consultation.example, true),
        except ? ne(t.consultation.id, except) : undefined,
        gt(t.consultation.commitmentsTotal, 0),
      ),
    )
    .orderBy(asc(t.consultation.createdAt))
    .limit(1)
  return model?.total ?? null
}

/** Each holder's commitment to the fund, summed: who would vote, and its weight. */
async function commitmentsOf(db: Database | Tx, fundId: string) {
  const rows = await db
    .select({
      holderId: t.commitment.holderId,
      amount: sql<string>`sum(${t.commitment.committedAmount})`,
    })
    .from(t.commitment)
    .where(and(eq(t.commitment.fundId, fundId), gt(t.commitment.committedAmount, 0)))
    .groupBy(t.commitment.holderId)
    .orderBy(asc(t.commitment.holderId))
  return rows.map((r) => ({ holderId: r.holderId, amount: Number(r.amount) }))
}

export type BackofficeVote = {
  fund: { id: string; name: string }
  /** `classCode`: the share class an assembly concerns, null for all of them. */
  assembly: { id: string; date: string; status: string; classCode: string | null } | null
  /** Null: no resolution written yet. */
  consultation: {
    id: string
    state: ConsultationState
    opensOn: string | null
    closesAt: string | null
    openedAt: string | null
    openedBy: { id: string; name: string } | null
    /** The holders were told and the weights read (on the opening day). */
    started: boolean
    /** When the weights were last read: at the opening, or again on the opening day. */
    weighedAt: string | null
    cancelledAt: string | null
    example: boolean
    commitmentsTotal: number | null
  } | null
  resolutions: {
    id: string
    rank: number
    title: string
    text: string
    majority: Majority
    /** Once closed: the shares, in parts per million of the commitments. */
    result: ReturnType<typeof tally> | null
  }[]
  /**
   * Who votes: before the opening, the holders committed to the fund now; once opened, those read
   * at the opening. `choices` only once closed.
   */
  voters: {
    holderId: string
    name: string
    commitmentAmount: number
    weightPpm: number
    signatories: { id: string; name: string }[]
    vote: { at: string; by: { id: string; name: string } } | null
    choices: Record<string, Choice> | null
  }[]
  /** Holders not shown to this visitor, counted in the total (another visit's entity). */
  hiddenVoters: number
  /**
   * An example's other holders (the seed's VDL VIII): their weight and, once closed, their
   * invented shares per resolution, in basis points of the total. Marked on screen.
   */
  others: {
    weightPpm: number
    shares: Record<string, { forBp: number; againstBp: number; abstainBp: number }> | null
  } | null
  commitments: number
  /** Why « Ouvrir le vote » is not offered, or null. */
  cannotOpen: 'no_resolution' | 'no_holder' | null
}

/** BO-82: the vote of an assembly (`eventId`) or of a written consultation (`consultationId`). */
export async function readVote(
  db: Database,
  rights: Rights,
  key: { eventId: string } | { consultationId: string },
  now = new Date(),
): Promise<Outcome<BackofficeVote>> {
  const refused = await manager(db, rights)
  if (refused) return refused
  let e: FundEvent | undefined
  let c: Consultation | undefined
  if ('eventId' in key) {
    if (!isId(key.eventId)) return notFound()
    ;[e] = await db.select().from(t.fundEvent).where(eq(t.fundEvent.id, key.eventId))
    if (!e || e.kind !== 'assembly') return notFound()
    ;[c] = await db.select().from(t.consultation).where(eq(t.consultation.fundEventId, e.id))
  } else {
    if (!isId(key.consultationId)) return notFound()
    ;[c] = await db.select().from(t.consultation).where(eq(t.consultation.id, key.consultationId))
    if (!c) return notFound()
    if (c.fundEventId)
      [e] = await db.select().from(t.fundEvent).where(eq(t.fundEvent.id, c.fundEventId))
  }
  // A draft cancelled with its assembly is gone (D3 v228 4: « Un vote en brouillon disparaît »).
  if (c && c.status === 'cancelled' && !c.openedAt) c = undefined
  const fundId = (c?.fundId ?? e?.fundId) as string
  const state = c ? stateOf(c, now) : null
  const opened = Boolean(c?.openedAt)
  const resolutions = c
    ? await db
        .select()
        .from(t.resolution)
        .where(eq(t.resolution.consultationId, c.id))
        .orderBy(asc(t.resolution.rank))
    : []
  // Who votes: the snapshot once opened, the fund's commitments before.
  const base = opened
    ? (
        await db
          .select({
            holderId: t.consultationVoter.holderId,
            amount: t.consultationVoter.commitmentAmount,
            at: t.consultationVoter.createdAt,
          })
          .from(t.consultationVoter)
          .where(eq(t.consultationVoter.consultationId, (c as Consultation).id))
          .orderBy(asc(t.consultationVoter.holderId))
      ).map((v) => ({ holderId: v.holderId, amount: v.amount, at: v.at as Date | null }))
    : (await commitmentsOf(db, fundId)).map((v) => ({ ...v, at: null as Date | null }))
  const weighedAt = base.reduce<Date | null>((m, v) => (v.at && (!m || v.at > m) ? v.at : m), null)
  const sum = base.reduce((n, v) => n + v.amount, 0)
  // Before the opening, the weights « Ouvrir le vote » would read: on a fund with an example
  // total, the same total and the others' marked line as once opened.
  const model = opened ? null : await exampleTotalOf(db, fundId, c?.id)
  const draftExample = model != null && model > sum
  const total = opened
    ? ((c as Consultation).commitmentsTotal ?? sum)
    : draftExample
      ? (model as number)
      : sum
  // The display filter: another visit's entity is counted, not named.
  const shownIds = new Set(
    base.length === 0
      ? []
      : (
          await db
            .select({ id: t.holder.id })
            .from(t.holder)
            .where(
              and(
                inArray(
                  t.holder.id,
                  base.map((v) => v.holderId),
                ),
                visible([t.holder.visitorId]),
              ),
            )
        ).map((h) => h.id),
  )
  const shown = base.filter((v) => shownIds.has(v.holderId))
  const ids = shown.map((v) => v.holderId)
  // Closed, or cancelled with its assembly after its close (D3 v229 5): the back office keeps the
  // result and the votes, for the record; holders no longer read them.
  const closed =
    state === 'closed' ||
    Boolean(
      c?.status === 'cancelled' &&
        c.openedAt &&
        c.closesAt &&
        c.cancelledAt &&
        c.cancelledAt.getTime() >= c.closesAt.getTime(),
    )
  const [names, funds, signatories, cast, started, openedBy] = await Promise.all([
    holderNames(db, ids),
    fundNames(db, [fundId]),
    usersWithRole(db, ids, 'signatory', now),
    opened ? votesOf(db, [(c as Consultation).id]) : Promise.resolve([]),
    c && opened ? wasStarted(db, c) : Promise.resolve(false),
    c?.openedBy
      ? db
          .select({ id: t.appUser.id, name: t.appUser.displayName })
          .from(t.appUser)
          .where(eq(t.appUser.id, c.openedBy))
      : Promise.resolve([]),
  ])
  const all = closed && total > 0 ? await everyVote(db, [(c as Consultation).id]) : []
  const othersWeight =
    ((c?.example && opened) || (!opened && draftExample)) && total > sum ? total - sum : 0
  const [shareClass] = e?.shareClassId
    ? await db
        .select({ code: t.shareClass.code })
        .from(t.shareClass)
        .where(eq(t.shareClass.id, e.shareClassId))
    : []
  return ok({
    fund: { id: fundId, name: funds.get(fundId) ?? '' },
    assembly: e
      ? { id: e.id, date: e.dueDate, status: e.status, classCode: shareClass?.code ?? null }
      : null,
    consultation: c
      ? {
          id: c.id,
          state: state as ConsultationState,
          opensOn: c.opensOn,
          closesAt: c.closesAt?.toISOString() ?? null,
          openedAt: c.openedAt?.toISOString() ?? null,
          openedBy: openedBy[0] ? { id: openedBy[0].id, name: openedBy[0].name ?? '' } : null,
          started,
          weighedAt:
            weighedAt?.toISOString() ?? (opened ? (c?.openedAt?.toISOString() ?? null) : null),
          cancelledAt: c.cancelledAt?.toISOString() ?? null,
          example: c.example,
          commitmentsTotal: c.commitmentsTotal,
        }
      : null,
    resolutions: resolutions.map((r) => ({
      id: r.id,
      rank: r.rank,
      title: r.title,
      text: r.text,
      majority: r.majority as Majority,
      result: closed && total > 0 ? resultOf(r, total, all) : null,
    })),
    voters: shown.map((v) => {
      const mine = cast.filter((x) => x.holderId === v.holderId)
      const first = mine[0]
      return {
        holderId: v.holderId,
        name: names.get(v.holderId) ?? '',
        commitmentAmount: v.amount,
        weightPpm: total > 0 ? ppmOf(v.amount, total) : 0,
        signatories: signatories.get(v.holderId) ?? [],
        vote: first
          ? {
              at: first.votedAt.toISOString(),
              by: { id: first.votedBy, name: first.votedByName ?? '' },
            }
          : null,
        // Never before the close (D3 v228 1: « Le middle office ne lit pas les choix »).
        choices: closed
          ? (Object.fromEntries(mine.map((x) => [x.resolutionId, x.choice])) as Record<
              string,
              Choice
            >)
          : null,
      }
    }),
    hiddenVoters: base.length - shown.length,
    others:
      othersWeight > 0
        ? {
            weightPpm: ppmOf(othersWeight, total),
            shares: closed
              ? Object.fromEntries(
                  resolutions.map((r) => [
                    r.id,
                    {
                      forBp: r.exampleForBp ?? 0,
                      againstBp: r.exampleAgainstBp ?? 0,
                      abstainBp: r.exampleAbstainBp ?? 0,
                    },
                  ]),
                )
              : null,
          }
        : null,
    commitments: total,
    cannotOpen:
      opened || (e && e.status !== 'announced')
        ? null
        : resolutions.length === 0
          ? 'no_resolution'
          : base.length === 0
            ? 'no_holder'
            : null,
  })
}

/**
 * The vote has started, its holders told and its weights read: opened on or after its opening day
 * (the seed's, and « Ouvrir le vote » for today), or started since by the scheduler.
 */
async function wasStarted(db: Database | Tx, c: Consultation) {
  if (c.openedAt && c.opensOn && c.openedAt.getTime() >= parisMidnight(c.opensOn).getTime())
    return true
  const consultationId = c.id
  const [row] = await db
    .select({ id: t.timelineEvent.id })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'consultation'),
        eq(t.timelineEvent.subjectId, consultationId),
        eq(t.timelineEvent.action, 'consultation.started'),
      ),
    )
    .limit(1)
  return Boolean(row)
}

export type ResolutionInput = { title?: unknown; text?: unknown; majority?: unknown }

function resolutionFields(
  input: ResolutionInput,
): Outcome<{ title: string; text: string; majority: Majority }> {
  const fields: Record<string, string> = {}
  const title = typeof input.title === 'string' ? input.title.trim() : ''
  const text = typeof input.text === 'string' ? input.text.trim() : ''
  if (!title) fields.title = 'required'
  else if (title.length > TITLE_MAX) fields.title = 'too_long'
  if (!text) fields.text = 'required'
  else if (text.length > TEXT_MAX) fields.text = 'too_long'
  if (!MAJORITIES.includes(input.majority as Majority))
    fields.majority = input.majority == null || input.majority === '' ? 'required' : 'invalid'
  if (Object.keys(fields).length > 0) return invalid(fields)
  return ok({ title, text, majority: input.majority as Majority })
}

/** The assembly, locked, announced: its vote can still be written. */
async function announcedAssembly(tx: Tx, eventId: string) {
  if (!isId(eventId)) return { refusal: notFound() }
  const [e] = await tx.select().from(t.fundEvent).where(eq(t.fundEvent.id, eventId)).for('update')
  if (!e || e.kind !== 'assembly') return { refusal: notFound() }
  if (e.status !== 'announced') return { refusal: wrongStatus(e.status) }
  return { e }
}

/** The draft of a resolution's consultation, locked: only a draft's resolutions change. */
async function draftOf(tx: Tx, eventId: unknown, resolutionId: unknown) {
  if (!isId(resolutionId) || !isId(eventId)) return { refusal: notFound() }
  const [r] = await tx.select().from(t.resolution).where(eq(t.resolution.id, resolutionId))
  if (!r) return { refusal: notFound() }
  const [c] = await tx
    .select()
    .from(t.consultation)
    .where(eq(t.consultation.id, r.consultationId))
    .for('update')
  // Only through its own assembly's path.
  if (!c || c.fundEventId !== eventId) return { refusal: notFound() }
  // Frozen from « Ouvrir le vote » (D3 v228 1).
  if (c.status !== 'draft') return { refusal: wrongStatus(c.status) }
  if (c.fundEventId) {
    const [e] = await tx.select().from(t.fundEvent).where(eq(t.fundEvent.id, c.fundEventId))
    if (e && e.status !== 'announced') return { refusal: wrongStatus(e.status) }
  }
  return { r, c }
}

/** Ranks from `from` on move by `by` (±1), past the unique key one row at a time. */
async function shiftRanks(tx: Tx, consultationId: string, from: number, by: 1 | -1) {
  const rows = await tx
    .select({ id: t.resolution.id, rank: t.resolution.rank })
    .from(t.resolution)
    .where(
      and(eq(t.resolution.consultationId, consultationId), sql`${t.resolution.rank} >= ${from}`),
    )
    .orderBy(by === 1 ? sql`${t.resolution.rank} DESC` : asc(t.resolution.rank))
  for (const row of rows)
    await tx
      .update(t.resolution)
      .set({ rank: row.rank + by })
      .where(eq(t.resolution.id, row.id))
}

/**
 * BO-82 « Ajouter la résolution » (D3 v145 `BO-82-resolutions`), and « Rétablir » after a
 * removal (D3 v228 2): `rank` puts it back at its number, the next ones moving down. The first
 * resolution writes the assembly's vote, a draft.
 */
export async function addResolution(
  db: Database,
  w: Writer,
  eventId: string,
  input: ResolutionInput & { rank?: unknown },
): Promise<Outcome<typeof t.resolution.$inferSelect>> {
  const refused = await manager(db, w.rights)
  if (refused) return refused
  const fields = resolutionFields(input)
  if (!fields.ok) return fields
  if (
    input.rank != null &&
    (typeof input.rank !== 'number' || !Number.isInteger(input.rank) || input.rank < 1)
  )
    return invalid({ rank: 'invalid' })
  return atomically(db, async (tx) => {
    const { e, refusal } = await announcedAssembly(tx, eventId)
    if (refusal) return refusal
    let [c] = await tx
      .select()
      .from(t.consultation)
      .where(eq(t.consultation.fundEventId, e.id))
      .for('update')
    if (c && c.status !== 'draft') return wrongStatus(c.status)
    if (!c) {
      ;[c] = await tx
        .insert(t.consultation)
        .values({
          fundId: e.fundId,
          fundEventId: e.id,
          status: 'draft',
          // An invented assembly's vote is marked as it is (foundations 14).
          example: e.example,
          createdBy: w.rights.userId,
        })
        .returning()
      await record(tx, w, {
        subjectType: 'consultation',
        subjectId: (c as Consultation).id,
        action: 'consultation.drafted',
        after: { fundEventId: e.id },
      })
    }
    const cid = (c as Consultation).id
    const [{ n }] = (await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(t.resolution)
      .where(eq(t.resolution.consultationId, cid))) as [{ n: number }]
    const rank = typeof input.rank === 'number' ? Math.min(input.rank, n + 1) : n + 1
    if (rank <= n) await shiftRanks(tx, cid, rank, 1)
    const [r] = await tx
      .insert(t.resolution)
      .values({ consultationId: cid, rank, ...fields.value })
      .returning()
    await record(tx, w, {
      subjectType: 'consultation',
      subjectId: cid,
      action: 'resolution.added',
      after: { resolutionId: (r as typeof t.resolution.$inferSelect).id, rank, ...fields.value },
    })
    return ok(r as typeof t.resolution.$inferSelect)
  })
}

/** BO-82 « Modifier » a resolution, before the vote opens (D3 v228 2). */
export async function updateResolution(
  db: Database,
  w: Writer,
  eventId: string,
  resolutionId: string,
  input: ResolutionInput,
): Promise<Outcome<typeof t.resolution.$inferSelect>> {
  const refused = await manager(db, w.rights)
  if (refused) return refused
  const fields = resolutionFields(input)
  if (!fields.ok) return fields
  return atomically(db, async (tx) => {
    const { r, refusal } = await draftOf(tx, eventId, resolutionId)
    if (refusal) return refusal
    const [after] = await tx
      .update(t.resolution)
      .set({ ...fields.value, updatedAt: w.now })
      .where(eq(t.resolution.id, r.id))
      .returning()
    await record(tx, w, {
      subjectType: 'consultation',
      subjectId: r.consultationId,
      action: 'resolution.changed',
      before: { resolutionId: r.id, title: r.title, text: r.text, majority: r.majority },
      after: { resolutionId: r.id, ...fields.value },
    })
    return ok(after as typeof t.resolution.$inferSelect)
  })
}

/**
 * BO-82 « Retirer » a resolution before the vote opens, with no confirmation since nothing went
 * to the holders (D3 v228 2): deleted, the next numbers follow again. Answers what « Rétablir »
 * puts back, at the same number.
 */
export async function removeResolution(
  db: Database,
  w: Writer,
  eventId: string,
  resolutionId: string,
): Promise<Outcome<{ rank: number; title: string; text: string; majority: Majority }>> {
  const refused = await manager(db, w.rights)
  if (refused) return refused
  return atomically(db, async (tx) => {
    const { r, refusal } = await draftOf(tx, eventId, resolutionId)
    if (refusal) return refusal
    await tx.delete(t.resolution).where(eq(t.resolution.id, r.id))
    await shiftRanks(tx, r.consultationId, r.rank + 1, -1)
    await record(tx, w, {
      subjectType: 'consultation',
      subjectId: r.consultationId,
      action: 'resolution.removed',
      before: { resolutionId: r.id, rank: r.rank, title: r.title, majority: r.majority },
    })
    return ok({ rank: r.rank, title: r.title, text: r.text, majority: r.majority as Majority })
  })
}

export type OpenInput = { opensOn?: unknown; closesAt?: unknown }

/**
 * BO-82 « Ouvrir le vote » (D3 v145 `BO-82-resolutions`; v228 1 and 3): an opening day from today
 * on, a closing time after it and at the latest on the assembly's day; at least one resolution and
 * one holder committed to the fund. The resolutions no longer change; who votes and their
 * commitments are read now. Opening today, the voters are told now (N17, no detail); on a later
 * day, the scheduler tells them that day and reads the weights again.
 */
export async function openVote(
  db: Database,
  w: Writer,
  eventId: string,
  input: OpenInput,
): Promise<Outcome<Consultation>> {
  const refused = await manager(db, w.rights)
  if (refused) return refused
  const today = parisDay(w.now)
  const fields: Record<string, string> = {}
  if (!isDay(input.opensOn)) fields.opensOn = input.opensOn ? 'invalid' : 'required'
  // An instant with its offset (the back office sends `toISOString()`): a bare day or time would
  // be read in the server's zone.
  const closesAt =
    typeof input.closesAt === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(input.closesAt) &&
    !Number.isNaN(Date.parse(input.closesAt))
      ? new Date(input.closesAt)
      : null
  if (!closesAt) fields.closesAt = input.closesAt ? 'invalid' : 'required'
  if (Object.keys(fields).length > 0) return invalid(fields)
  const opensOn = input.opensOn as string
  return atomically(db, async (tx) => {
    const { e, refusal } = await announcedAssembly(tx, eventId)
    if (refusal) return refusal
    const [c] = await tx
      .select()
      .from(t.consultation)
      .where(eq(t.consultation.fundEventId, e.id))
      .for('update')
    if (c && c.status !== 'draft') return wrongStatus(c.status)
    const count = c
      ? (
          (await tx
            .select({ n: sql<number>`count(*)::int` })
            .from(t.resolution)
            .where(eq(t.resolution.consultationId, c.id))) as [{ n: number }]
        )[0].n
      : 0
    if (!c || count === 0) return invalid({ vote: 'no_resolution' })
    const voters = await commitmentsOf(tx, e.fundId)
    if (voters.length === 0) return invalid({ vote: 'no_holder' })
    // The fields' refusals (D3 v228 3), each under its field.
    const at = closesAt as Date
    const errors: Record<string, string> = {}
    if (opensOn < today) errors.opensOn = 'past'
    if (parisDay(at) > e.dueDate) errors.closesAt = 'after_assembly'
    else if (at.getTime() <= Math.max(parisMidnight(opensOn).getTime(), w.now.getTime()))
      errors.closesAt = 'before_opening'
    if (Object.keys(errors).length > 0) return invalid(errors)
    const sum = voters.reduce((n, v) => n + v.amount, 0)
    // D3 v228 1 bis, 5 and the PDF: on a fund whose commitments the demo gives as an example total
    // (VDL VIII's consultation, D1), its assembly's vote carries the same total, the other holders
    // as one line marked « Exemple de démonstration », with example votes per resolution; on any
    // other fund the demonstration's entities are all of it (v228 6, Scale-up IV).
    const model = await exampleTotalOf(tx, e.fundId, c.id)
    const example = model != null && model > sum
    const total = example ? (model as number) : sum
    if (example) {
      const rows = await tx
        .select({ id: t.resolution.id, rank: t.resolution.rank })
        .from(t.resolution)
        .where(eq(t.resolution.consultationId, c.id))
      for (const r of rows) {
        const [forBp, againstBp, abstainBp] = EXAMPLE_SHARES[
          (r.rank - 1) % EXAMPLE_SHARES.length
        ] as [number, number, number]
        await tx
          .update(t.resolution)
          .set({ exampleForBp: forBp, exampleAgainstBp: againstBp, exampleAbstainBp: abstainBp })
          .where(eq(t.resolution.id, r.id))
      }
    }
    const [after] = await tx
      .update(t.consultation)
      .set({
        status: 'open',
        opensOn,
        closesAt: at,
        commitmentsTotal: total,
        example: c.example || example,
        openedAt: w.now,
        openedBy: w.rights.userId,
        updatedAt: w.now,
      })
      .where(eq(t.consultation.id, c.id))
      .returning()
    await tx.insert(t.consultationVoter).values(
      voters.map((v) => ({
        consultationId: c.id,
        holderId: v.holderId,
        commitmentAmount: v.amount,
        createdAt: w.now,
      })),
    )
    await record(tx, w, {
      subjectType: 'consultation',
      subjectId: c.id,
      action: 'consultation.opened',
      before: { status: 'draft' },
      after: {
        status: 'open',
        opensOn,
        closesAt: at.toISOString(),
        resolutions: count,
        voters: voters.length,
      },
    })
    if (opensOn <= today)
      await start(
        tx,
        w,
        after as Consultation,
        voters.map((v) => v.holderId),
      )
    return ok(after as Consultation)
  })
}

/** The voters' users are told, with no detail (N17); the start is written once. */
async function start(tx: Tx, w: Writer, c: Consultation, holderIds: string[]) {
  await notify(tx, w, await investorUsersOf(tx, holderIds, w.now), {
    code: 'N17',
    subjectType: 'consultation',
    subjectId: c.id,
    target: VOTE_TARGET,
  })
  await record(tx, w, {
    subjectType: 'consultation',
    subjectId: c.id,
    action: 'consultation.started',
    after: { opensOn: c.opensOn, voters: holderIds.length, total: c.commitmentsTotal },
    staffOnly: true,
  })
}

/**
 * The scheduler's step (`2026-12-06-scheduler.md`): each vote opened for a day that has come and
 * not yet started reads its weights again, unless a vote was already cast, then tells its voters.
 */
export async function startScheduledVotes(
  db: Database,
  w: Writer,
): Promise<Outcome<{ started: number }>> {
  // A step of the scheduler, run as its administrator (`2026-12-06-scheduler.md`).
  const decision = await authorize(db, w.rights, 'schedule.run', { kind: 'house' })
  if (!decision.allowed) return notFound()
  const today = parisDay(w.now)
  const due = await db
    .select({ id: t.consultation.id })
    .from(t.consultation)
    .where(
      and(
        eq(t.consultation.status, 'open'),
        lte(t.consultation.opensOn, today),
        gt(t.consultation.closesAt, w.now),
        sql`${t.consultation.openedAt} < (${t.consultation.opensOn}::timestamp AT TIME ZONE 'Europe/Paris')`,
        sql`NOT EXISTS (SELECT 1 FROM app.timeline_event te WHERE te.subject_type = 'consultation'
          AND te.subject_id = ${t.consultation.id} AND te.action = 'consultation.started')`,
      ),
    )
  let started = 0
  for (const { id } of due) {
    const done = await atomically(db, async (tx) => {
      const [c] = await tx
        .select()
        .from(t.consultation)
        .where(eq(t.consultation.id, id))
        .for('update')
      // Still open by the clock: a vote whose close passed before any run never starts late.
      if (!c || stateOf(c, w.now) !== 'open' || (await wasStarted(tx, c))) return ok(false)
      const [cast] = await tx
        .select({ id: t.consultationVote.id })
        .from(t.consultationVote)
        .where(eq(t.consultationVote.consultationId, c.id))
        .limit(1)
      let current = c
      const snapshot = await tx
        .select({
          holderId: t.consultationVoter.holderId,
          amount: t.consultationVoter.commitmentAmount,
        })
        .from(t.consultationVoter)
        .where(eq(t.consultationVoter.consultationId, c.id))
      let holderIds = snapshot.map((v) => v.holderId)
      const voters = await commitmentsOf(tx, c.fundId)
      // A total above its voters' is an example's (the seed's other holders), never read again;
      // a vote cast keeps the weights it was cast with.
      const example = (c.commitmentsTotal ?? 0) > snapshot.reduce((n, v) => n + v.amount, 0)
      if (!cast && !example && voters.length > 0) {
        await tx.delete(t.consultationVoter).where(eq(t.consultationVoter.consultationId, c.id))
        await tx.insert(t.consultationVoter).values(
          voters.map((v) => ({
            consultationId: c.id,
            holderId: v.holderId,
            commitmentAmount: v.amount,
            createdAt: w.now,
          })),
        )
        const total = voters.reduce((n, v) => n + v.amount, 0)
        ;[current] = (await tx
          .update(t.consultation)
          .set({ commitmentsTotal: total, updatedAt: w.now })
          .where(eq(t.consultation.id, c.id))
          .returning()) as [Consultation]
        holderIds = voters.map((v) => v.holderId)
      }
      await start(tx, w, current, holderIds)
      return ok(true)
    })
    if (done.ok && done.value) started += 1
  }
  return ok({ started })
}
