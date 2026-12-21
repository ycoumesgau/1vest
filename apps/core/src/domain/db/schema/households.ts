import { sql } from 'drizzle-orm'
import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  type PgTableExtraConfigValue,
  text,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { app, at, createdAt, id, updatedAt, visitorMark } from './_schema'
import { document } from './documents'
import { meetingPack } from './meeting-packs'
import { appUser, organisation, person } from './parties'

/**
 * The household (« Foyer ») an adviser firm follows, its clients, their yearly reviews and the
 * firm's yearly attestation (foundations 4.5 and 4.6; partner PRD, PAR-62). The owner chose on
 * 01/12/2026 to build them as the foundations propose (open point 20, issue #93). Read through
 * the firm only: a household gives the firm nothing more than its holders already do.
 */

/**
 * What the firm follows and advises: one firm, one referent adviser. Every client of a firm is
 * in a household of that firm, of one person by default; a direct client has none.
 */
export const household = app.table(
  'household',
  {
    id: id(),
    /** The visitor whose request made it (PRD 50, 6.2): the display filter's key. */
    visitorId: visitorMark(),
    adviserFirmId: uuid('adviser_firm_id')
      .notNull()
      .references(() => organisation.id),
    /** « Foyer Santerre »; none for a household of one, which its client names. */
    name: text('name'),
    referentAdviserId: uuid('referent_adviser_id').references(() => appUser.id),
    /** « Contact principal »: a current member, the first one by default (held by `core`). */
    mainContactPersonId: uuid('main_contact_person_id').references((): AnyPgColumn => person.id),
    createdBy: uuid('created_by').references(() => appUser.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t): PgTableExtraConfigValue[] => [
    // The key a holder, a member and a review are checked against: their firm is the household's.
    unique('household_firm_key').on(t.id, t.adviserFirmId),
    index('household_firm_idx').on(t.adviserFirmId),
  ],
)

/**
 * A member's tie to the household's main contact, « Épouse » (D2 v148 PAR-21-foyer). Every member
 * is an adult client: a child or a parent is one of age (minors are out of scope, foundations 15).
 */
export const householdTie = app.enum('household_tie', ['spouse', 'partner', 'child', 'parent'])

/**
 * A client (« Client ») of the household: a natural person the firm follows, the person behind a
 * holder of the firm or with a validated relationship to a company holder of the firm. One row
 * per household and person; one current membership per person and firm.
 */
export const householdMember = app.table(
  'household_member',
  {
    id: id(),
    householdId: uuid('household_id').notNull(),
    adviserFirmId: uuid('adviser_firm_id').notNull(),
    personId: uuid('person_id')
      .notNull()
      .references(() => person.id),
    startedOn: date('started_on').notNull(),
    endedOn: date('ended_on'),
    /** Their tie to the main contact; none for the main contact or when the firm has not said. */
    tie: householdTie('tie'),
    createdAt: createdAt(),
  },
  (t): PgTableExtraConfigValue[] => [
    foreignKey({
      name: 'household_member_household_fk',
      columns: [t.householdId, t.adviserFirmId],
      foreignColumns: [household.id, household.adviserFirmId],
    }),
    unique('household_member_key').on(t.householdId, t.personId),
    uniqueIndex('household_member_current_key')
      .on(t.personId, t.adviserFirmId)
      .where(sql`${t.endedOn} IS NULL`),
    check('household_member_dates', sql`${t.endedOn} IS NULL OR ${t.endedOn} >= ${t.startedOn}`),
  ],
)

export const reviewOutcome = app.enum('review_outcome', [
  /** « Revue faite ». */
  'done',
  /** « Revue proposée, refusée par le client ». */
  'offered_declined',
  /** « Revue proposée, sans réponse ». */
  'offered_no_answer',
])

export const reviewChannel = app.enum('review_channel', ['meeting', 'video', 'phone', 'mail'])

/**
 * A client's yearly review (foundations 4.5, `client_review`): one per client, firm and year, its
 * last record standing; a change is written in the timeline. A company holder counts for the
 * members related to it: its outcome is theirs.
 */
export const clientReview = app.table(
  'client_review',
  {
    id: id(),
    adviserFirmId: uuid('adviser_firm_id').notNull(),
    householdId: uuid('household_id').notNull(),
    personId: uuid('person_id').notNull(),
    year: integer('year').notNull(),
    reviewedOn: date('reviewed_on').notNull(),
    outcome: reviewOutcome('outcome').notNull(),
    channel: reviewChannel('channel').notNull(),
    /** « Compte rendu », a file of the firm. */
    reportDocumentId: uuid('report_document_id'),
    /**
     * The meeting pack it was recorded from (PAR-71 rule 6, « Enregistrer comme revue annuelle »),
     * kept once it is edited elsewhere, so the pack tells it has its own date (D2 v182 14 e).
     */
    meetingPackId: uuid('meeting_pack_id').references((): AnyPgColumn => meetingPack.id),
    /** Its date follows the pack's « Date du rendez-vous »: until edited through PAR-21 or PAR-62. */
    followsMeeting: boolean('follows_meeting').notNull().default(false),
    recordedBy: uuid('recorded_by')
      .notNull()
      .references(() => appUser.id),
    recordedAt: at('recorded_at').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      name: 'client_review_household_fk',
      columns: [t.householdId, t.adviserFirmId],
      foreignColumns: [household.id, household.adviserFirmId],
    }),
    foreignKey({
      name: 'client_review_member_fk',
      columns: [t.householdId, t.personId],
      foreignColumns: [householdMember.householdId, householdMember.personId],
    }),
    // The report is one of the firm's own files.
    foreignKey({
      name: 'client_review_report_fk',
      columns: [t.reportDocumentId, t.adviserFirmId],
      foreignColumns: [document.id, document.adviserFirmId],
    }),
    uniqueIndex('client_review_key').on(t.adviserFirmId, t.personId, t.year),
    index('client_review_household_idx').on(t.householdId, t.year),
    index('client_review_meeting_pack_idx').on(t.meetingPackId),
    check('client_review_year', sql`${t.year} = extract(year FROM ${t.reviewedOn})::integer`),
    check('client_review_follows', sql`NOT ${t.followsMeeting} OR ${t.meetingPackId} IS NOT NULL`),
  ],
)

