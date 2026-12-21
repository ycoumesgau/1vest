import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { app, at, createdAt, id } from './_schema'
import { investorFile } from './files'
import { appUser, organisation, person } from './parties'
import { request } from './work'

/**
 * The registers an entity's file is compared with (foundations 8.2; BO-42 « 3. Registres »): the
 * company register, which answers the demo's companies from the demo's own data
 * (`registry/companies.ts`), and the register of beneficial owners, restricted since 31 July
 * 2024 and simulated here (ADR `2026-12-06-company-register.md`).
 */

/** An element BO-42 compares, or `company` for the one point of a company the register lacks. */
export const registerElement = app.enum('register_element', [
  'company',
  'legal_name',
  'legal_form',
  'seat',
  'officers',
  'share_capital',
  'beneficial_owners',
])

/**
 * BO-42 « Clore le point »: « Déclaration corrigée par l'entité », « Écart expliqué », or
 * « Divergence signalée au greffe » (code monétaire et financier, art. L. 561-47-1), simulated:
 * nothing is sent, the report is written in the file's history.
 */
export const registerGapOutcome = app.enum('register_gap_outcome', [
  'corrected',
  'explained',
  'reported_to_registry',
])

/** The simulated register of beneficial owners: who it names for a company of the demo. */
export const registerBeneficialOwner = app.table(
  'register_beneficial_owner',
  {
    id: id(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisation.id),
    personId: uuid('person_id')
      .notNull()
      .references(() => person.id),
    percentageBp: integer('percentage_bp'),
    registeredOn: date('registered_on'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('register_beneficial_owner_key').on(t.organisationId, t.personId)],
)

/**
 * One consultation of the registers, at a file's sending: what each register answered and what
 * the file declared then, kept as they were (« Le point clos garde l'écart dans le tableau »).
 */
export const registerCheck = app.table(
  'register_check',
  {
    id: id(),
    investorFileId: uuid('investor_file_id')
      .notNull()
      .references(() => investorFile.id),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisation.id),
    /** The SIREN looked up; null when the entity declares none, which no register finds. */
    registrationNumber: text('registration_number'),
    consultedAt: at('consulted_at').notNull(),
    /** Whether the company register knows the company; the register of owners follows it. */
    found: boolean('found').notNull(),
    /** BO-42's six rows, each with its declared and registered values and its result. */
    rows: jsonb('rows').$type<Record<string, unknown>[]>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('register_check_file_idx').on(t.investorFileId, t.consultedAt)],
)

/** A gap found by a consultation: one point to close, with an outcome and a reason. */
export const registerGap = app.table(
  'register_gap',
  {
    id: id(),
    checkId: uuid('check_id')
      .notNull()
      .references(() => registerCheck.id),
    investorFileId: uuid('investor_file_id')
      .notNull()
      .references(() => investorFile.id),
    element: registerElement('element').notNull(),
    outcome: registerGapOutcome('outcome'),
    reason: text('reason'),
    closedBy: uuid('closed_by').references(() => appUser.id),
    closedAt: at('closed_at'),
    /** BO-42 « Demander un élément »: the request opened from the point, which it waits on. */
    requestId: uuid('request_id').references(() => request.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('register_gap_element_key').on(t.checkId, t.element),
    index('register_gap_file_idx').on(t.investorFileId),
    // A point is closed with all three, or open with none.
    check(
      'register_gap_closed',
      sql`(${t.closedAt} IS NULL) = (${t.outcome} IS NULL) AND (${t.closedAt} IS NULL) = (${t.reason} IS NULL) AND (${t.closedAt} IS NULL) = (${t.closedBy} IS NULL)`,
    ),
    // « Divergence signalée au greffe » holds for the owners of a registered company only.
    check(
      'register_gap_reported',
      sql`${t.outcome} IS DISTINCT FROM 'reported_to_registry' OR ${t.element} = 'beneficial_owners'`,
    ),
  ],
)
