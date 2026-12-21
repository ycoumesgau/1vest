import { type AnyColumn, and, eq, inArray, isNull, or, type SQL, sql } from 'drizzle-orm'
import type { Database } from '../db/client'
import { currentVisitor } from '../db/context'
import * as t from '../db/schema'

/**
 * The display filter of the guided journeys (PRD 50, 6.2; `docs/adr/2026-12-07-guided-journeys.md`):
 * in a shared list and its total, a visitor sees the seed and what carries their own mark; what
 * carries another visitor's mark is hidden until « Afficher les dossiers des autres visiteurs »
 * (DL-13) is on. It is a display filter, not an access rule: it only ever narrows a list the
 * access functions already allowed, a detail read never calls it, and an export, the register and
 * the audit log never do.
 */
export type Seen = { visitors: readonly string[]; others: boolean }

/**
 * What the running request sees: its visitor, those who share a run with it, and its switch. No
 * request (a script, a job, a test without one), everything; a request without a mark, the seed.
 */
export function seenNow(): Seen {
  const context = currentVisitor()
  if (!context) return { visitors: [], others: true }
  const visitors = context.visitor ? [context.visitor, ...(context.companions ?? [])] : []
  return { visitors, others: context.others }
}

const mine = (mark: AnyColumn, seen: Seen): SQL =>
  (seen.visitors.length > 0
    ? or(isNull(mark), inArray(mark, [...seen.visitors]))
    : isNull(mark)) as SQL

/**
 * The condition that keeps a row whose marks (its own, its holder's…) are each null or one the
 * visitor sees. One condition for a list and its total, so that a count never disagrees with the
 * rows under it (PRD 6.2, point 5). Undefined when nothing is filtered (the switch is on, or no
 * request), so it drops out of an `and(...)`.
 */
export function visible(marks: readonly AnyColumn[], seen: Seen = seenNow()): SQL | undefined {
  if (seen.others || marks.length === 0) return undefined
  const each = marks.map((m) => mine(m, seen))
  return each.length === 1
    ? each[0]
    : sql.join(
        each.map((c) => sql`(${c})`),
        sql` AND `,
      )
}

/** `alias.visitor_id` carries a mark this visitor does not see. */
const hidden = (alias: string, seen: Seen): SQL => {
  const mark = sql.raw(`${alias}.visitor_id`)
  return seen.visitors.length > 0
    ? sql`(${mark} IS NOT NULL AND ${mark} NOT IN (${sql.join(
        seen.visitors.map((v) => sql`${v}::uuid`),
        sql`, `,
      )}))`
    : sql`(${mark} IS NOT NULL)`
}

/**
 * The same rule through a holder: a row whose holder (by `holderId`, which may be null) carries a
 * mark the visitor does not see is left out. What a list of orders, tasks or events uses, whose
 * rows a visitor's file made on a holder they created.
 */
export function visibleHolder(holderId: AnyColumn | SQL, seen: Seen = seenNow()): SQL | undefined {
  if (seen.others) return undefined
  return sql`NOT EXISTS (SELECT 1 FROM app.holder h WHERE h.id = ${holderId} AND ${hidden('h', seen)})`
}

/** Through an order: its own mark and its holder's. */
export function visibleSubscription(
  subscriptionId: AnyColumn | SQL,
  seen: Seen = seenNow(),
): SQL | undefined {
  if (seen.others) return undefined
  return sql`NOT EXISTS (SELECT 1 FROM app.subscription s LEFT JOIN app.holder h ON h.id = s.holder_id
    WHERE s.id = ${subscriptionId} AND (${hidden('s', seen)} OR ${hidden('h', seen)}))`
}

/**
 * A task of the work queue: its own mark, and the mark of what it is about (an order, a file, a
 * payment, a request « Être mis en relation »), so that a task a job wrote later for a visitor's
 * file is that visitor's too.
 */
