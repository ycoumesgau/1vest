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
  jsonb,
  numeric,
  text,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { app, at, createdAt, id, updatedAt } from './_schema'
import { document } from './documents'
import { shareClass } from './funds'
import { appUser, holder, organisation } from './parties'
import { subscription } from './subscriptions'

/**
 * The remuneration of adviser firms (foundations 4.5 and 6.7; schema, contract and statuses
 * confirmed by the owner on 28 November 2026, issue #77). The firm is paid, never an adviser.
 * Amounts are in minor units (cents); rates in basis points.
 */

/** What a class's retrocession is a share of, as its fund rules say. */
export const retroBase = app.enum('retro_base', [
  /** The units held × the last published NAV of the period (VCE 3). */
  'nav_share',
  /** The amounts subscribed, net of redemptions (QFC). */
  'subscriptions_net',
  /** The amounts subscribed, then the lower of them and the units' value (VFO 3). */
  'min_subscriptions_nav',
  /** The NAV, pro rata of the firm's subscriptions (VDI). */
  'nav_pro_rata_subscriptions',
])

/** What the published maximum rate is a share of: the management fee, or the NAV itself. */
export const retroRateUnit = app.enum('retro_rate_unit', ['pct_of_fee', 'pct_of_nav'])

/**
 * A share class's retrocession rule, as its fund rules publish it (« Taux du règlement », D2
 * PAR-52): read only, filled from the rules with their article.
 */
export const shareClassRetroRule = app.table(
  'share_class_retro_rule',
  {
    shareClassId: uuid('share_class_id')
      .primaryKey()
      .references(() => shareClass.id),
    base: retroBase('base').notNull(),
    /** The yearly management fee the retrocession is a share of (1,80 % on VCE 3 part A). */
    feeBp: integer('fee_bp').notNull(),
    unit: retroRateUnit('unit').notNull(),
    /** The rate the rules allow (50 % of the fee on VCE 3 part A). */
    maxBp: integer('max_bp').notNull(),
    /** « au plus » (a maximum) or « égale à » (VFO 3). */
    isMaximum: boolean('is_maximum').notNull(),
    /** The reduced rate of a pure registered holding, which the demo only runs. */
    pureRegisteredBp: integer('pure_registered_bp'),
    /** The last day the clause pays; null when the rules set none. */
    validUntil: date('valid_until'),
    /**
     * `min_subscriptions_nav`: the last day of the distribution lock-up, during which the base is
     * the subscriptions alone (VFO 3, art. 22). Null while no end is published: still locked.
     */
    lockUpUntil: date('lock_up_until'),
    /** The rules and their articles. */
    source: text('source').notNull(),
  },
  (t) => [
    check('share_class_retro_rule_fee', sql`${t.feeBp} BETWEEN 1 AND 10000`),
    check(
      'share_class_retro_rule_rates',
      sql`${t.maxBp} BETWEEN 0 AND 10000 AND (${t.pureRegisteredBp} IS NULL OR ${t.pureRegisteredBp} BETWEEN 0 AND ${t.maxBp})`,
    ),
  ],
)

export const distributionTermsStatus = app.enum('distribution_terms_status', [
  'draft',
  'in_force',
  'suspended',
  'ended',
])
export const remunerationModel = app.enum('remuneration_model', ['retrocession', 'no_retrocession'])
/** 1vest draws up the invoice in the firm's name, or the firm sends its own (hypothesis 4). */
export const invoicingMode = app.enum('invoicing_mode', ['self_billing', 'firm_invoice'])

/**
 * A firm's distribution agreement as a whole (`distribution_agreement` of foundations 4.5): its
 * version, status and terms. Its rate on each class is a row of `distribution_agreement`, the
 * table « Être mis en relation » created first (#253), which plays `agreement_rate`.
 */
