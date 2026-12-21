import { randomBytes } from 'node:crypto'
import { and, desc, eq, inArray, ne, or, sql } from 'drizzle-orm'
import { digest, newToken } from '../auth/secrets'
import type { Database } from '../db/client'
import { UUID } from '../db/context'
import * as t from '../db/schema'
import { invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { lockRegister } from '../register/lock'
import { READ } from './run-group'
import { touchVisitor } from './visitors'

/**
 * The journey runs (« Parties », PRD 50, sections 3 and 6; `docs/adr/2026-12-07-guided-journeys.md`).
 * A run belongs to the visitor who started it and to those who joined it by its link; nothing here
 * is a right over the applications' data, which the access functions keep deciding. What a start
 * prepares (the file's client, in the state its entry needs) is the journeys' data (step G3),
 * written through `core`'s services; this module keeps the run itself.
 */

/** A journey's code: `J1` to `J10` to play, `X1` to `X8` to explore (PRD 3). */
export const JOURNEY = /^(J([1-9]|10)|X[1-8])$/
/**
 * The journeys that reach data every visitor reads: one run at a time (PRD 6.6). J7 subscribes
 * for the Montclar group's Corbélie, which the seed holds once.
 */
export const ONE_GROUP = ['J7', 'J8', 'J9'] as const
/** A journey of one group whose file has a client at the run's address (J7's second signatory). */
const GROUP_WITH_CLIENT: readonly string[] = ['J7']
/** An entry by profession (PRD 3.2): a short key the journeys' data names. */
const ENTRY = /^[a-z][a-z_]{1,30}$/

export type RunView = {
  id: string
  journey: string
  entry: string
  state: (typeof t.journeyRunState.enumValues)[number]
  step: number
  holderId: string | null
  clientEmail: string | null
  mine: boolean
  startedAt: Date
  endedAt: Date | null
}

const view = (row: typeof t.journeyRun.$inferSelect, visitor: string): RunView => ({
  id: row.id,
  journey: row.journey,
  entry: row.entry,
  state: row.state,
  step: row.step,
  holderId: row.holderId,
  clientEmail: row.clientEmail,
  mine: row.visitorId === visitor,
  startedAt: row.createdAt,
  endedAt: row.endedAt,
})

/**
 * The address of a run's client (PRD 6.4): an alias of the demo mailbox, as the personas' are, so
 * that the guards on invitations and the back office's masking stay as accepted. Its e-mails are
 * kept, never sent (trigger `outbox_message_kept`).
 */
export function runAddress(mailbox: string): string | null {
  const box = /^([a-z0-9._-]+)@([a-z0-9.-]+)$/i.exec(mailbox.trim())
  if (!box) return null
  return `${box[1]?.toLowerCase()}+parcours-${randomBytes(5).toString('hex')}@${box[2]?.toLowerCase()}`
}

/** The runs a visitor holds: started, or joined by the link. */
export async function heldRuns(db: Database, visitor: string): Promise<string[]> {
  const rows = await db
    .select({ id: t.journeyRun.id })
    .from(t.journeyRun)
    .leftJoin(
      t.journeyRunMember,
      and(eq(t.journeyRunMember.runId, t.journeyRun.id), eq(t.journeyRunMember.visitorId, visitor)),
    )
    .where(or(eq(t.journeyRun.visitorId, visitor), eq(t.journeyRunMember.visitorId, visitor)))
  return rows.map((r) => r.id)
}

/**
 * The visitors who share a run in progress with this one: the starters of the runs they joined,
 * and those who joined theirs or the same runs. Their files show in this visitor's lists while the
 * run lasts (« Jouer ce dossier à plusieurs », PRD 50, 6.3): a row is marked by the visitor who
 * wrote it, not by its run, so an ended run gives each their own lists back.
 */
export async function companionsOf(db: Database, visitor: string): Promise<string[]> {
  if (!UUID.test(visitor)) return []
  const rows = (await db.execute(sql`
    WITH held AS (
      SELECT id FROM app.journey_run WHERE visitor_id = ${visitor} AND state = 'started'
      UNION SELECT m.run_id FROM app.journey_run_member m
        JOIN app.journey_run r ON r.id = m.run_id AND r.state = 'started'
       WHERE m.visitor_id = ${visitor}
    )
    SELECT r.visitor_id AS id FROM app.journey_run r JOIN held ON held.id = r.id
    UNION SELECT m.visitor_id FROM app.journey_run_member m JOIN held ON held.id = m.run_id
  `)) as unknown as { rows: { id: string }[] }
  return rows.rows.map((r) => r.id).filter((id) => id !== visitor)
}

/** Whether the visitor holds the run and it is in progress: what the request's run must be. */
export async function holdsOpenRun(db: Database, visitor: string, run: string): Promise<boolean> {
  if (!UUID.test(visitor) || !UUID.test(run)) return false
  const [row] = await db
    .select({ id: t.journeyRun.id })
    .from(t.journeyRun)
    .leftJoin(
      t.journeyRunMember,
      and(eq(t.journeyRunMember.runId, t.journeyRun.id), eq(t.journeyRunMember.visitorId, visitor)),
    )
    .where(
      and(
        eq(t.journeyRun.id, run),
        eq(t.journeyRun.state, 'started'),
        or(eq(t.journeyRun.visitorId, visitor), eq(t.journeyRunMember.visitorId, visitor)),
      ),
    )
  return Boolean(row)
}

/** The visitor's runs, newest first (the catalogue's « En cours », « Terminé »). */
export async function listRuns(db: Database, visitor: string): Promise<RunView[]> {
  const ids = await heldRuns(db, visitor)
  if (ids.length === 0) return []
  const rows = await db
    .select()
    .from(t.journeyRun)
    .where(inArray(t.journeyRun.id, ids))
    .orderBy(desc(t.journeyRun.createdAt))
  return rows.map((r) => view(r, visitor))
}

/**
 * « Commencer » (DL-01): a run of a journey from one of its entries. J8 and J9 have one run at a
 * time: while one is in progress, the visitor joins it where it stands (« Déjà en cours, reprendre
 * où il en est »); once one has ended, the journey is read until the next reset (« Déjà joué »,
 * 409 `played`). Any other journey gets a run of its own and, when it has a file, its client's
 * address.
 */
export async function startRun(
  db: Database,
  visitor: string,
  input: { journey?: unknown; entry?: unknown },
  mailbox: string,
  now = new Date(),
  /** The run's id, chosen by a start that prepares its file in the same transaction. */
  id?: string,
): Promise<Outcome<RunView & { joined: boolean }>> {
  const journey = typeof input.journey === 'string' ? input.journey : ''
  const entry = typeof input.entry === 'string' ? input.entry : ''
  const fields: Record<string, string> = {}
  if (!JOURNEY.test(journey)) fields.journey = 'unknown'
  if (!ENTRY.test(entry)) fields.entry = 'invalid'
  if (Object.keys(fields).length > 0) return invalid(fields)
  await touchVisitor(db, visitor, now)
  const one = (ONE_GROUP as readonly string[]).includes(journey)
  // « Lire le parcours » (PRD 6.6 [D]): once J8 or J9 is played, a visitor's own run reads it.
  const reading = one && entry === READ
  const group = one && !reading
  if (reading) {
    const [ended] = await db
      .select({ id: t.journeyRun.id })
      .from(t.journeyRun)
      .where(
        and(
          eq(t.journeyRun.journey, journey),
          eq(t.journeyRun.state, 'ended'),
          ne(t.journeyRun.entry, READ),
        ),
      )
      .limit(1)
    if (!ended) return wrongStatus('not_played')
    const [mine] = await mineReading(db, journey, visitor)
    if (mine) return ok({ ...view(mine, visitor), joined: false })
  }
  if (group) {
    const [open] = await db
      .select()
      .from(t.journeyRun)
      .where(
        and(
          eq(t.journeyRun.journey, journey),
          eq(t.journeyRun.state, 'started'),
          ne(t.journeyRun.entry, READ),
        ),
      )
    if (open) return ok({ ...view(open, visitor), ...(await joinRow(db, open, visitor, now)) })
    const [ended] = await db
      .select({ id: t.journeyRun.id })
      .from(t.journeyRun)
      .where(
        and(
          eq(t.journeyRun.journey, journey),
          eq(t.journeyRun.state, 'ended'),
          ne(t.journeyRun.entry, READ),
        ),
      )
    if (ended) return wrongStatus('played')
  }
  const exploring = journey.startsWith('X')
  const addressed = !exploring && !reading && (!one || GROUP_WITH_CLIENT.includes(journey))
  const clientEmail = addressed ? runAddress(mailbox) : null
  if (addressed && !clientEmail) return invalid({ mailbox: 'missing' })
  const [row] = await db
    .insert(t.journeyRun)
    .values({ id, journey, entry, visitorId: visitor, clientEmail, createdAt: now })
    .onConflictDoNothing()
    .returning()
  if (!row && reading) {
    // The same visitor's reading started at the same moment (another tab): that one.
    const [mine] = await mineReading(db, journey, visitor)
    return mine ? ok({ ...view(mine, visitor), joined: false }) : wrongStatus('played')
  }
  if (!row) {
    // Another visitor opened J8 or J9 at the same moment: join theirs.
    const [open] = await db
      .select()
      .from(t.journeyRun)
      .where(
        and(
          eq(t.journeyRun.journey, journey),
          eq(t.journeyRun.state, 'started'),
          ne(t.journeyRun.entry, READ),
        ),
      )
    if (!open) return wrongStatus('played')
    return ok({ ...view(open, visitor), ...(await joinRow(db, open, visitor, now)) })
  }
  return ok({ ...view(row, visitor), joined: false })
}

/** The visitor's reading of J8 or J9 started (`READ`), one at most (`journey_run_read_key`). */
function mineReading(db: Database, journey: string, visitor: string) {
  return db
    .select()
    .from(t.journeyRun)
    .where(
      and(
        eq(t.journeyRun.journey, journey),
        eq(t.journeyRun.entry, READ),
        eq(t.journeyRun.visitorId, visitor),
        eq(t.journeyRun.state, 'started'),
      ),
    )
    .limit(1)
}

async function joinRow(
  db: Database,
  run: typeof t.journeyRun.$inferSelect,
  visitor: string,
  now: Date,
): Promise<{ joined: boolean }> {
  if (run.visitorId === visitor) return { joined: false }
  await db
    .insert(t.journeyRunMember)
    .values({ runId: run.id, visitorId: visitor, createdAt: now })
    .onConflictDoNothing()
  return { joined: true }
}

/**
 * « Jouer ce dossier à plusieurs » (DL-14): the run's link. Its token is a capability (PRD 6.3):
 * whoever holds it joins the run and reads its mailbox, its codes included, until the run ends or
 * the reset; only its keyed digest is stored. Asked again, a new token replaces the old one.
 */
export async function shareRun(
  db: Database,
  secret: string,
  visitor: string,
  id: string,
): Promise<Outcome<{ token: string }>> {
  if (!UUID.test(id) || !(await holdsOpenRun(db, visitor, id))) return notFound()
  const token = newToken()
  await db
    .update(t.journeyRun)
    .set({ shareTokenHash: digest(secret, 'journey_share', token) })
    .where(eq(t.journeyRun.id, id))
  return ok({ token })
}

/** Joins a run by its link's token; a spent run or an unknown token is not found. */
export async function joinRun(
  db: Database,
  secret: string,
  visitor: string,
  token: unknown,
  now = new Date(),
): Promise<Outcome<RunView & { joined: boolean }>> {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{40,60}$/.test(token)) return notFound()
  await touchVisitor(db, visitor, now)
  const [run] = await db
    .select()
    .from(t.journeyRun)
    .where(
      and(
        eq(t.journeyRun.shareTokenHash, digest(secret, 'journey_share', token)),
        eq(t.journeyRun.state, 'started'),
      ),
    )
  if (!run) return notFound()
  return ok({ ...view(run, visitor), ...(await joinRow(db, run, visitor, now)) })
}

