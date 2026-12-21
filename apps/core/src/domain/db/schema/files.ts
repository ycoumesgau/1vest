import { sql } from 'drizzle-orm'
import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { app, at, createdAt, id, updatedAt } from './_schema'
import { document } from './documents'
import {
  entrySource,
  escalationState,
  fileBlockKind,
  fileBlockStatus,
  investorFileStatus,
  requirementStatus,
  reviewRuleset,
  screeningDecision,
  suitabilityResult,
  suitabilityType,
  vigilanceLevel,
} from './enums'
import {
  type Address,
  appUser,
  holder,
  organisation,
  type PersonIdDocument,
  type PersonPublicFunction,
  type PersonSources,
  person,
} from './parties'
import { subscription } from './subscriptions'

/** The reusable, versioned KYC or KYB file of one holder. One current version per holder. */
export const investorFile = app.table(
  'investor_file',
  {
    id: id(),
    holderId: uuid('holder_id')
      .notNull()
      .references(() => holder.id),
    version: integer('version').notNull(),
    isCurrent: text('is_current'),
    status: investorFileStatus('status').notNull().default('draft'),
    vigilanceLevel: vigilanceLevel('vigilance_level'),
    riskScore: integer('risk_score'),
    riskReasons: jsonb('risk_reasons').$type<{ code: string; points: number }[]>(),
    approvedAt: at('approved_at'),
    approvedBy: uuid('approved_by').references(() => appUser.id),
    secondLookBy: uuid('second_look_by').references(() => appUser.id),
    secondLookAt: at('second_look_at'),
    nextReviewAt: date('next_review_at'),
    reviewRuleset: reviewRuleset('review_ruleset').notNull().default('FR'),
    escalationState: escalationState('escalation_state').notNull().default('none'),
    rejectionReasonInternal: text('rejection_reason_internal'),
    rejectionReasonShared: text('rejection_reason_shared'),
    /** PAR-24, rule 4: « Envoyer au client », when and by which adviser. */
    sentToHolderAt: at('sent_to_holder_at'),
    sentBy: uuid('sent_by').references(() => appUser.id),
    /** PAR-24 « Note pour 1vest »: the adviser's note, read by compliance only. */
    noteToCompliance: text('note_to_compliance'),
    /**
     * PAR-24, rule 1: « J'ai rencontré le client et vu l'original de sa pièce d'identité », the
     * day of the meeting as the adviser states it, and who stated it and when (`core`).
     */
    metInPersonOn: date('met_in_person_on'),
    metStatedBy: uuid('met_stated_by').references(() => appUser.id),
    metStatedAt: at('met_stated_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('investor_file_holder_version_key').on(t.holderId, t.version),
    // Exactly one current version per holder: `is_current` is 'yes' or NULL.
    uniqueIndex('investor_file_current_key').on(t.holderId, t.isCurrent),
    check('investor_file_is_current', sql`${t.isCurrent} IS NULL OR ${t.isCurrent} = 'yes'`),
    check(
      'investor_file_second_look_other_user',
      sql`${t.secondLookBy} IS NULL OR ${t.secondLookBy} <> ${t.approvedBy}`,
    ),
    check(
      'investor_file_met_stated',
      sql`(${t.metInPersonOn} IS NULL) = (${t.metStatedBy} IS NULL) AND (${t.metStatedBy} IS NULL) = (${t.metStatedAt} IS NULL)`,
    ),
    check('investor_file_sent', sql`(${t.sentToHolderAt} IS NULL) = (${t.sentBy} IS NULL)`),
  ],
)

/** One block of an investor file, versioned: a change writes a new row. */
export const fileBlock = app.table(
  'file_block',
  {
    id: id(),
    investorFileId: uuid('investor_file_id')
      .notNull()
      .references(() => investorFile.id),
    kind: fileBlockKind('kind').notNull(),
    version: integer('version').notNull(),
    /** The fields of the block; their shape is validated per kind in code. */
    data: jsonb('data').$type<Record<string, unknown>>().notNull(),
    validUntil: date('valid_until'),
    status: fileBlockStatus('status').notNull().default('pending_validation'),
    source: entrySource('source').notNull(),
    enteredBy: uuid('entered_by').references(() => appUser.id),
    confirmedByHolderAt: at('confirmed_by_holder_at'),
    validatedBy: uuid('validated_by').references(() => appUser.id),
    validatedAt: at('validated_at'),
    supersededAt: at('superseded_at'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('file_block_kind_version_key').on(t.investorFileId, t.kind, t.version),
    index('file_block_current_idx').on(t.investorFileId, t.kind, t.supersededAt),
  ],
)

/**
 * INV-71 (D1 (suite) v61 4 a-f): one card of an entity's open update being changed. « Modifier »,
 * « Fournir » or « Reprendre » opens it (« Commencée le … »); « Enregistrer » closes it `saved`,
 * « Annuler la modification » `cancelled`, which puts its section back as `snapshot` kept it at
 * the opening (`institutional/entity-update-edit.ts`). At most one open per card of a file.
 */
export const entityUpdateEdit = app.table(
  'entity_update_edit',
  {
    id: id(),
    investorFileId: uuid('investor_file_id')
      .notNull()
      .references(() => investorFile.id),
    card: text('card').notNull(),
    startedBy: uuid('started_by')
      .notNull()
      .references(() => appUser.id),
    startedAt: at('started_at').notNull(),
    /** The card's section as it stood at the opening; its shape is the module's. */
    snapshot: jsonb('snapshot').$type<Record<string, unknown>>().notNull(),
    closedBy: uuid('closed_by').references(() => appUser.id),
    closedAt: at('closed_at'),
    outcome: text('outcome'),
  },
  (t) => [
    uniqueIndex('entity_update_edit_open_key')
      .on(t.investorFileId, t.card)
      .where(sql`${t.closedAt} IS NULL`),
    check(
      'entity_update_edit_card',
      sql`${t.card} IN ('identity', 'ownership', 'people', 'tax', 'funds_and_account')`,
    ),
    check(
      'entity_update_edit_closed',
      sql`(${t.closedAt} IS NULL) = (${t.outcome} IS NULL) AND (${t.closedAt} IS NULL) = (${t.closedBy} IS NULL)`,
    ),
    check(
      'entity_update_edit_outcome',
      sql`${t.outcome} IS NULL OR ${t.outcome} IN ('saved', 'cancelled')`,
    ),
  ],
)

/**
 * INV-64 « Personnes »: what an entity's file says of one of its people, kept on that file and
 * never on the shared `person` row, which another entity's file may also name (tenant isolation):
 * the identity read on the piece given for the person (`person.identity`, its birth date, place and
 * nationalities), the piece's INV-41 fields (`person.id_document`), the answer on a public function
 * (`person.public_function`), and where each part came from (« Lu sur un document »…).
 */
export const filePerson = app.table(
  'file_person',
  {
    id: id(),
    investorFileId: uuid('investor_file_id')
      .notNull()
      .references(() => investorFile.id),
    personId: uuid('person_id')
      .notNull()
      .references(() => person.id),
    /** Read on the person's piece, or typed by the team where nothing read it (« Compléter »). */
    identity: jsonb('identity').$type<{
      /** A name 1vest corrected on this file's card (« Corriger à la main », #1095). */
      lastName?: string
      firstNames?: string
      birthDate?: string | null
      birthPlace?: string | null
      birthCountry?: string | null
      nationalities?: string[]
      /**
       * « Corriger à la main » (#1095): by field, the value 1vest retained and what the card read
       * before it; a newer reading of the person's piece drops the fields it reads.
       */
      retained?: Partial<Record<string, { value: string; before: string | null }>>
    }>(),
    idDocument: jsonb('id_document').$type<PersonIdDocument>(),
    publicFunction: jsonb('public_function').$type<PersonPublicFunction>(),
    /** The residence the team typed for this file ((suite) v31 point 10). */
    address: jsonb('address').$type<Address>(),
    /** « Fonction dans l'entité » as the team typed it, where the register names none. */
    entityFunction: text('entity_function'),
    /** The role « Contact »: reachable by 1vest for this file. */
    contact: boolean('contact').notNull().default(false),
    sources: jsonb('sources').$type<PersonSources>().notNull().default({}),
    /**
     * « Ajouter une personne » ((suite) v31 point 9): the team added the person to this file, who
     * and when (« Fiche ajoutée par vous le … »). Null: the register, the graph or the seed named
     * them.
     */
    addedBy: uuid('added_by').references(() => appUser.id),
    addedAt: at('added_at'),
    /** « Retirer cette personne » (point 13): a person the team added, taken off this file. */
    removedAt: at('removed_at'),
    /**
     * The roles the team gave a person it added (`representative`, `signatory`, `owner`); the
     * powers also stand as the entity's own links for 1vest to check (`relationship`).
     */
    roles: text('roles').array().notNull().default(sql`'{}'::text[]`),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('file_person_key').on(t.investorFileId, t.personId)],
)

/** One item asked of an investor file or a subscription, with its own status. */
export const requirement = app.table(
  'requirement',
  {
    id: id(),
    investorFileId: uuid('investor_file_id').references(() => investorFile.id),
    subscriptionId: uuid('subscription_id').references(() => subscription.id),
    kind: text('kind').notNull(),
    /** The rule that generated it, for the explanation shown to staff. */
    ruleCode: text('rule_code'),
    addresseeUserId: uuid('addressee_user_id').references(() => appUser.id),
    addresseeRole: text('addressee_role'),
    status: requirementStatus('status').notNull().default('requested'),
    /** The message to whoever provided the piece, the reason they read (D3 v123). */
    rejectionReason: text('rejection_reason'),
    /** The reason among the panel's eight (`files/refusal.ts`); null before D3 v123. */
    rejectionCode: text('rejection_code'),
    /** The back office's own note on a refusal: never shown outside it. */
    rejectionComment: text('rejection_comment'),
    waivedReason: text('waived_reason'),
    /** INV-61 « Non applicable »: the team's reason, while compliance decides (#721 point 28.3). */
    waiverRequestReason: text('waiver_request_reason'),
    /**
     * The day the item is due, set by compliance when it asks (BO-24, #969); null, it is due
     * `work_queue.request_due_days` after its creation (#721 point 28.2).
     */
    dueOn: date('due_on'),
    expiresOn: date('expires_on'),
    documentId: uuid('document_id').references((): AnyPgColumn => document.id),
    decidedBy: uuid('decided_by').references(() => appUser.id),
    decidedAt: at('decided_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      'requirement_one_subject',
      sql`(${t.investorFileId} IS NULL) <> (${t.subscriptionId} IS NULL)`,
    ),
    check(
      'requirement_waived_has_reason',
      sql`${t.status} <> 'waived' OR ${t.waivedReason} IS NOT NULL`,
    ),
    // Compared as text: the value joins the enum in the migration that writes this check.
    check(
      'requirement_waiver_request_has_reason',
      sql`${t.status}::text <> 'waiver_requested' OR ${t.waiverRequestReason} IS NOT NULL`,
    ),
    check(
      'requirement_rejection_code',
      sql`${t.rejectionCode} IS NULL OR ${t.rejectionCode} IN ('illegible', 'incomplete', 'expired', 'too_old', 'wrong_person', 'declaration_mismatch', 'wrong_type', 'other')`,
    ),
    check(
      'requirement_rejected_has_reason',
      sql`${t.status} <> 'rejected' OR ${t.rejectionReason} IS NOT NULL OR ${t.rejectionCode} IS NOT NULL`,
    ),
    index('requirement_file_idx').on(t.investorFileId),
    index('requirement_subscription_idx').on(t.subscriptionId),
  ],
)

/** Appropriateness test (direct) or adviser attestation (advised). */
export const suitability = app.table('suitability', {
  id: id(),
  holderId: uuid('holder_id')
    .notNull()
    .references(() => holder.id),
  type: suitabilityType('type').notNull(),
  /** The fund's liquidity profile the result applies to. */
  liquidityProfile: text('liquidity_profile'),
  answers: jsonb('answers').$type<Record<string, unknown>>(),
  reportDocumentId: uuid('report_document_id').references((): AnyPgColumn => document.id),
  result: suitabilityResult('result').notNull(),
  /** A warning must be acknowledged by the investor before going on (foundations 8.3). */
  warningAcknowledgedAt: at('warning_acknowledged_at'),
  /**
   * #35: the holder adapted her sustainability preferences for this order alone, the fund not
   * meeting them (Delegated Regulation 2017/565, 54(2); ESMA suitability guidelines).
   */
  sustainabilityAdaptedAt: at('sustainability_adapted_at'),
  score: integer('score'),
  attempt: integer('attempt').notNull().default(1),
  doneBy: uuid('done_by').references(() => appUser.id),
  doneAt: at('done_at').notNull(),
  validUntil: date('valid_until'),
  subscriptionId: uuid('subscription_id').references(() => subscription.id),
  createdAt: createdAt(),
})

/**
 * #1110 (D1 (suite) v37 `DurabiliteSuite`): her sustainability preferences (questions 13 and
 * 13 bis), changed from « Mon dossier investisseur » while an ELTIF assessment holds. One row per
 * change, kept: the latest after the assessment is what her next ELTIF orders read. The
 * assessment's own answers stay as they were, with the statement issued on them.
 */
export const sustainabilityPreference = app.table('sustainability_preference', {
  id: id(),
  holderId: uuid('holder_id')
    .notNull()
    .references(() => holder.id),
  answers: jsonb('answers').$type<Record<string, unknown>>().notNull(),
  recordedBy: uuid('recorded_by')
    .notNull()
    .references(() => appUser.id),
  recordedAt: at('recorded_at').notNull(),
  createdAt: createdAt(),
})

/**
 * The answers of an appropriateness test being taken (D1 Test « Enregistré à », investor PRD
 * 1.3 [D]): one per direct order, saved at each choice, until « Voir le résultat » stores the
 * attempt (`suitability`) and deletes it. The holder's own: read by no one else, her firm
 * included, which reads the order's `answers`.
 */
export const appropriatenessDraft = app.table('appropriateness_draft', {
  subscriptionId: uuid('subscription_id')
    .primaryKey()
    .references(() => subscription.id, { onDelete: 'cascade' }),
  answers: jsonb('answers').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  savedBy: uuid('saved_by')
    .notNull()
    .references(() => appUser.id),
  savedAt: at('saved_at').notNull(),
})

/**
 * The adviser's draft of « Aider le client » (D2 v184 `PAR-26-aide` 18 f, « Enregistrer »): what
 * they dropped and typed for a file's update, kept apart from the file, which the holder reads,
 * until they send it. One per file and kind; the last save stands.
 */
export const aidDraft = app.table(
  'aid_draft',
  {
    investorFileId: uuid('investor_file_id')
      .notNull()
      .references(() => investorFile.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    data: jsonb('data').$type<Record<string, unknown>>().notNull(),
    savedBy: uuid('saved_by')
      .notNull()
      .references(() => appUser.id),
    savedAt: at('saved_at').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.investorFileId, t.kind] }),
    check('aid_draft_kind', sql`${t.kind} IN ('identity', 'residence')`),
  ],
)