export const distributionTerms = app.table(
  'distribution_terms',
  {
    id: id(),
    adviserFirmId: uuid('adviser_firm_id')
      .notNull()
      .references(() => organisation.id),
    version: integer('version').notNull(),
    signedOn: date('signed_on').notNull(),
    startsOn: date('starts_on').notNull(),
    endsOn: date('ends_on'),
    status: distributionTermsStatus('status').notNull(),
    model: remunerationModel('model').notNull(),
    /** Statements by quarter (hypothesis 2). */
    frequency: text('frequency').notNull().default('quarterly'),
    /** No statement below this amount before tax, carried to the next period. */
    minimumAmount: bigint('minimum_amount', { mode: 'number' }),
    invoicingMode: invoicingMode('invoicing_mode').notNull(),
    /**
     * The agreement as signed, dropped by the middle office (BO-51 « Enregistrer une nouvelle
     * version »): the firm's own file. Null for the seed's versions, whose PDF is rendered.
     */
    signedDocumentId: uuid('signed_document_id'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('distribution_terms_version_key').on(t.adviserFirmId, t.version),
    // The signed agreement is one of the firm's own files, never another firm's.
    foreignKey({
      name: 'distribution_terms_signed_document_fk',
      columns: [t.signedDocumentId, t.adviserFirmId],
      foreignColumns: [document.id, document.adviserFirmId],
    }),
    // One open-ended version in force per firm: a version signed to follow another is in force
    // from its first day, the one it follows ending the day before; the dates say which runs.
    uniqueIndex('distribution_terms_in_force_key')
      .on(t.adviserFirmId)
      .where(sql`${t.status} = 'in_force' AND ${t.endsOn} IS NULL`),
    check('distribution_terms_dates', sql`${t.endsOn} IS NULL OR ${t.endsOn} >= ${t.startsOn}`),
    check('distribution_terms_frequency', sql`${t.frequency} IN ('quarterly')`),
    check('distribution_terms_version', sql`${t.version} > 0`),
  ],
)

export const attributionReason = app.enum('attribution_reason', [
  'subscription',
  'adviser_change',
  'transfer',
  'conversion',
  'manual',
])

/**
 * Which firm is entitled to which of a holder's units of a class, from which day to which (both
 * included). Written by an advised subscription when its units are issued; append-only, the
 * back office closing a row (`ends_on`) and writing the next (BO-85). A direct client's own
 * subscriptions have none, even when shown to a firm (foundations 4.5, point 1).
 */
export const distributionAttribution = app.table(
  'distribution_attribution',
  {
    id: id(),
    holderId: uuid('holder_id')
      .notNull()
      .references(() => holder.id),
    shareClassId: uuid('share_class_id')
      .notNull()
      .references(() => shareClass.id),
    adviserFirmId: uuid('adviser_firm_id')
      .notNull()
      .references(() => organisation.id),
    /**
     * The units this row carries and what they cost (open point 24 b): those of the subscription
     * it comes from, or of the operation that brought them. A holder's direct units in the same
     * class are in no row, so never in a firm's base.
     */
    subscriptionId: uuid('subscription_id').references((): AnyPgColumn => subscription.id),
    unitsScaled: bigint('units_scaled', { mode: 'number' }).notNull(),
    amount: bigint('amount', { mode: 'number' }).notNull(),
    startsOn: date('starts_on').notNull(),
    endsOn: date('ends_on'),
    reason: attributionReason('reason').notNull(),
    evidenceDocumentId: uuid('evidence_document_id').references((): AnyPgColumn => document.id),
    /** Null for the seed's rows and the subscription's own. */
    authorUserId: uuid('author_user_id').references(() => appUser.id),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      'distribution_attribution_dates',
      sql`${t.endsOn} IS NULL OR ${t.endsOn} >= ${t.startsOn}`,
    ),
    check('distribution_attribution_units', sql`${t.unitsScaled} > 0 AND ${t.amount} >= 0`),
    // A subscription's units are attributed once.
    uniqueIndex('distribution_attribution_subscription_key')
      .on(t.subscriptionId)
      .where(sql`${t.subscriptionId} IS NOT NULL`),
    index('distribution_attribution_holder_idx').on(t.holderId, t.shareClassId),
    index('distribution_attribution_firm_idx').on(t.adviserFirmId),
  ],
)

