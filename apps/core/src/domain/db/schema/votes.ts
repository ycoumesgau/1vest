import { sql } from 'drizzle-orm'
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  text,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { app, at, createdAt, id, updatedAt, visitorMark } from './_schema'
import { document } from './documents'
import { fundEvent } from './events'
import { fund } from './funds'
import { appUser, holder } from './parties'

/**
 * A vote of a fund's holders (back-office PRD BO-82, investor PRD INV-28 and INV-29): at an
 * assembly (`fund_event_id`), or a written consultation of the investors, outside any assembly.
 * The middle office writes its resolutions while it is a `draft`, then opens it with a day and a
 * closing time: the resolutions no longer change, each holder concerned votes once, by one of its
 * signatories, and the result is read once it is closed (a read, never a stored figure).
 *
 * The weight of a holder is its commitment over `commitments_total`, read when it opens: the sum
 * of the commitments of the fund, or, on an `example` the seed invented on a published fund (14), an
 * example total, marked on screen as the other holders' votes are (`resolution.example_*_bp`).
 */
export const consultation = app.table(
  'consultation',
  {
    id: id(),
    fundId: uuid('fund_id')
      .notNull()
      .references(() => fund.id),
    /** The assembly it is voted at; null for a written consultation. */
    fundEventId: uuid('fund_event_id').references((): AnyPgColumn => fundEvent.id),
    /** `draft` (its resolutions are written), `open` (from `opens_on` until `closes_at`), `cancelled`. */
    status: text('status').notNull().default('draft'),
    /** The day the vote opens (Paris). */
    opensOn: date('opens_on'),
    /** When the vote closes: at the latest the assembly's day. */
    closesAt: at('closes_at'),
    /** Minor units: the commitments the weights are taken of, read when it opens. */
    commitmentsTotal: bigint('commitments_total', { mode: 'number' }),
    /** The consultation's letter, a generic document of the fund. */
    letterDocumentId: uuid('letter_document_id').references((): AnyPgColumn => document.id),
    /** Invented by the seed on a published fund: « Exemple de démonstration » wherever it shows (14). */
    example: boolean('example').notNull().default(false),
    createdBy: uuid('created_by').references(() => appUser.id),
    openedAt: at('opened_at'),
    openedBy: uuid('opened_by').references(() => appUser.id),
    cancelledAt: at('cancelled_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('consultation_fund_event_key').on(t.fundEventId),
    index('consultation_fund_idx').on(t.fundId),
    check('consultation_status', sql`${t.status} IN ('draft', 'open', 'cancelled')`),
    check(
      'consultation_open',
      sql`(${t.status} <> 'draft' OR ${t.openedAt} IS NULL)
        AND (${t.status} <> 'open' OR ${t.openedAt} IS NOT NULL)
        AND (${t.openedAt} IS NULL) = (${t.opensOn} IS NULL)
        AND (${t.openedAt} IS NULL) = (${t.closesAt} IS NULL)
        AND (${t.openedAt} IS NULL) = (${t.commitmentsTotal} IS NULL)
        AND (${t.status} = 'cancelled') = (${t.cancelledAt} IS NOT NULL)`,
    ),
    check('consultation_total', sql`${t.commitmentsTotal} IS NULL OR ${t.commitmentsTotal} > 0`),
    check(
      'consultation_closes_after_opening',
      sql`${t.closesAt} IS NULL OR ${t.closesAt} > ${t.opensOn}::timestamp AT TIME ZONE 'Europe/Paris'`,
    ),
  ],
)

/**
 * A resolution put to the vote (BO-82): its title, the text the holders read as it is, and the
 * majority the fund's rules require, chosen by the middle office, never inferred. On an example,
 * the other holders' votes, in basis points of the commitments, invented and marked.
 */
export const resolution = app.table(
  'resolution',
  {
    id: id(),
    consultationId: uuid('consultation_id')
      .notNull()
      .references(() => consultation.id),
    rank: integer('rank').notNull(),
    title: text('title').notNull(),
    text: text('text').notNull(),
    /** The full text, a generic document of the fund, when there is one. */
    textDocumentId: uuid('text_document_id').references((): AnyPgColumn => document.id),
    /** `simple` (more than half of the commitments), `two_thirds`, `unanimity`. */
    majority: text('majority').notNull(),
    exampleForBp: integer('example_for_bp'),
    exampleAgainstBp: integer('example_against_bp'),
    exampleAbstainBp: integer('example_abstain_bp'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('resolution_rank_key').on(t.consultationId, t.rank),
    // The target of a vote's key to its consultation's resolution.
    unique('resolution_consultation_key').on(t.id, t.consultationId),
    check('resolution_rank', sql`${t.rank} >= 1`),
    check('resolution_majority', sql`${t.majority} IN ('simple', 'two_thirds', 'unanimity')`),
    check(
      'resolution_example',
      sql`(${t.exampleForBp} IS NULL AND ${t.exampleAgainstBp} IS NULL AND ${t.exampleAbstainBp} IS NULL)
        OR (${t.exampleForBp} >= 0 AND ${t.exampleAgainstBp} >= 0 AND ${t.exampleAbstainBp} >= 0
          AND ${t.exampleForBp} + ${t.exampleAgainstBp} + ${t.exampleAbstainBp} <= 10000)`,
    ),
  ],
)

/** A holder concerned, and its commitment in the fund, as read when the vote opened. */
export const consultationVoter = app.table(
  'consultation_voter',
  {
    id: id(),
    consultationId: uuid('consultation_id')
      .notNull()
      .references(() => consultation.id),
    holderId: uuid('holder_id')
      .notNull()
      .references(() => holder.id),
    /** Minor units. */
    commitmentAmount: bigint('commitment_amount', { mode: 'number' }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique('consultation_voter_key').on(t.consultationId, t.holderId),
    index('consultation_voter_holder_idx').on(t.holderId),
    check('consultation_voter_amount', sql`${t.commitmentAmount} > 0`),
  ],
)

/** A holder's vote on one resolution, by one of its signatories: once, never changed. */
export const consultationVote = app.table(
  'consultation_vote',
  {
    id: id(),
    consultationId: uuid('consultation_id')
      .notNull()
      .references(() => consultation.id),
    resolutionId: uuid('resolution_id')
      .notNull()
      .references(() => resolution.id),
    holderId: uuid('holder_id')
      .notNull()
      .references(() => holder.id),
    choice: text('choice').notNull(),
    votedBy: uuid('voted_by')
      .notNull()
      .references(() => appUser.id),
    votedAt: at('voted_at').notNull(),
    /**
     * The guided journeys' mark (`docs/adr/2026-12-07-guided-journeys.md`): a vote cast in a
     * visit is that visitor's, so that the next visitor of the same profile votes again.
     */
    visitorId: visitorMark(),
    createdAt: createdAt(),
  },
  (t) => [
    // Once per resolution, holder and visitor (the seed's and a script's, no mark).
    uniqueIndex('consultation_vote_key').on(
      t.resolutionId,
      t.holderId,
      sql`coalesce(${t.visitorId}, '00000000-0000-0000-0000-000000000000'::uuid)`,
    ),
    // Only a holder the consultation called, on one of its own resolutions.
    foreignKey({
      name: 'consultation_vote_voter_fk',
      columns: [t.consultationId, t.holderId],
      foreignColumns: [consultationVoter.consultationId, consultationVoter.holderId],
    }),
    foreignKey({
      name: 'consultation_vote_resolution_fk',
      columns: [t.resolutionId, t.consultationId],
      foreignColumns: [resolution.id, resolution.consultationId],
    }),
    index('consultation_vote_holder_idx').on(t.consultationId, t.holderId),
    check('consultation_vote_choice', sql`${t.choice} IN ('for', 'against', 'abstain')`),
  ],
)
