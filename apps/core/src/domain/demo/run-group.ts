import { and, desc, eq, gte, lte, ne } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { parisDay } from '../documents/received'
import { statementHolds } from '../remuneration/holds'
import { seedId } from '../seed/ids'
import { ADVISER_FIRM } from '../seed/personas'
import type { FileCheck } from './steps'

/**
 * What J8 and J9 reach, played once for everyone between two resets (PRD 50, 6.6): data every
 * visitor reads, not a client's file. A step of theirs is validated on this state, whatever path
 * led there, as a file's is (PRD 4.1, rule 3).
 */
export type RunGroup = {
  /** J8: QP 2020's latest distribution announced since the run began (BO-82). */
  event: { id: string; status: string } | null
  /**
   * J9: Hélianthe's statement of `J9_QUARTER` (BO-84), and whether nothing
   * holds its payment any more (the yearly attestation sent, PAR-62).
   */
  statement: { id: string; status: string; free: boolean } | null
}

/** QP 2020, the fund of J8's example. */
const IP_2020 = seedId('fund', 'qorval-patrimoine-2020')
/** The quarter J9 launches (Q3 2026): the seed issues none for it. */
export const J9_QUARTER = '2026-07-01'

/**
 * The entry of J8 and J9 once played (PRD 6.6 [D], « Lire le parcours »): a visitor's own run that
 * reads what the group's run produced (`steps.ts`).
 */
export const READ = 'read'

/** Hélianthe Patrimoine, the firm of the demo's advisers. */
const FIRM = seedId('organisation', ADVISER_FIRM.key)

/** The state J8 or J9 reached since the run began; null for any other journey. */
export async function runGroupOf(
  db: Database,
  run: { journey: string; entry?: string; startedAt: Date },
  now = new Date(),
): Promise<RunGroup | null> {
  if (run.journey !== 'J8' && run.journey !== 'J9') return null
  // Read once played: the window of the group's run that ended, not the reading's.
  let from = run.startedAt
  let to: Date | null = null
  if (run.entry === READ) {
    const [played] = await db
      .select({ startedAt: t.journeyRun.createdAt, endedAt: t.journeyRun.endedAt })
      .from(t.journeyRun)
      .where(
        and(
          eq(t.journeyRun.journey, run.journey),
          eq(t.journeyRun.state, 'ended'),
          ne(t.journeyRun.entry, READ),
        ),
      )
      .orderBy(desc(t.journeyRun.endedAt))
      .limit(1)
    if (!played) return { event: null, statement: null }
    from = played.startedAt
    to = played.endedAt
  }
  if (run.journey === 'J8') {
    const [e] = await db
      .select({ id: t.fundEvent.id, status: t.fundEvent.status })
      .from(t.fundEvent)
      .where(
        and(
          eq(t.fundEvent.kind, 'distribution'),
          // The fund Camille holds, whose postponed distribution the example announces again.
          eq(t.fundEvent.fundId, IP_2020),
          gte(t.fundEvent.createdAt, from),
          ...(to ? [lte(t.fundEvent.createdAt, to)] : []),
        ),
      )
      .orderBy(desc(t.fundEvent.createdAt))
      .limit(1)
    return { event: e ?? null, statement: null }
  }
  if (run.journey === 'J9') {
    const [s] = await db
      .select({
        id: t.retroStatement.id,
        status: t.retroStatement.status,
        periodEnd: t.retroStatement.periodEnd,
        issuedOn: t.retroStatement.issuedOn,
      })
      .from(t.retroStatement)
      .innerJoin(t.retroRun, eq(t.retroRun.id, t.retroStatement.runId))
      // The quarter the seed leaves to the demo, whenever it was issued since the reset: a group
      // left on the way is taken up by the next, never blocked on a quarter already issued.
      .where(
        and(eq(t.retroStatement.adviserFirmId, FIRM), eq(t.retroStatement.periodStart, J9_QUARTER)),
      )
      .limit(1)
    if (!s) return { event: null, statement: null }
    const paid = s.status === 'paid'
    const holds = await statementHolds(
      db,
      FIRM,
      [{ id: s.id, periodEnd: s.periodEnd, issuedOn: s.issuedOn, paid }],
      parisDay(now),
    )
    const free = (holds.get(s.id) ?? []).length === 0
    return { event: null, statement: { id: s.id, status: s.status, free } }
  }
  return null
}

/** Whether the group has reached what a step of J8 or J9 waits for; null for a file's check. */
export function groupDone(check: FileCheck, group: RunGroup | null): boolean | null {
  const event = group?.event?.status ?? ''
  const statement = group?.statement
  switch (check) {
    case 'confirmed':
      return ['confirmed', 'paid'].includes(event)
    case 'distributed':
      return event === 'paid'
    case 'launched':
      return Boolean(statement)
    case 'validated':
      return Boolean(statement && statement.status !== 'issued' && statement.free)
    case 'settled':
      return statement?.status === 'paid'
    default:
      return null
  }
}