export const retroRunStatus = app.enum('retro_run_status', ['preview', 'issued'])

/** A quarterly run (BO-84), built like a centralisation: a preview, then the statements. */
export const retroRun = app.table(
  'retro_run',
  {
    id: id(),
    periodStart: date('period_start').notNull(),
    periodEnd: date('period_end').notNull(),
    status: retroRunStatus('status').notNull(),
    /** The funds the run computes (foundations 4.5). */
    fundIds: uuid('fund_ids').array().notNull().default(sql`'{}'::uuid[]`),
    authorUserId: uuid('author_user_id').references(() => appUser.id),
    issuedAt: at('issued_at'),
    /** Minor units, before tax: the run's total and its count of lines. */
    totals: jsonb('totals').$type<{ amount: number; lines: number }>().notNull(),
    anomalies: jsonb('anomalies').$type<{ code: string; holderId?: string }[]>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check('retro_run_period', sql`${t.periodEnd} >= ${t.periodStart}`),
    check('retro_run_issued', sql`(${t.status} = 'issued') = (${t.issuedAt} IS NOT NULL)`),
    uniqueIndex('retro_run_issued_key')
      .on(t.periodStart, t.periodEnd)
      .where(sql`${t.status} = 'issued'`),
  ],
)

export const retroStatementStatus = app.enum('retro_statement_status', [
  'issued',
  'invoice_received',
  'approved',
  'paid',
])

/**
 * Why a statement's payment waits (6.7, `on_hold`). The statement keeps the step it reached:
 * a firm validates its invoice while its payment waits for the yearly attestation (D2 PAR-53).
 */
export const retroHoldReason = app.enum('retro_hold_reason', [
  'attestation_missing',
  'bank_details_unverified',
  'agreement_not_in_force',
  'firm_not_registered',
])

/** Who issued the invoice of a statement: 1vest in the firm's name, or the firm. */
export const invoiceIssuer = app.enum('invoice_issuer', ['onevest', 'firm'])

/**
 * One per firm and period (6.7): `issued` → `invoice_received` → `approved` → `paid`, with
 * `hold_reason` while its payment waits. The e-mail that says it is available holds no amount.
 */
