import { sql } from 'drizzle-orm'
import { check, index, jsonb, smallint, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { app, at, createdAt, id } from './_schema'
import { holder } from './parties'

/**
 * The guided journeys' layer in `core` (`docs/prd/50-demo-guidance.md`, decision record
 * `2026-12-07-guided-journeys.md`). Nothing here is a right: no access function reads a mark.
 */

/**
 * A browser's visitor mark (PRD 6.2), kept through a reset: the journeys it finished and whether
 * it saw the presentation video (PRD 4.4). Born the first time `core` keeps something for it.
 */
export const visitor = app.table('visitor', {
  id: uuid('id').primaryKey(),
  /**
   * The codes of the journeys played to their end (« Terminé »), in the order they ended, and
   * each entry a journey was finished from (`J1:adviser`), once each.
   */
  done: jsonb('done').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  videoSeenAt: at('video_seen_at'),
  firstSeenAt: at('first_seen_at').notNull().defaultNow(),
  lastSeenAt: at('last_seen_at').notNull().defaultNow(),
})

export const journeyRunState = app.enum('journey_run_state', ['started', 'ended', 'abandoned'])

/**
 * One visitor's play of one journey (« Partie », PRD section 2): its file's client is a holder
 * marked with the run; J8 and J9 have none (6.6), and one open run each at a time.
 */
export const journeyRun = app.table(
  'journey_run',
  {
    id: id(),
    /** `J1` to `J10`, `X1` to `X8` (`JOURNEY`, `runs.ts`). */
    journey: text('journey').notNull(),
    /** The profession the run entered by (PRD 3.2, « Entrées par métier »). */
    entry: text('entry').notNull(),
    visitorId: uuid('visitor_id')
      .notNull()
      .references(() => visitor.id),
    state: journeyRunState('state').notNull().default('started'),
    /** The step the guide shows, from 1. */
    step: smallint('step').notNull().default(1),
    /** The client of the journey file; null for J8 and J9 and while it is prepared. */
    holderId: uuid('holder_id').references(() => holder.id),
    /** The client's address: an alias of the demo mailbox, whose e-mails are kept (section 5). */
    clientEmail: text('client_email'),
    /** « Jouer ce dossier à plusieurs » (DL-14): the share token's keyed digest. */
    shareTokenHash: text('share_token_hash'),
    createdAt: createdAt(),
    endedAt: at('ended_at'),
  },
  (t) => [
    index('journey_run_visitor_idx').on(t.visitorId, t.createdAt),
    uniqueIndex('journey_run_share_key').on(t.shareTokenHash),
    uniqueIndex('journey_run_client_email_key').on(sql`lower(${t.clientEmail})`),
    // J8 and J9 reach data every visitor reads: one open run each (PRD 6.6); once played, each
    // visitor reads it on a run of their own (`read`, « Lire le parcours »).
    uniqueIndex('journey_run_one_group_key')
      .on(t.journey)
      .where(sql`${t.state} = 'started' AND ${t.journey} IN ('J8', 'J9') AND ${t.entry} <> 'read'`),
    // One reading started per visitor and journey, whatever a second tab or click asks.
    uniqueIndex('journey_run_read_key')
      .on(t.journey, t.visitorId)
      .where(sql`${t.state} = 'started' AND ${t.entry} = 'read'`),
    check('journey_run_step', sql`${t.step} BETWEEN 1 AND 12`),
    check('journey_run_ended', sql`(${t.state} = 'started') = (${t.endedAt} IS NULL)`),
  ],
)

/** A visitor who joined a run by its link (PRD 6.3). */
export const journeyRunMember = app.table(
  'journey_run_member',
  {
    runId: uuid('run_id')
      .notNull()
      .references(() => journeyRun.id),
    visitorId: uuid('visitor_id').notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('journey_run_member_key').on(t.runId, t.visitorId)],
)

/**
 * Which visitor's request wrote a timeline row, for the caps counted per visitor (PRD 6.7). A
 * table beside the timeline rather than a column of it, so that the register's written form does
 * not change: written by a trigger on the timeline's insert when `app.visitor` is set.
 */
export const visitorAction = app.table(
  'visitor_action',
  {
    eventId: uuid('event_id').primaryKey(),
    visitorId: uuid('visitor_id').notNull(),
    action: text('action').notNull(),
    occurredAt: at('occurred_at').notNull(),
  },
  (t) => [index('visitor_action_idx').on(t.visitorId, t.action, t.occurredAt)],
)

/**
 * The presenter's code tried (DL-15): each wrong code, by mark and by keyed IP digest, so that
 * three lock both for 15 minutes. Kept through a reset, like the visitors.
 */
export const presenterAttempt = app.table(
  'presenter_attempt',
  {
    id: id(),
    visitorId: uuid('visitor_id'),
    ipHash: text('ip_hash').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('presenter_attempt_visitor_idx').on(t.visitorId, t.createdAt),
    index('presenter_attempt_ip_idx').on(t.ipHash, t.createdAt),
  ],
)

/**
 * A reset announced (owner, 15 December 2026; D3 v233, D0 v159): the soft reset (`demo`), the
 * full one (`full`) or a checkpoint (its key), done 10 seconds after it is announced unless the
 * one who announced it cancels it. Every open page shows it meanwhile. Emptied by the reset it
 * announced; one announced at a time.
 */
export const demoReset = app.table(
  'demo_reset',
  {
    id: id(),
    gesture: text('gesture').notNull(),
    /** The announcer's keyed digest of the token that cancels it or runs it. */
    tokenHash: text('token_hash').notNull(),
    visitorId: uuid('visitor_id'),
    /** The staff user who announced it in BO-94; null from a journey's card. */
    userId: uuid('user_id'),
    /** When it runs. */
    runAt: at('run_at').notNull(),
    cancelledAt: at('cancelled_at'),
    /** When a runner claimed it (the page that announced it, or the server): it runs once. */
    startedAt: at('started_at'),
    failedAt: at('failed_at'),
    createdAt: createdAt(),
  },
  (t) => [index('demo_reset_run_at_idx').on(t.runAt)],
)