/** `draft` while the head prepares it; `sent` once signed; `read` by 1vest; `replaced` by a correction. */
export const attestationStatus = app.enum('attestation_status', [
  'draft',
  'sent',
  'read',
  'replaced',
])

/** « Services rendus » (PAR-62, step 2): what the head ticks; the review is computed. */
export type AttestationServices = {
  statement: boolean
  range: boolean
  /** « Autre service », in one sentence; null when not ticked. */
  other: string | null
}

/** What a sent version keeps: its counts, computed from the reviews, and its list. */
export type AttestationContent = {
  households: number
  clients: number
  subscribers: number
  done: number
  declined: number
  noAnswer: number
  /** The day the counts were computed (« Calculé le … »). */
  computedOn: string
  list: {
    householdId: string
    name: string
    /** Its place in the joined list, in the order of names: its first client's last name. */
    sortName: string
    /** A household of more than one subscriber has its heading in the joined list. */
    grouped: boolean
    clients: {
      personId: string
      name: string
      outcome: string
      reviewedOn: string
      channel: string
    }[]
    subscribers: number
    referent: string | null
    /** A client who left the firm during the year (D2 v149 `PAR-62-suite` state 14): the day. */
    left?: string
    /**
     * One line per subscriber (D2 v148 `PAR-62-liste`): a client in its own name has its own
     * review, a company the household's; a member who subscribes nothing is not named.
     */
    lines: {
      name: string
      company: boolean
      outcome: string
      reviewedOn: string
      channel: string
      report: boolean
    }[]
  }[]
}