export const retroStatement = app.table(
  'retro_statement',
  {
    id: id(),
    runId: uuid('run_id')
      .notNull()
      .references(() => retroRun.id),
    adviserFirmId: uuid('adviser_firm_id')
      .notNull()
      .references(() => organisation.id),
    periodStart: date('period_start').notNull(),
    periodEnd: date('period_end').notNull(),
    /** « n° HEL-2026-T3 (fictif) ». */
    number: text('number').notNull(),
    issuedOn: date('issued_on').notNull(),
    status: retroStatementStatus('status').notNull(),
    /**
     * Every reason its payment waits, in D2's order (v147, PAR-52 d): one line under the badge
     * and one banner each. Empty once nothing holds it.
     */
    holdReasons: retroHoldReason('hold_reasons')
      .array()
      .notNull()
      .default(sql`'{}'::app.retro_hold_reason[]`),
    amountBeforeTax: bigint('amount_before_tax', { mode: 'number' }).notNull(),
    /** The VAT rate of the firm's regime when issued: 2000 (20 %) or 0 (« Franchise en base »). */
    vatBp: integer('vat_bp').notNull(),
    vat: bigint('vat', { mode: 'number' }).notNull(),
    amountWithTax: bigint('amount_with_tax', { mode: 'number' }).notNull(),
    /** The invoice: 1vest's in the firm's name until the firm sends its own. */
    invoiceNumber: text('invoice_number').notNull(),
    invoiceIssuer: invoiceIssuer('invoice_issuer').notNull().default('onevest'),
    invoiceDocumentId: uuid('invoice_document_id').references((): AnyPgColumn => document.id),
    invoiceReceivedAt: at('invoice_received_at'),
    invoiceReceivedBy: uuid('invoice_received_by').references(() => appUser.id),
    approvedAt: at('approved_at'),
    approvedBy: uuid('approved_by').references(() => appUser.id),
    /** Above the threshold, a second person approves (BO-84). */
    secondApprovedBy: uuid('second_approved_by').references(() => appUser.id),
    paidOn: date('paid_on'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('retro_statement_run_firm_key').on(t.runId, t.adviserFirmId),
    // The key a line's statement is checked against: its firm and run are the statement's.
    unique('retro_statement_line_key').on(t.id, t.adviserFirmId, t.runId),
    uniqueIndex('retro_statement_number_key').on(t.number),
    // One invoice, one statement (« Déposer ma facture »).
    uniqueIndex('retro_statement_invoice_document_key').on(t.invoiceDocumentId),
    index('retro_statement_firm_idx').on(t.adviserFirmId, t.periodStart),
    check('retro_statement_period', sql`${t.periodEnd} >= ${t.periodStart}`),
    check(
      'retro_statement_amounts',
      sql`${t.amountBeforeTax} >= 0 AND ${t.vat} >= 0 AND ${t.amountWithTax} = ${t.amountBeforeTax} + ${t.vat}`,
    ),
    check('retro_statement_vat', sql`${t.vatBp} IN (0, 2000)`),
    // Each step carries who and when; a step reached keeps those of the steps before.
    check(
      'retro_statement_steps',
      sql`(${t.status} = 'issued') = (${t.invoiceReceivedAt} IS NULL)
        AND (${t.status} IN ('approved', 'paid')) = (${t.approvedAt} IS NOT NULL)
        AND (${t.status} = 'paid') = (${t.paidOn} IS NOT NULL)`,
    ),
    // A statement approved or paid waits for nothing more.
    check(
      'retro_statement_hold',
      sql`cardinality(${t.holdReasons}) = 0 OR ${t.status} IN ('issued', 'invoice_received')`,
    ),
    check(
      'retro_statement_firm_invoice',
      sql`${t.invoiceIssuer} = 'onevest' OR ${t.invoiceDocumentId} IS NOT NULL`,
    ),
  ],
)

/** One line of a run: a holder's units of a class, for the days its firm was entitled to them. */
export const retroLine = app.table(
  'retro_line',
  {
    id: id(),
    runId: uuid('run_id')
      .notNull()
      .references(() => retroRun.id),
    statementId: uuid('statement_id').references(() => retroStatement.id),
    adviserFirmId: uuid('adviser_firm_id')
      .notNull()
      .references(() => organisation.id),
    holderId: uuid('holder_id')
      .notNull()
      .references(() => holder.id),
    shareClassId: uuid('share_class_id')
      .notNull()
      .references(() => shareClass.id),
    base: retroBase('base').notNull(),
    /** « Assiette », minor units. */
    baseAmount: bigint('base_amount', { mode: 'number' }).notNull(),
    unitsScaled: bigint('units_scaled', { mode: 'number' }).notNull(),
    /** The NAV the base was valued at, when it is a value. */
    navValue: numeric('nav_value', { precision: 18, scale: 6 }),
    navDate: date('nav_date'),
    days: integer('days').notNull(),
    /** The management fee the rate is a share of, and the firm's yearly rate of the base. */
    feeBp: integer('fee_bp').notNull(),
    rateBp: integer('rate_bp').notNull(),
    /** base × rate × days ÷ 365, rounded to the cent. */
    amount: bigint('amount', { mode: 'number' }).notNull(),
    holdReason: retroHoldReason('hold_reason'),
    createdAt: createdAt(),
  },
  (t) => [
    index('retro_line_run_idx').on(t.runId, t.adviserFirmId),
    foreignKey({
      name: 'retro_line_statement_firm_fk',
      columns: [t.statementId, t.adviserFirmId, t.runId],
      foreignColumns: [retroStatement.id, retroStatement.adviserFirmId, retroStatement.runId],
    }),
    index('retro_line_holder_idx').on(t.holderId),
    check('retro_line_days', sql`${t.days} > 0 AND ${t.days} <= 366`),
    check('retro_line_nav', sql`(${t.navValue} IS NULL) = (${t.navDate} IS NULL)`),
  ],
)