/**
 * A pass of the scheduled screening (BO-44 « Criblage programmé »): the approved files not
 * screened for `since_days`, how many it screened, and why it stopped early, if it did.
 */
export const screeningPass = app.table(
  'screening_pass',
  {
    id: id(),
    provider: text('provider').notNull(),
    startedAt: at('started_at').notNull(),
    /** Null while it runs (or if it was stopped before closing). */
    finishedAt: at('finished_at'),
    sinceDays: integer('since_days').notNull(),
    /** The files due when it started. */
    due: integer('due').notNull(),
    screened: integer('screened').notNull(),
    hits: integer('hits').notNull(),
    /** `timeout` or `unavailable`: the provider stopped it; the files left wait for the next. */
    interrupted: text('interrupted'),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      'screening_pass_interrupted',
      sql`${t.interrupted} IS NULL OR ${t.interrupted} IN ('timeout', 'unavailable', 'quota')`,
    ),
  ],
)

/**
 * An exchange with the screening provider that failed (BO-44, « En échec »): nothing was
 * screened and nothing changed on the file; the provider's state reads the latest one.
 */
export const screeningFailure = app.table(
  'screening_failure',
  {
    id: id(),
    provider: text('provider').notNull(),
    at: at('at').notNull(),
    trigger: text('trigger').notNull(),
    holderId: uuid('holder_id').references(() => holder.id),
    reason: text('reason').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check('screening_failure_reason', sql`${t.reason} IN ('timeout', 'unavailable', 'quota')`),
  ],
)