export function visibleTask(
  task: {
    visitorId: AnyColumn
    subscriptionId: AnyColumn
    investorFileId: AnyColumn
    paymentId: AnyColumn
    adviserIntroductionId: AnyColumn
  },
  seen: Seen = seenNow(),
): SQL | undefined {
  if (seen.others) return undefined
  return and(
    visible([task.visitorId], seen),
    visibleSubscription(task.subscriptionId, seen),
    sql`NOT EXISTS (SELECT 1 FROM app.investor_file f JOIN app.holder h ON h.id = f.holder_id
      WHERE f.id = ${task.investorFileId} AND ${hidden('h', seen)})`,
    sql`NOT EXISTS (SELECT 1 FROM app.payment p JOIN app.subscription s ON s.id = p.subscription_id
      LEFT JOIN app.holder h ON h.id = s.holder_id
      WHERE p.id = ${task.paymentId} AND (${hidden('s', seen)} OR ${hidden('h', seen)}))`,
    sql`NOT EXISTS (SELECT 1 FROM app.adviser_introduction i JOIN app.holder h ON h.id = i.holder_id
      WHERE i.id = ${task.adviserIntroductionId} AND (${hidden('i', seen)} OR ${hidden('h', seen)}))`,
  )
}

/**
 * A row about a subject named by its type and id (a notification): the subject's mark, and its
 * holder's, for an order, a file, a holder or a redemption request; anything else is shown.
 */
export function visibleSubject(
  subjectType: AnyColumn,
  subjectId: AnyColumn,
  seen: Seen = seenNow(),
): SQL | undefined {
  if (seen.others) return undefined
  return sql`CASE ${subjectType}
    WHEN 'subscription' THEN ${visibleSubscription(subjectId, seen)}
    WHEN 'holder' THEN ${visibleHolder(subjectId, seen)}
    WHEN 'investor_file' THEN NOT EXISTS (SELECT 1 FROM app.investor_file f
      JOIN app.holder h ON h.id = f.holder_id WHERE f.id = ${subjectId} AND ${hidden('h', seen)})
    WHEN 'redemption_request' THEN NOT EXISTS (SELECT 1 FROM app.redemption_request r
      JOIN app.holder h ON h.id = r.holder_id
      WHERE r.id = ${subjectId} AND (${hidden('r', seen)} OR ${hidden('h', seen)}))
    ELSE true END`
}

/**
 * The same rule for a line of the timeline, whose mark stays outside its hashed form: an event
 * another visitor's request wrote (`visitor_action`) is left out of an activity feed.
 */
export function visibleEvent(eventId: AnyColumn | SQL, seen: Seen = seenNow()): SQL | undefined {
  if (seen.others) return undefined
  return sql`NOT EXISTS (SELECT 1 FROM app.visitor_action a WHERE a.event_id = ${eventId}
    AND ${hidden('a', seen)})`
}

/** In memory, the same rule, for a list composed after its read. */
export const shownTo = (seen: Seen, ...marks: (string | null | undefined)[]): boolean =>
  seen.others || marks.every((m) => !m || seen.visitors.includes(m))

/**
 * The visitor's row, written the first time `core` keeps something for the mark (a run, the
 * progress, the mailbox read); its last visit is kept. Never a right.
 */
export async function touchVisitor(db: Pick<Database, 'insert'>, id: string, now = new Date()) {
  await db
    .insert(t.visitor)
    .values({ id, firstSeenAt: now, lastSeenAt: now })
    .onConflictDoUpdate({ target: t.visitor.id, set: { lastSeenAt: now } })
}

/** The progress of a browser (PRD 4.4): the journeys finished and the video seen. */
export async function progressOf(db: Database, id: string) {
  const [row] = await db
    .select({ done: t.visitor.done, videoSeenAt: t.visitor.videoSeenAt })
    .from(t.visitor)
    .where(eq(t.visitor.id, id))
  // The journeys' codes; their entries (`J1:adviser`) are the catalogue's (`catalogueFor`).
  const done = (row?.done ?? []).filter((d) => !d.includes(':'))
  return { done, videoSeen: Boolean(row?.videoSeenAt) }
}

/** « Revoir la présentation »: the video was seen, so the home shows it discreetly (PRD 4.3). */
export async function markVideoSeen(db: Database, id: string, now = new Date()) {
  await touchVisitor(db, id, now)
  await db
    .update(t.visitor)
    .set({ videoSeenAt: sql`coalesce(${t.visitor.videoSeenAt}, ${now})` })
    .where(eq(t.visitor.id, id))
  return progressOf(db, id)
}