/**
 * The guide's step (validated on the state of the file by the journeys' data, PRD 4.1 rule 3),
 * or the run's end: `ended` when its last step is done, `abandoned` on « Quitter le parcours ».
 * An ended journey joins the visitor's progress, which survives a reset (PRD 4.4).
 */
export async function moveRun(
  db: Database,
  visitor: string,
  id: string,
  input: { step?: unknown; state?: unknown },
  now = new Date(),
  /** The step the run must still be on: a move read on a step another tab has left is refused. */
  from?: number,
): Promise<Outcome<RunView>> {
  if (!UUID.test(id) || !(await holdsOpenRun(db, visitor, id))) return notFound()
  const step = input.step
  const state = input.state
  if (
    step !== undefined &&
    !(Number.isInteger(step) && (step as number) >= 1 && (step as number) <= 12)
  )
    return invalid({ step: 'invalid' })
  if (state !== undefined && state !== 'ended' && state !== 'abandoned')
    return invalid({ state: 'invalid' })
  const [held] = await db.select().from(t.journeyRun).where(eq(t.journeyRun.id, id))
  if (held && (ONE_GROUP as readonly string[]).includes(held.journey)) {
    // J8 and J9 are played once for everyone (PRD 6.6): only the guide's path ends them, on the
    // last step once its data state is reached (`moveGuidedRun`, `endRun`), never this bare
    // move; one who leaves leaves the group, not the run, unless they started it and play it alone.
    if (state === 'ended') return wrongStatus('ends_with_file')
    if (state === 'abandoned' && held.visitorId !== visitor) {
      await db
        .delete(t.journeyRunMember)
        .where(and(eq(t.journeyRunMember.runId, id), eq(t.journeyRunMember.visitorId, visitor)))
      return ok(view(held, visitor))
    }
    if (state === 'abandoned') {
      const [other] = await db
        .select({ v: t.journeyRunMember.visitorId })
        .from(t.journeyRunMember)
        .where(eq(t.journeyRunMember.runId, id))
        .limit(1)
      if (other) {
        // The group goes on: the first who joined takes the run over.
        await db.transaction(async (tx) => {
          await lockRegister(tx)
          await tx.update(t.journeyRun).set({ visitorId: other.v }).where(eq(t.journeyRun.id, id))
          await tx
            .delete(t.journeyRunMember)
            .where(and(eq(t.journeyRunMember.runId, id), eq(t.journeyRunMember.visitorId, other.v)))
        })
        return ok(view({ ...held, visitorId: other.v }, visitor))
      }
      // J7 alone: its file is Corbélie's, which the seed holds once and its start made. The run
      // stays open, joined by the next who starts J7 where it stands, never lost until the reset.
      if (GROUP_WITH_CLIENT.includes(held.journey)) return ok(view(held, visitor))
    }
  }
  const [row] = await db
    .update(t.journeyRun)
    .set({
      ...(step !== undefined ? { step: step as number } : {}),
      ...(state ? { state: state as 'ended' | 'abandoned', endedAt: now } : {}),
    })
    .where(
      and(
        eq(t.journeyRun.id, id),
        eq(t.journeyRun.state, 'started'),
        ...(from !== undefined ? [eq(t.journeyRun.step, from)] : []),
      ),
    )
    .returning()
  if (!row && from !== undefined) return invalid({ step: 'moved' })
  if (!row) return notFound()
  if (state === 'ended') {
    await db
      .update(t.visitor)
      .set({ done: doneWith(row.journey, row.entry) })
      .where(eq(t.visitor.id, visitor))
  }
  return ok(view(row, visitor))
}