/**
 * The firm's yearly attestation (foundations 4.5, `quality_attestation`): a draft, then each sent
 * version with its content; a correction makes a new version and replaces the one before.
 */
export const qualityAttestation = app.table(
  'quality_attestation',
  {
    id: id(),
    adviserFirmId: uuid('adviser_firm_id')
      .notNull()
      .references(() => organisation.id),
    year: integer('year').notNull(),
    version: integer('version').notNull(),
    status: attestationStatus('status').notNull(),
    /** The step the head reached (1 to 3), to « Continuer ». */
    step: integer('step').notNull().default(1),
    services: jsonb('services')
      .$type<AttestationServices>()
      .notNull()
      .default(sql`'{"statement":false,"range":false,"other":null}'::jsonb`),
    startedBy: uuid('started_by')
      .notNull()
      .references(() => appUser.id),
    content: jsonb('content').$type<AttestationContent>(),
    signedBy: uuid('signed_by').references(() => appUser.id),
    signedAt: at('signed_at'),
    /** Why a version after the first was made (PAR-60 state 4). */
    correctionReason: text('correction_reason'),
    /** 1vest's reading (BO-84): who, when, and its result. */
    reviewedBy: uuid('reviewed_by').references(() => appUser.id),
    reviewedAt: at('reviewed_at'),
    result: text('result'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('quality_attestation_version_key').on(t.adviserFirmId, t.year, t.version),
    uniqueIndex('quality_attestation_draft_key')
      .on(t.adviserFirmId, t.year)
      .where(sql`${t.status} = 'draft'`),
    uniqueIndex('quality_attestation_current_key')
      .on(t.adviserFirmId, t.year)
      .where(sql`${t.status} IN ('sent', 'read')`),
    check('quality_attestation_version', sql`${t.version} >= 1`),
    check('quality_attestation_step', sql`${t.step} BETWEEN 1 AND 3`),
    // Signed, it keeps who, when and what; a draft has none of them.
    check(
      'quality_attestation_signed',
      sql`(${t.status} = 'draft') = (${t.signedAt} IS NULL)
        AND (${t.signedAt} IS NULL) = (${t.signedBy} IS NULL)
        AND (${t.signedAt} IS NULL) = (${t.content} IS NULL)`,
    ),
    check('quality_attestation_read', sql`${t.status} <> 'read' OR ${t.reviewedAt} IS NOT NULL`),
    check(
      'quality_attestation_correction',
      sql`${t.version} = 1 OR ${t.correctionReason} IS NOT NULL`,
    ),
  ],
)

/**
 * « Contrôler par sondage » (BO-51, D3 v200): 1vest asks a firm, for some households of its
 * annual attestation, for the report of their review or the trace of the review offered. One row
 * per check; its requests are `request` rows (one per household) that name it. Closing records
 * who and when, and has no effect on payment.
 */
export const spotCheck = app.table(
  'spot_check',
  {
    id: id(),
    adviserFirmId: uuid('adviser_firm_id')
      .notNull()
      .references(() => organisation.id),
    /** The version in force when it was sent; its requests stay on it if the firm corrects. */
    attestationId: uuid('attestation_id')
      .notNull()
      .references(() => qualityAttestation.id),
    year: integer('year').notNull(),
    /** « Réponse attendue avant le », Paris: from this day an unanswered request is late. */
    dueOn: date('due_on').notNull(),
    requestedBy: uuid('requested_by')
      .notNull()
      .references(() => appUser.id),
    closedBy: uuid('closed_by').references(() => appUser.id),
    closedAt: at('closed_at'),
    /**
     * A relaunch in a closed check reopens it (D3 v202 `-suivi-etats-suite` 4); its closing is
     * kept. Closed while `closed_at` is later than this.
     */
    reopenedAt: at('reopened_at'),
    createdAt: createdAt(),
  },
  (t) => [
    index('spot_check_firm_idx').on(t.adviserFirmId, t.year),
    check('spot_check_closed', sql`(${t.closedBy} IS NULL) = (${t.closedAt} IS NULL)`),
  ],
)
