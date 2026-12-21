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
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { app, at, createdAt, id, updatedAt, visitorMark } from './_schema'
import { fund, nav, operation, shareClass } from './funds'
import { appUser, holder, organisation } from './parties'

/** A redemption's status (foundations 7.5). */
export const redemptionStatus = app.enum('redemption_status', [
  // PAR-21 « Enregistré », « Reprendre plus tard »: the firm's draft, which the client never sees.
  'draft',
  // Prepared by the adviser, waiting for the client's code (INV-26).
  'awaiting_confirmation',
  // « Demande reçue »: confirmed, waiting for the next centralisation.
  'requested',
  'centralised',
  'cancelled',
  'executed',
  'partly_executed',
  'not_executed',
])

/** A run of BO-83: its cap set while it is prepared, then centralised, then executed. */
export const redemptionRunStatus = app.enum('redemption_run_status', [
  'preparing',
  'centralised',
  'executed',
])

/**
 * One centralisation of a fund's redemptions (BO-83, foundations 6.6): the requests received in
 * the month before `centralisationDate`, served in full or at `ratioBp` under the cap with its
 * reason, then executed at the first NAV after that day. A run is not undone in the application.
 */
export const redemptionRun = app.table(
  'redemption_run',
  {
    id: id(),
    fundId: uuid('fund_id')
      .notNull()
      .references(() => fund.id),
    /** The last business day of the month after the requests' month, 5 pm Paris time. */
    centralisationDate: date('centralisation_date').notNull(),
    status: redemptionRunStatus('status').notNull().default('preparing'),
    /**
     * The visitor whose request made it (PRD 50, 6.2): a batch acts on what its screen lists,
     * so each visitor centralises the seed's requests and their own in a run of their own.
     */
    visitorId: visitorMark(),
    /** « Activer le plafond »: every request served at this share, in basis points; null, in full. */
    capRatioBp: integer('cap_ratio_bp'),
    /** « Motif », required with the cap. */
    capReason: text('cap_reason'),
    capSetBy: uuid('cap_set_by').references(() => appUser.id),
    capSetAt: at('cap_set_at'),
    centralisedBy: uuid('centralised_by').references(() => appUser.id),
    centralisedAt: at('centralised_at'),
    /** The NAV date the run is executed at (each class's value of that date). */
    navDate: date('nav_date'),
    /**
     * A guided journey's run centralised early (PRD 50; the owner, 8 December 2026; D3 v206
     * `BO-83-parcours-etats`): the unit value entered at its execution for the demonstration,
     * kept on this run only, never among the fund's NAVs (BO-62), and always shown as an example.
     */
    demoNav: numeric('demo_nav', { precision: 18, scale: 6 }),
    /**
     * A J5 run (`journeyRedemptions`): the requests of a guided journey centralised before the
     * fund's date, one run each time, outside the one ordinary run of a fund, day and visitor.
     */
    journey: boolean('journey').notNull().default(false),
    executedBy: uuid('executed_by').references(() => appUser.id),
    executedAt: at('executed_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('redemption_run_fund_date_key')
      .on(
        t.fundId,
        t.centralisationDate,
        sql`coalesce(${t.visitorId}, '00000000-0000-0000-0000-000000000000'::uuid)`,
      )
      .where(sql`NOT ${t.journey}`),
    check(
      'redemption_run_cap',
      sql`(${t.capRatioBp} IS NULL) = (${t.capReason} IS NULL)
        AND (${t.capRatioBp} IS NULL) = (${t.capSetBy} IS NULL)
        AND (${t.capRatioBp} IS NULL) = (${t.capSetAt} IS NULL)
        AND (${t.capRatioBp} IS NULL OR ${t.capRatioBp} BETWEEN 0 AND 10000)`,
    ),
    check(
      'redemption_run_steps',
      sql`(${t.status} = 'preparing') = (${t.centralisedAt} IS NULL)
        AND (${t.centralisedAt} IS NULL) = (${t.centralisedBy} IS NULL)
        AND (${t.status} = 'executed') = (${t.executedAt} IS NOT NULL)
        AND (${t.executedAt} IS NULL) = (${t.executedBy} IS NULL)
        AND (${t.executedAt} IS NULL) = (${t.navDate} IS NULL)
        AND (${t.demoNav} IS NULL OR ${t.demoNav} > 0)
        AND (${t.journey} OR ${t.demoNav} IS NULL)
        AND (NOT ${t.journey} OR (${t.centralisedAt} IS NOT NULL AND (${t.executedAt} IS NULL) = (${t.demoNav} IS NULL)))`,
    ),
  ],
)

/**
 * A redemption asked (INV-26, BO-83): in units, or by an amount the units are computed from.
 * INV-23 lists it among the operations from its request; the units it takes out are an
 * `operation` of type `redemption` once executed (lot 7).
 */
export const redemptionRequest = app.table(
  'redemption_request',
  {
    id: id(),
    /** The visitor whose request made it (PRD 50, 6.2): the display filter's key. */
    visitorId: visitorMark(),
    holderId: uuid('holder_id')
      .notNull()
      .references(() => holder.id),
    shareClassId: uuid('share_class_id')
      .notNull()
      .references(() => shareClass.id),
    /** Asked in units, or by amount (INV-26: euros first). */
    kind: text('kind').notNull(),
    /** Units asked, in the smallest fraction of the class; for an amount, the estimate. */
    unitsScaled: bigint('units_scaled', { mode: 'number' }),
    /** « Tout racheter »: every unit she could redeem that day, asked in units (D3 « Toutes ses parts »). */
    allUnits: boolean('all_units').notNull().default(false),
    /** Minor units: the amount asked, for a request by amount. */
    amount: bigint('amount', { mode: 'number' }),
    currency: text('currency').notNull().default('EUR'),
    status: redemptionStatus('status').notNull(),
    /** Who entered it: the holder, or the adviser who prepared it. */
    requestedBy: uuid('requested_by')
      .notNull()
      .references(() => appUser.id),
    requestedAt: at('requested_at').notNull(),
    /**
     * The firm whose adviser prepared it (PAR-21), kept as it was that day: it takes the firm's
     * units, not her own (#262, #562). Null when she asked herself.
     */
    adviserFirmId: uuid('adviser_firm_id').references(() => organisation.id),
    /** When the holder confirmed it with her code; null while it waits for her. */
    confirmedAt: at('confirmed_at'),
    /** The centralisation it is taken into, once known. */
    cutOffDate: date('cut_off_date'),
    cancelledAt: at('cancelled_at'),
    cancelledBy: uuid('cancelled_by').references(() => appUser.id),
    /** « RACH-2026-00007 »: what the screens and the e-mail name it by. */
    reference: text('reference'),
    /** The centralisation that took it (BO-83). */
    runId: uuid('run_id').references((): AnyPgColumn => redemptionRun.id),
    /** The units it was served once centralised: all, or a share under the cap. */
    servedScaled: bigint('served_scaled', { mode: 'number' }),
    /**
     * Executed: what was paid, in minor units, and the NAV it was paid at; none for a guided
     * journey's run executed at a NAV entered for the demonstration (`redemption_run.demo_nav`),
     * whose value and date are its ledger line's.
     */
    paidAmount: bigint('paid_amount', { mode: 'number' }),
    navId: uuid('nav_id').references((): AnyPgColumn => nav.id),
    /** The ledger line its execution wrote: the units it took out (`type` `redemption`). */
    operationId: uuid('operation_id').references((): AnyPgColumn => operation.id),
    executedAt: at('executed_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      'redemption_request_kind',
      // COALESCE: a NULL figure would make the check NULL, which Postgres lets through.
      sql`(${t.kind} = 'units' AND COALESCE(${t.unitsScaled}, 0) > 0)
        OR (${t.kind} = 'amount' AND COALESCE(${t.amount}, 0) > 0)`,
    ),
    check('redemption_request_all_units', sql`NOT ${t.allUnits} OR ${t.kind} = 'units'`),
    check(
      'redemption_request_confirmed',
      // `::text`: a value added to the enum cannot be named in the migration that adds it.
      sql`(${t.status}::text IN ('draft', 'awaiting_confirmation')) = (${t.confirmedAt} IS NULL)
        OR ${t.status} = 'cancelled'`,
    ),
    // Only the firm drafts, and only a prepared request waits for her code: one she asks herself
    // is confirmed by asking.
    check(
      'redemption_request_prepared',
      sql`${t.status}::text NOT IN ('draft', 'awaiting_confirmation') OR ${t.adviserFirmId} IS NOT NULL`,
    ),
    check(
      'redemption_request_cancelled',
      sql`(${t.status} = 'cancelled') = (${t.cancelledAt} IS NOT NULL)
        AND (${t.cancelledAt} IS NULL) = (${t.cancelledBy} IS NULL)`,
    ),
    index('redemption_request_holder_idx').on(t.holderId, t.requestedAt),
    uniqueIndex('redemption_request_reference_key').on(t.reference),
    uniqueIndex('redemption_request_operation_key').on(t.operationId),
    // Served once taken by a run; executed with its amount, NAV and line, or not executed at all.
    check(
      'redemption_request_served',
      sql`(${t.runId} IS NULL) = (${t.servedScaled} IS NULL)
        AND (${t.status} IN ('centralised', 'executed', 'partly_executed', 'not_executed')) = (${t.runId} IS NOT NULL)`,
    ),
    check(
      'redemption_request_executed',
      sql`(${t.status} IN ('executed', 'partly_executed', 'not_executed')) = (${t.executedAt} IS NOT NULL)
        AND (${t.status} IN ('executed', 'partly_executed')) = (${t.operationId} IS NOT NULL)
        AND (${t.operationId} IS NULL) = (${t.paidAmount} IS NULL)
        AND (${t.navId} IS NULL OR ${t.operationId} IS NOT NULL)`,
    ),
  ],
)

/**
 * A fund's net assets as a report publishes them (« Actif net : 3 722 662 000 € au 30/06/2026 »,
 * D3 `BO-83-centralisation`): what the cap of a quarter is a share of. Never computed, never
 * invented: a fund with none has no cap to offer.
 */
export const fundNetAssets = app.table(
  'fund_net_assets',
  {
    id: id(),
    fundId: uuid('fund_id')
      .notNull()
      .references(() => fund.id),
    asOf: date('as_of').notNull(),
    /** Minor units. */
    amount: bigint('amount', { mode: 'number' }).notNull(),
    currency: text('currency').notNull().default('EUR'),
    /** The report it is read in. */
    source: text('source').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('fund_net_assets_fund_date_key').on(t.fundId, t.asOf),
    check('fund_net_assets_positive', sql`${t.amount} > 0`),
  ],
)
