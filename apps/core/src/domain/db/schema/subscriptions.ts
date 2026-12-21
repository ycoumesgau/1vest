import { sql } from 'drizzle-orm'
import {
  type AnyPgColumn,
  bigint,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { app, at, createdAt, id, updatedAt, visitorMark } from './_schema'
import { device } from './auth'
import {
  channel,
  holdingForm,
  ownerRole,
  paymentDirection,
  paymentMethod,
  paymentStatus,
  signatureMethod,
  subscriptionStatus,
} from './enums'
import { eventEntitlement } from './events'
import { investorFile } from './files'
import { fund, nav, operation, shareClass } from './funds'
import { appUser, holder, organisation, person } from './parties'
import { retroStatement } from './remuneration'

/** One order from one holder into one share class (foundations 6.1, 6.2). */
export const subscription = app.table(
  'subscription',
  {
    id: id(),
    /** The visitor whose request made it (PRD 50, 6.2): the display filter's key. */
    visitorId: visitorMark(),
    reference: text('reference').notNull(),
    holderId: uuid('holder_id').references(() => holder.id),
    /** Institutional: the client group invited before the vehicle is chosen. */
    clientGroupId: uuid('client_group_id').references(() => organisation.id),
    fundId: uuid('fund_id')
      .notNull()
      .references(() => fund.id),
    shareClassId: uuid('share_class_id').references(() => shareClass.id),
    channel: channel('channel').notNull(),
    /** Minor units. */
    amount: bigint('amount', { mode: 'number' }),
    currency: text('currency').notNull().default('EUR'),
    /** Basis points applied to this order. */
    entryFeeBp: integer('entry_fee_bp'),
    holdingForm: holdingForm('holding_form').notNull().default('pure_registered'),
    custodian: jsonb('custodian').$type<{ name: string; account: string }>(),
    kidOpenedVersion: text('kid_opened_version'),
    kidOpenedAt: at('kid_opened_at'),
    status: subscriptionStatus('status').notNull(),
    /**
     * The one party the status waits on. Where foundations section 7 names two (`under_review`:
     * middle office and compliance; `signed`: middle office and sales), it holds the first, and
     * the second is reached by a task.
     */
    ownerRole: ownerRole('owner_role').notNull(),
    /** When the owner is one named person (a request addressee, a signatory). */
    ownerUserId: uuid('owner_user_id').references(() => appUser.id),
    initiatorUserId: uuid('initiator_user_id')
      .notNull()
      .references(() => appUser.id),
    adviserFirmId: uuid('adviser_firm_id').references(() => organisation.id),
    adviserUserId: uuid('adviser_user_id').references(() => appUser.id),
    /**
     * Who the entry fee is paid to (foundations 4.5): the firm of an advised order, never an
     * adviser; none on a direct order. Derived, so that no write path can set another.
     */
    entryFeePayeeId: uuid('entry_fee_payee_id').generatedAlwaysAs(
      sql`CASE WHEN channel = 'advised' THEN adviser_firm_id END`,
    ),
    declarationsAccepted: jsonb('declarations_accepted')
      .$type<{ key: string; acceptedAt: string; userId: string; version?: string }[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    /** Answers of the journey not modelled as columns (origin of funds, mandate, …). */
    answers: jsonb('answers').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
    investorFileVersionId: uuid('investor_file_version_id').references(
      (): AnyPgColumn => investorFile.id,
    ),
    middleOfficeCheckedAt: at('middle_office_checked_at'),
    middleOfficeCheckedBy: uuid('middle_office_checked_by').references(() => appUser.id),
    signedAt: at('signed_at'),
    withdrawalEndsAt: at('withdrawal_ends_at'),
    rejectionReasonInternal: text('rejection_reason_internal'),
    rejectionReasonShared: text('rejection_reason_shared'),
    salesforceId: text('salesforce_id'),
    statusChangedAt: at('status_changed_at').notNull().defaultNow(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('subscription_reference_key').on(t.reference),
    // One holder and one share class. An institutional order is opened on the client group
    // and gets both once the vehicle is chosen (foundations 6.2 and the glossary's "Vehicle";
    // this departs from the glossary's "Subscription", which names the holder from the start).
    check(
      'subscription_holder_and_class',
      sql`CASE WHEN ${t.channel} <> 'institutional' THEN ${t.holderId} IS NOT NULL AND ${t.shareClassId} IS NOT NULL
        WHEN ${t.status} IN ('initiated', 'invited', 'cancelled', 'rejected') THEN ${t.clientGroupId} IS NOT NULL OR ${t.holderId} IS NOT NULL
        ELSE ${t.holderId} IS NOT NULL AND ${t.shareClassId} IS NOT NULL END`,
    ),
    foreignKey({
      name: 'subscription_share_class_in_fund_fk',
      columns: [t.shareClassId, t.fundId],
      foreignColumns: [shareClass.id, shareClass.fundId],
    }),
    check('subscription_amount_positive', sql`${t.amount} IS NULL OR ${t.amount} > 0`),
    index('subscription_holder_idx').on(t.holderId),
    index('subscription_status_idx').on(t.status, t.ownerRole),
    index('subscription_firm_idx').on(t.adviserFirmId),
  ],
)

/** A signature record. Append-only (trigger). */
export const signature = app.table(
  'signature',
  {
    id: id(),
    subscriptionId: uuid('subscription_id').references(() => subscription.id),
    investorFileId: uuid('investor_file_id').references((): AnyPgColumn => investorFile.id),
    /** What was signed: the subscription form, a self-certification, a mandate. */
    subject: text('subject').notNull(),
    signatoryUserId: uuid('signatory_user_id').references(() => appUser.id),
    signatoryPersonId: uuid('signatory_person_id').references(() => person.id),
    method: signatureMethod('method').notNull(),
    deviceId: uuid('device_id').references((): AnyPgColumn => device.id),
    documentFingerprint: text('document_fingerprint').notNull(),
    /** Set when the middle office records an offline signature. */
    recordedBy: uuid('recorded_by').references(() => appUser.id),
    signedAt: at('signed_at').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      'signature_one_subject',
      sql`(${t.subscriptionId} IS NULL) <> (${t.investorFileId} IS NULL)`,
    ),
    index('signature_subscription_idx').on(t.subscriptionId),
  ],
)

/** A payment, behind a connector interface (foundations 9). */
export const payment = app.table(
  'payment',
  {
    id: id(),
    subscriptionId: uuid('subscription_id').references(() => subscription.id),
    operationId: uuid('operation_id').references((): AnyPgColumn => operation.id),
    /** A retrocession statement paid to its firm (foundations 4.5): an outgoing payment. */
    retroStatementId: uuid('retro_statement_id').references((): AnyPgColumn => retroStatement.id),
    /** What a holder pays (a capital call) or receives (a distribution) for a fund event (4.2). */
    entitlementId: uuid('entitlement_id').references((): AnyPgColumn => eventEntitlement.id),
    direction: paymentDirection('direction').notNull(),
    /** Minor units. */
    expectedAmount: bigint('expected_amount', { mode: 'number' }).notNull(),
    receivedAmount: bigint('received_amount', { mode: 'number' }),
    currency: text('currency').notNull().default('EUR'),
    method: paymentMethod('method').notNull(),
    reference: text('reference').notNull(),
    /** Visibly fictitious in the demo. */
    dedicatedIban: text('dedicated_iban'),
    mandate: jsonb('mandate').$type<{ reference: string; signedAt: string; creditorId?: string }>(),
    /** A direct debit: the day it is planned, then the day it counts as received (foundations 9). */
    plannedOn: date('planned_on'),
    clearsOn: date('clears_on'),
    payerName: text('payer_name'),
    payerIban: text('payer_iban'),
    status: paymentStatus('status').notNull().default('expected'),
    mismatchReason: text('mismatch_reason'),
    /** Why a payment is `rejected` (6.4): sent back by the middle office, or by the payer's bank. */
    rejectedAs: text('rejected_as'),
    matchedBy: uuid('matched_by').references(() => appUser.id),
    receivedAt: at('received_at'),
    matchedAt: at('matched_at'),
    /** An outgoing payment sent (`sent`, foundations 6.4): a distribution, a statement paid. */
    sentAt: at('sent_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('payment_reference_key').on(t.reference),
    check(
      'payment_one_subject',
      sql`num_nonnulls(${t.subscriptionId}, ${t.operationId}, ${t.retroStatementId}, ${t.entitlementId}) = 1`,
    ),
    uniqueIndex('payment_entitlement_key').on(t.entitlementId),
    // `sent` says an outgoing payment left, and when; nothing else is sent.
    check(
      'payment_sent',
      // As text: the value is added by the same migration, which may not use it as an enum.
      sql`(${t.status}::text = 'sent') = (${t.sentAt} IS NOT NULL) AND (${t.status}::text <> 'sent' OR ${t.direction} = 'outgoing')`,
    ),
    // A statement is paid to its firm, never by it.
    check(
      'payment_statement_outgoing',
      sql`${t.retroStatementId} IS NULL OR ${t.direction} = 'outgoing'`,
    ),
    uniqueIndex('payment_retro_statement_key').on(t.retroStatementId),
    check('payment_expected_positive', sql`${t.expectedAmount} > 0`),
    // Which of the two a payment sent back was (6.4): said of a rejected payment only. One
    // rejected before the column existed keeps none.
    check(
      'payment_rejected_as',
      sql`${t.rejectedAs} IS NULL OR (${t.status} = 'rejected' AND ${t.rejectedAs} IN ('sent_back', 'debit_rejected'))`,
    ),
  ],
)

/**
 * The mandate of a direct debit (foundations 9; the owner, 2026-11-28): signed by the investor,
 * a signature of its own beside the form's. It names one account, the file's on the day it is
 * signed, and is in force until its order leaves the debit, the account changes or the order
 * ends without units; a new one is then signed. A payment keeps a copy of what it shows.
 */
export const mandate = app.table(
  'mandate',
  {
    id: id(),
    /** The unique mandate reference; visibly of the demonstration. */
    reference: text('reference').notNull(),
    subscriptionId: uuid('subscription_id')
      .notNull()
      .references(() => subscription.id),
    holderId: uuid('holder_id')
      .notNull()
      .references(() => holder.id),
    /** Visibly fictitious in the demo. */
    creditorId: text('creditor_id').notNull(),
    accountIban: text('account_iban').notNull(),
    accountHolder: text('account_holder').notNull(),
    signatureId: uuid('signature_id')
      .notNull()
      .references(() => signature.id),
    signedAt: at('signed_at').notNull(),
    endedAt: at('ended_at'),
    /** Why it is no longer in force. */
    endedAs: text('ended_as'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('mandate_reference_key').on(t.reference),
    // One mandate in force for an order.
    uniqueIndex('mandate_in_force_key').on(t.subscriptionId).where(sql`${t.endedAt} IS NULL`),
    index('mandate_holder_idx').on(t.holderId),
    check(
      'mandate_ended',
      sql`(${t.endedAt} IS NULL AND ${t.endedAs} IS NULL) OR (${t.endedAt} IS NOT NULL AND ${t.endedAs} IS NOT NULL AND ${t.endedAs} IN ('holder_choice', 'threshold', 'debit_rejected', 'account_changed', 'order_ended'))`,
    ),
  ],
)

/**
 * A direct debit above the threshold (the owner, 2026-11-28, issue 82): asked by the middle
 * office with a reason, the client's agreement, and decided by another person, from compliance.
 * Approved, it opens the debit on its order up to the total it names; the client still signs
 * the mandate. One asked or in force per order; asked or approved, it ends when the order's
 * total rises above it or the order ends without units; approved, when its debit is sent back;
 * only asked, once the order is funded.
 */
export const debitException = app.table(
  'debit_exception',
  {
    id: id(),
    subscriptionId: uuid('subscription_id')
      .notNull()
      .references(() => subscription.id),
    /** The total to pay (amount and entry fee) when asked, in minor units: the debit's limit. */
    total: bigint('total', { mode: 'number' }).notNull(),
    reason: text('reason').notNull(),
    askedBy: uuid('asked_by')
      .notNull()
      .references(() => appUser.id),
    askedAt: at('asked_at').notNull(),
    decision: text('decision'),
    decidedBy: uuid('decided_by').references(() => appUser.id),
    decidedAt: at('decided_at'),
    decisionReason: text('decision_reason'),
    endedAt: at('ended_at'),
    /** Why an exception asked or approved is no longer open. */
    endedAs: text('ended_as'),
    createdAt: createdAt(),
  },
  (t) => [
    // One exception asked, or approved and in force, for an order.
    uniqueIndex('debit_exception_open_key')
      .on(t.subscriptionId)
      .where(sql`${t.endedAt} IS NULL AND (${t.decision} IS NULL OR ${t.decision} = 'approved')`),
    check('debit_exception_total', sql`${t.total} > 0`),
    check(
      'debit_exception_decided',
      sql`(${t.decision} IS NULL AND ${t.decidedBy} IS NULL AND ${t.decidedAt} IS NULL) OR (${t.decision} IN ('approved', 'refused') AND ${t.decidedBy} IS NOT NULL AND ${t.decidedAt} IS NOT NULL)`,
    ),
    // Four eyes: who asks never decides.
    check(
      'debit_exception_other_user',
      sql`${t.decidedBy} IS NULL OR ${t.decidedBy} <> ${t.askedBy}`,
    ),
    check(
      'debit_exception_ended',
      sql`(${t.endedAt} IS NULL AND ${t.endedAs} IS NULL) OR (${t.decision} IS DISTINCT FROM 'refused' AND ${t.endedAt} IS NOT NULL AND ${t.endedAs} IN ('total_raised', 'order_ended', 'order_funded', 'debit_rejected'))`,
    ),
  ],
)

/** A centralisation run: approved and funded orders turned into units at the cut-off NAV. */
export const centralisation = app.table('centralisation', {
  id: id(),
  shareClassId: uuid('share_class_id')
    .notNull()
    .references(() => shareClass.id),
  cutOffDate: date('cut_off_date').notNull(),
  navId: uuid('nav_id')
    .notNull()
    .references((): AnyPgColumn => nav.id),
  runBy: uuid('run_by')
    .notNull()
    .references(() => appUser.id),
  subscriptionIds: uuid('subscription_ids').array().notNull(),
  createdAt: createdAt(),
})
