import { sql } from 'drizzle-orm'
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  numeric,
  text,
  unique,
  uuid,
} from 'drizzle-orm/pg-core'
import { app, at, createdAt, id, updatedAt } from './_schema'
import { document } from './documents'
import { commitment, fund, operation, shareClass } from './funds'
import { appUser, holder } from './parties'

/** Foundations 4.2: what a fund event is. */
export const fundEventKind = app.enum('fund_event_kind', [
  'capital_call',
  'distribution',
  'assembly',
])

/**
 * Foundations 6.5: `announced` → `confirmed` → `paid`; an assembly `announced` → `held`;
 * `cancelled`, with a reason, until it is paid or held.
 */
export const fundEventStatus = app.enum('fund_event_status', [
  'announced',
  'confirmed',
  'paid',
  'held',
  'cancelled',
])

/**
 * A capital call, a distribution or an assembly, as 1vest announces it (foundations 4.2, 6.5;
 * back-office PRD BO-82). The application never computes or estimates one: the middle office
 * enters it. Announced with its day, its amount possibly to confirm; confirmed with an amount per
 * unit (a distribution) or a share of each commitment (a call, on a fund with commitments),
 * which makes one entitlement per holder concerned.
 */
export const fundEvent = app.table(
  'fund_event',
  {
    id: id(),
    fundId: uuid('fund_id')
      .notNull()
      .references(() => fund.id),
    /** One share class, or null for every class of the fund. */
    shareClassId: uuid('share_class_id').references(() => shareClass.id),
    kind: fundEventKind('kind').notNull(),
    status: fundEventStatus('status').notNull().default('announced'),
    announcedOn: date('announced_on').notNull(),
    /** The day it falls due: always a day, never a period (foundations 6.5, open point 12). */
    dueDate: date('due_date').notNull(),
    /** How its amount is given: per unit held, or a share of each commitment. */
    amountBasis: text('amount_basis'),
    /** Euros per unit, to six decimals, as a NAV is written. */
    perUnit: numeric('per_unit', { precision: 18, scale: 6 }),
    /** Basis points of each commitment called (a call on a fund with commitments). */
    commitmentShareBp: integer('commitment_share_bp'),
    /** The notice or the convocation, a generic document of the fund. */
    noticeDocumentId: uuid('notice_document_id').references((): AnyPgColumn => document.id),
    /** An assembly's minutes, a generic document of the fund, once it is held (INV-29). */
    minutesDocumentId: uuid('minutes_document_id').references((): AnyPgColumn => document.id),
    /**
     * An assembly's kind, as its convocation names it: « Assemblée annuelle » or « Assemblée
     * extraordinaire » (D1 v269 `AssembleesVotes`); null, « Assemblée » alone.
     */
    assemblyType: text('assembly_type'),
    /** Invented by the seed on a published fund: « Exemple de démonstration » wherever it shows (14). */
    example: boolean('example').notNull().default(false),
    createdBy: uuid('created_by').references(() => appUser.id),
    confirmedAt: at('confirmed_at'),
    /** Paid (a call whose payments are all matched, a distribution sent) or held (an assembly). */
    closedAt: at('closed_at'),
    cancelledAt: at('cancelled_at'),
    cancelledBy: uuid('cancelled_by').references(() => appUser.id),
    cancelReason: text('cancel_reason'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('fund_event_due_idx').on(t.dueDate),
    index('fund_event_fund_idx').on(t.fundId, t.dueDate),
    check('fund_event_due_after_announced', sql`${t.dueDate} >= ${t.announcedOn}`),
    // A distribution is per unit held; a call, a share of each commitment, as calls by tranches
    // are made on a fund with commitments only (foundations 14); an assembly has no amount.
    check(
      'fund_event_amount',
      sql`(${t.amountBasis} IS NULL AND ${t.perUnit} IS NULL AND ${t.commitmentShareBp} IS NULL)
        OR (${t.kind} = 'distribution' AND ${t.amountBasis} = 'per_unit' AND ${t.perUnit} > 0 AND ${t.commitmentShareBp} IS NULL)
        OR (${t.kind} = 'capital_call' AND ${t.amountBasis} = 'commitment_share'
          AND ${t.commitmentShareBp} BETWEEN 1 AND 10000 AND ${t.perUnit} IS NULL)`,
    ),
    // Confirmed or paid: its amount is set, and when it was confirmed.
    check(
      'fund_event_confirmed',
      sql`(${t.status} IN ('confirmed', 'paid')) <= (${t.amountBasis} IS NOT NULL AND ${t.confirmedAt} IS NOT NULL)
        AND (${t.confirmedAt} IS NULL OR ${t.kind} <> 'assembly')`,
    ),
    check(
      'fund_event_status_kind',
      sql`(${t.kind} = 'assembly' AND ${t.status} IN ('announced', 'held', 'cancelled'))
        OR (${t.kind} <> 'assembly' AND ${t.status} IN ('announced', 'confirmed', 'paid', 'cancelled'))`,
    ),
    check(
      'fund_event_minutes',
      sql`${t.minutesDocumentId} IS NULL OR (${t.kind} = 'assembly' AND ${t.status} = 'held')`,
    ),
    check(
      'fund_event_assembly_type',
      sql`${t.assemblyType} IS NULL OR (${t.kind} = 'assembly' AND ${t.assemblyType} IN ('annual', 'extraordinary'))`,
    ),
    check(
      'fund_event_closed',
      sql`(${t.status} IN ('paid', 'held')) = (${t.closedAt} IS NOT NULL)`,
    ),
    check(
      'fund_event_cancelled',
      sql`(${t.status} = 'cancelled') = (${t.cancelledAt} IS NOT NULL)
        AND (${t.cancelledAt} IS NULL) = (${t.cancelledBy} IS NULL)
        AND (${t.cancelledAt} IS NULL) = (${t.cancelReason} IS NULL)`,
    ),
  ],
)

/**
 * What one holder pays or receives for a confirmed event (foundations 4.2): from the units held
 * in a class on the day it is confirmed, split by their origin (open point 24 b: the units its
 * direct orders bought, and the others), or from one commitment. Its payment points to it; the
 * operation is written to the ledger once it is paid.
 */
export const eventEntitlement = app.table(
  'event_entitlement',
  {
    id: id(),
    fundEventId: uuid('fund_event_id')
      .notNull()
      .references(() => fundEvent.id),
    holderId: uuid('holder_id')
      .notNull()
      .references(() => holder.id),
    /** The class whose units it is computed on; null for a share of a commitment. */
    shareClassId: uuid('share_class_id').references(() => shareClass.id),
    /**
     * Where its units came from (open point 24 b): `direct`, bought by the holder's direct orders
     * (less her redemptions, which take them first), or `advised`, the rest. Null on a commitment.
     */
    origin: text('origin'),
    /** The units held, in the class's smallest fraction, on the day it was confirmed. */
    unitsScaled: bigint('units_scaled', { mode: 'number' }),
    /** The commitment a call's share is taken of: one entitlement per commitment. */
    commitmentId: uuid('commitment_id').references((): AnyPgColumn => commitment.id),
    /** Minor units: the commitment the share is taken of. */
    commitmentAmount: bigint('commitment_amount', { mode: 'number' }),
    /** Minor units: what the holder pays (a call) or receives (a distribution). */
    amount: bigint('amount', { mode: 'number' }).notNull(),
    currency: text('currency').notNull().default('EUR'),
    /** Written to the ledger once paid. */
    operationId: uuid('operation_id').references((): AnyPgColumn => operation.id),
    createdAt: createdAt(),
  },
  (t) => [
    unique('event_entitlement_line_key')
      .on(t.fundEventId, t.holderId, t.shareClassId, t.origin, t.commitmentId)
      .nullsNotDistinct(),
    index('event_entitlement_holder_idx').on(t.holderId),
    index('event_entitlement_commitment_idx').on(t.commitmentId),
    check('event_entitlement_amount', sql`${t.amount} > 0`),
    check(
      'event_entitlement_basis',
      sql`(${t.shareClassId} IS NOT NULL AND COALESCE(${t.unitsScaled}, 0) > 0
          AND ${t.origin} IS NOT NULL AND ${t.origin} IN ('direct', 'advised')
          AND ${t.commitmentId} IS NULL AND ${t.commitmentAmount} IS NULL)
        OR (${t.shareClassId} IS NULL AND ${t.unitsScaled} IS NULL AND ${t.origin} IS NULL
          AND ${t.commitmentId} IS NOT NULL AND COALESCE(${t.commitmentAmount}, 0) > 0)`,
    ),
  ],
)