/**
 * Ends a run once its last step's data state is reached (PRD 4.1 rule 3, `moveGuidedRun`): the
 * end of J8 and J9 for all their members (`2026-12-08-group-journeys.md`). Every visitor of the
 * run counts it as done.
 */
export async function endRun(db: Database, id: string, now = new Date()): Promise<boolean> {
  if (!UUID.test(id)) return false
  const [row] = await db
    .update(t.journeyRun)
    .set({ state: 'ended', endedAt: now })
    .where(and(eq(t.journeyRun.id, id), eq(t.journeyRun.state, 'started')))
    .returning()
  if (!row) return false
  const members = await db
    .select({ v: t.journeyRunMember.visitorId })
    .from(t.journeyRunMember)
    .where(eq(t.journeyRunMember.runId, id))
  await db
    .update(t.visitor)
    .set({ done: doneWith(row.journey, row.entry) })
    .where(inArray(t.visitor.id, [row.visitorId, ...members.map((m) => m.v)]))
  return true
}

/**
 * A visitor's finished journeys with this one added after them, and the entry it was played
 * from (`J1:adviser`): the progress of PRD 4.4, which a reset keeps, counts both (DL-12's thread).
 */
function doneWith(journey: string, entry: string) {
  const tag = `${journey}:${entry}`
  return sql`${t.visitor.done} || (SELECT coalesce(jsonb_agg(v), '[]'::jsonb)
    FROM unnest(ARRAY[${journey}::text, ${tag}::text]) AS v WHERE NOT ${t.visitor.done} ? v)`
}

/** What a reset or a checkpoint would erase, shown before it confirms (DL-15). */
export async function resetCounts(db: Database) {
  const [runs] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(t.journeyRun)
    .where(sql`${t.journeyRun.holderId} IS NOT NULL`)
  const [accounts] = await db
    .select({ n: sql<number>`count(DISTINCT ${t.timelineEvent.subjectId})::int` })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'user'),
        eq(t.timelineEvent.action, 'auth.account_created'),
        sql`${t.timelineEvent.after}->>'by' = 'sign_up'`,
      ),
    )
  return { accounts: accounts?.n ?? 0, journeyFiles: runs?.n ?? 0 }
}