/**
 * One query sent to a live screening provider, each a paid credit: what its ceilings count, per
 * day and in all (`live-screening.ts`). Kept by the demo's reset and checkpoints, which leave
 * this table out by name, so that a reset never gives the credits spent back.
 */
export const screeningCall = app.table('screening_call', {
  id: id(),
  provider: text('provider').notNull(),
  at: at('at').notNull(),
  /** Who caused it (a submission, a signature, « Relancer »); none for the night's pass. */
  userId: uuid('user_id'),
  createdAt: createdAt(),
})

/**
 * A call to the public company register (BO-93 « Intégrations », line « Registre des sociétés »):
 * when and whether it answered. A lookup of the demo's fictitious companies asks
 * nothing and writes nothing. Read by BO-93 only: the state, the last success and the last calls.
 */
export const registerCall = app.table('register_call', {
  id: id(),
  at: at('at').notNull(),
  /** `lookup` by number, `search` by name. */
  kind: text('kind').notNull(),
  ok: boolean('ok').notNull(),
  createdAt: createdAt(),
})

export const screeningRun = app.table(
  'screening_run',
  {
    id: id(),
    personId: uuid('person_id').references(() => person.id),
    organisationId: uuid('organisation_id').references(() => organisation.id),
    investorFileId: uuid('investor_file_id').references(() => investorFile.id),
    provider: text('provider').notNull(),
    trigger: text('trigger').notNull(),
    ranAt: at('ran_at').notNull(),
    hitCount: integer('hit_count').notNull(),
    /** BO-44 « Relancé, par … »: the compliance user who asked it. */
    requestedBy: uuid('requested_by').references(() => appUser.id),
    /** BO-44 « Nouvelle souscription, SOUS-… »: the subscription that triggered it. */
    subscriptionId: uuid('subscription_id').references(() => subscription.id, {
      onDelete: 'set null',
    }),
    /** The scheduled pass it was part of, and the days it waited for (« depuis 30 jours »). */
    passId: uuid('pass_id').references(() => screeningPass.id),
    sinceDays: integer('since_days'),
    /**
     * BO-44 states 4 and 15 « contre les listes du … »: when the live provider's lists were last
     * built, as its catalogue said at the run (#808); none for the simulated provider, or unread.
     */
    listsAsOf: at('lists_as_of'),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      'screening_run_one_subject',
      sql`(${t.personId} IS NULL) <> (${t.organisationId} IS NULL)`,
    ),
  ],
)

export const screeningHit = app.table('screening_hit', {
  id: id(),
  runId: uuid('run_id')
    .notNull()
    .references(() => screeningRun.id),
  providerEntityId: text('provider_entity_id').notNull(),
  name: text('name').notNull(),
  /** Score in basis points (0 to 10000). */
  scoreBp: integer('score_bp').notNull(),
  topics: text('topics').array().notNull().default(sql`'{}'::text[]`),
  details: jsonb('details').$type<Record<string, unknown>>(),
  decision: screeningDecision('decision').notNull().default('pending'),
  reason: text('reason'),
  decidedBy: uuid('decided_by').references(() => appUser.id),
  decidedAt: at('decided_at'),
  createdAt: createdAt(),
})
