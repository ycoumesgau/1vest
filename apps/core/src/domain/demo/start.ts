import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import type { Database } from '../db/client'
import { withVisitor } from '../db/context'
import * as t from '../db/schema'
import type { Storage } from '../documents/storage'
import { invalid, type Outcome, ok, Refused, tooMany } from '../outcome'
import { lockRegister } from '../register/lock'
import { JOURNEYS } from './journeys'
import { prepareRun } from './prepare'
import { READ } from './run-group'
import { type RunView, startRun } from './runs'
import { PREPARED, startsLeft } from './start-cap'

/**
 * « Commencer » (DL-01): a run, and for a journey to play that makes its file, the file made in
 * the same transaction, with the run's visitor and run in its context (`prepare.ts`). A refusal
 * of the preparation leaves no run: « Commencer » says it failed (DL-16).
 */
export async function startJourney(
  db: Database,
  visitor: string,
  input: { journey?: unknown; entry?: unknown },
  options: { mailbox: string; storage: Storage | null; now?: Date },
): Promise<Outcome<RunView & { joined: boolean }>> {
  const journey = typeof input.journey === 'string' ? input.journey : ''
  const entry = typeof input.entry === 'string' ? input.entry : ''
  // « Lire le parcours » of a journey played once (J7): nothing to prepare.
  if (!PREPARED.has(journey) || entry === READ)
    return startRun(db, visitor, input, options.mailbox, options.now)
  const step = JOURNEYS.find((j) => j.id === journey)?.entries.find((e) => e.id === entry)?.step
  if (!step) return invalid({ entry: 'invalid' })
  return prepared(db, visitor, { journey, entry, step }, options)
}

/**
 * A journey to play started at a later step, its file in that step's state (`prepare.ts`): the
 * entries a visitor started from until 8 December 2026 (`RETIRED`), kept for the tests that play
 * a step from the state before it. No route offers it: a visitor starts at step 1 only.
 */
export async function startJourneyAt(
  db: Database,
  visitor: string,
  input: { journey: string; entry: string },
  options: { mailbox: string; storage: Storage | null; now?: Date },
): Promise<Outcome<RunView & { joined: boolean }>> {
  const step =
    RETIRED[input.journey]?.[input.entry] ??
    JOURNEYS.find((j) => j.id === input.journey)?.entries.find((e) => e.id === input.entry)?.step
  if (!step || !PREPARED.has(input.journey)) return invalid({ entry: 'invalid' })
  return prepared(db, visitor, { ...input, step }, options)
}

/** The entries that started further on than step 1, and their step, until 8 December 2026. */
const RETIRED: Record<string, Record<string, number>> = {
  J1: { client: 4, middle: 5, compliance: 6, payment: 7 },
  J2: { client: 3, compliance: 5 },
  J4: { sales: 2, adviser: 3 },
  J5: { middle: 2 },
  J10: { client: 2, compliance: 4 },
}

async function prepared(
  db: Database,
  visitor: string,
  start: { journey: string; entry: string; step: number },
  options: { mailbox: string; storage: Storage | null; now?: Date },
): Promise<Outcome<RunView & { joined: boolean }>> {
  const now = options.now ?? new Date()
  const { journey, entry, step } = start
  const input = { journey, entry }
  if (!(await startsLeft(db, visitor, now))) return tooMany()
  const id = randomUUID()
  try {
    return await withVisitor({ visitor, run: id, others: false }, () =>
      db.transaction(async (tx) => {
        await lockRegister(tx)
        // Read again under the lock every start that makes a file takes: a burst of starts read
        // the same count before it, and only one of them may pass the ceiling's last place.
        if (!(await startsLeft(tx as unknown as Database, visitor, now)))
          throw new Refused(tooMany())
        const started = await startRun(
          tx as unknown as Database,
          visitor,
          input,
          options.mailbox,
          now,
          id,
        )
        if (!started.ok) throw new Refused(started)
        // J7 already in progress: the visitor joined it where it stands, its file made.
        if (started.value.id !== id) return started
        const clientEmail = started.value.clientEmail
        if (!clientEmail) throw new Refused(invalid({ mailbox: 'missing' }))
        const file = await prepareRun(
          tx,
          { id, journey, entry, clientEmail },
          { now, storage: options.storage },
        )
        // No client yet when the visitor creates them (J2's adviser): the guide finds them.
        await tx
          .update(t.journeyRun)
          .set({ holderId: file.holderId, step })
          .where(eq(t.journeyRun.id, id))
        return ok({ ...started.value, holderId: file.holderId, step })
      }),
    )
  } catch (error) {
    if (error instanceof Refused) return error.refusal
    throw error
  }
}
