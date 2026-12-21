import { sql } from 'drizzle-orm'
import { bigint, check, index, integer, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { app, at, createdAt, id } from './_schema'
import { investorFile } from './files'
import { appUser, organisation, person } from './parties'

/**
 * Compliance's decisions on an entity's beneficial owners (BO-42 block 2, #889, granted on
 * comment 7488560887). The candidates are computed from the validated graph on every read and
 * never stored: a candidate is not a fact. What is stored is each decision, one row per gesture,
 * never edited (a trigger refuses it): the latest row for an entity and a person is the one in
 * force, and it holds only while the chain it rested on (`link_ids`, `share_bp`) is the one the
 * graph gives now; a link added, corrected or removed re-opens it.
 */
export const beneficialOwnerDecisionKind = app.enum('beneficial_owner_decision_kind', [
  'confirmed',
  'set_aside',
  'other_means',
  'cancelled',
])

export const beneficialOwnerDecision = app.table(
  'beneficial_owner_decision',
  {
    id: id(),
    /** The order of the decisions, even within one millisecond. */
    seq: bigint('seq', { mode: 'number' }).generatedAlwaysAsIdentity(),
    /** The entity whose owner is decided. */
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisation.id),
    /** The file it was decided in. */
    investorFileId: uuid('investor_file_id')
      .notNull()
      .references(() => investorFile.id),
    personId: uuid('person_id')
      .notNull()
      .references(() => person.id),
    decision: beneficialOwnerDecisionKind('decision').notNull(),
    /** The share the rules computed when it was decided, in basis points. */
    shareBp: integer('share_bp'),
    /** `capital`, `votes` or `legal_representative`: what made the person a candidate. */
    basis: text('basis'),
    /** The validated links the decision rested on, sorted. */
    linkIds: uuid('link_ids').array().notNull().default(sql`'{}'::uuid[]`),
    reason: text('reason'),
    decidedBy: uuid('decided_by')
      .notNull()
      .references(() => appUser.id),
    decidedAt: at('decided_at').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('beneficial_owner_decision_person_idx').on(t.organisationId, t.personId, t.seq),
    check(
      'beneficial_owner_decision_basis',
      sql`${t.basis} IS NULL OR ${t.basis} IN ('capital', 'votes', 'legal_representative')`,
    ),
    // A candidate set aside, or a control by other means, is always explained.
    check(
      'beneficial_owner_decision_reason',
      sql`${t.decision} NOT IN ('set_aside', 'other_means') OR ${t.reason} IS NOT NULL`,
    ),
    check(
      'beneficial_owner_decision_share',
      sql`${t.shareBp} IS NULL OR (${t.shareBp} >= 0 AND ${t.shareBp} <= 10000)`,
    ),
  ],
)

/**
 * The one-time banners of « Détention et contrôle » (D1 (suite) v62 19 a, 21 a, 21 b; core's « seen »
 * mark accepted on #1234): an answer of 1vest on a link, seen by one member of the entity's
 * team. One row per member and answer, set when the banner is dismissed or the link's box opened;
 * no timeline row, no outbox row, no e-mail: it changes nothing of the file. `answer_key` names
 * the answer as core serves it (its kind, the link and the answer's moment).
 */
export const ownershipAnswerSeen = app.table(
  'ownership_answer_seen',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => appUser.id),
    investorFileId: uuid('investor_file_id')
      .notNull()
      .references(() => investorFile.id),
    answerKey: text('answer_key').notNull(),
    seenAt: createdAt(),
  },
  (t) => [
    uniqueIndex('ownership_answer_seen_once_idx').on(t.userId, t.investorFileId, t.answerKey),
    check('ownership_answer_seen_key_length', sql`char_length(${t.answerKey}) <= 200`),
  ],
)
