import { and, eq, isNull, ne, notInArray, sql } from 'drizzle-orm'
import type { PgTable } from 'drizzle-orm/pg-core'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { CARRIED_PARAMETER, carriedCaps } from '../demo/caps'
import { collectKept, realAccounts, restoreKept } from '../demo/keep'
import { DEMO_KID_SOURCE } from '../documents/demo-kid'
import { parisDay } from '../documents/received'
import { closeRegister, openRegister } from '../register/chain'
import { lockRegister } from '../register/lock'
import { eventRows } from './events'
import {
  fundRows,
  holdingRows,
  loadFactData,
  loadFundData,
  loadHoldingData,
  managementCompanies,
  sectorRows,
} from './funds'
import { householdRows } from './households'
import { institutionalEvents, simulatedNavRows } from './institutional'
import { introductionRows } from './introductions'
import { seedNoticeKey } from './notice-keys'
import { loadSeedNotices, seedNoticeId, seedNoticeRows, seedNotices } from './notices'
import { peopleRows } from './people'
import { mailbox } from './personas'
import {
  loadSeedPieces,
  pieceName,
  SEED_PIECE_KINDS,
  SEED_PIECE_OWNERS,
  seedPieceId,
  seedPieceKey,
} from './pieces'
import { remunerationRows } from './remuneration'
import { retroCaseRows } from './retro-cases'
import { signedFormRows } from './signed-forms'
import { simulatedDocumentRows } from './simulated-documents'
import { statementRows } from './statements'
import { consultationRows } from './votes'

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0]
type Executor = Database | Transaction

export type SeedOptions = {
  /**
   * Whether the people are seeded. A database that will send e-mail must not hold addresses of
   * the reserved fallback mailbox: a second run never rewrites them (see `seedPlan`).
   */
  people?: boolean
  /** The day the seed runs (Paris), from which its coming events are dated; today by default. */
  today?: string
}

/** Every row the seed holds, in the order foreign keys need. */
export function seedRows(
  env: Record<string, string | undefined> = process.env,
  { people: withPeople = true, today = parisDay(new Date()) }: SeedOptions = {},
) {
  const data = loadFundData()
  const facts = loadFactData()
  const holdingData = loadHoldingData()
  const fundData = fundRows(data, facts, holdingData)
  const holdings = holdingRows(data, holdingData)
  const sectors = sectorRows(data, facts)
  const nominals = new Map(
    fundData.shareClasses.map((s) => [
      s.id as string,
      { nominal: s.nominal ?? null, unitDecimals: s.unitDecimals ?? 3 },
    ]),
  )
  const people = peopleRows(nominals, mailbox(env))
  const introductions = introductionRows(mailbox(env))
  const households = householdRows({ holders: people.holders, box: mailbox(env) })
  const retroCases = retroCaseRows(mailbox(env), nominals, {
    operations: people.operations,
    holders: people.holders,
    persons: people.persons,
  })
  const remuneration = remunerationRows({
    shareClasses: fundData.shareClasses,
    navs: fundData.navs,
    subscriptions: people.subscriptions,
    operations: people.operations,
    holders: people.holders,
    agreements: introductions.agreements,
  })
  const events = eventRows({
    today,
    shareClasses: fundData.shareClasses,
    positions: people.positions,
    commitments: people.commitments,
    operations: people.operations,
    subscriptions: people.subscriptions,
    navs: [...fundData.navs, ...simulatedNavRows(today)],
    extra: institutionalEvents(today),
  })
  const votes = consultationRows({ today, commitments: people.commitments })
  const funds: [PgTable, Record<string, unknown>[]][] = [
    [t.organisation, managementCompanies(data)],
    [t.fund, fundData.funds],
    [t.shareClass, fundData.shareClasses],
    [t.nav, [...fundData.navs, ...simulatedNavRows(today)]],
    [t.document, fundData.documents],
    [t.shareClassFee, fundData.fees],
    [t.fundHolding, holdings],
    [t.fundSector, sectors],
    [t.relationship, fundData.managers],
  ]
  if (!withPeople) return funds
  return [
    // Users first: a client group names its sales owner (#471).
    [t.person, [...people.persons, ...households.persons, ...retroCases.persons]],
    [t.appUser, [...people.users, ...introductions.users, ...retroCases.users]],
    [
      t.organisation,
      [
        ...managementCompanies(data),
        ...people.organisations,
        ...introductions.organisations,
        ...retroCases.organisations,
      ],
    ],
    [t.staffRole, people.staffRoles],
    [
      t.firmMembership,
      [...people.memberships, ...introductions.memberships, ...retroCases.memberships],
    ],
    [t.fund, fundData.funds],
    [t.shareClass, fundData.shareClasses],
    [t.nav, [...fundData.navs, ...simulatedNavRows(today)]],
    [t.document, fundData.documents],
    [t.shareClassFee, fundData.fees],
    [t.fundHolding, holdings],
    [t.fundSector, sectors],
    [t.household, [...households.households, ...retroCases.households]],
    [t.householdMember, [...households.members, ...retroCases.members]],
    [t.document, households.reports],
    [t.holder, [...people.holders, ...retroCases.holders]],
    [t.holderParty, [...people.holderParties, ...retroCases.holderParties]],
    [t.accessGrant, people.grants],
    [t.relationship, [...fundData.managers, ...people.relationships, ...households.relationships]],
    [t.investorFile, people.investorFiles],
    // The approved files' pieces, which their blocks name (#920).
    [t.document, people.documents],
    [t.fileBlock, people.fileBlocks],
    [t.filePerson, people.filePersons],
    [t.registerBeneficialOwner, people.registerBeneficialOwners],
    [t.suitability, people.suitabilities],
    [t.screeningRun, people.screeningRuns],
    [t.task, people.tasks],
    [t.subscription, people.subscriptions],
    // Each signed order's form in « Mes documents », rendered at its first read.
    [t.document, signedFormRows(people)],
    [t.operation, [...people.operations, ...events.operations, ...retroCases.operations]],
    // Each person's portfolio statements at the quarter ends, rendered at their first read.
    [
      t.document,
      statementRows({
        holders: [...people.holders, ...retroCases.holders],
        operations: [...people.operations, ...events.operations, ...retroCases.operations],
      }),
    ],
    [t.position, [...people.positions, ...events.positions, ...retroCases.positions]],
    // The « avis d'opéré » of the orders that issued units (#919).
    [t.document, seedNoticeRows()],
    [t.redemptionRequest, people.redemptionRequests],
    [t.commitment, people.commitments],
    [t.distributionAgreement, [...introductions.agreements, ...retroCases.agreements]],
    [t.shareClassRetroRule, remuneration.rules],
    [t.distributionTerms, [...remuneration.terms, ...retroCases.terms]],
    [t.distributionAttribution, [...remuneration.attributions, ...retroCases.attributions]],
    [t.retroRun, remuneration.runs],
    [t.retroStatement, remuneration.statements],
    [t.retroLine, remuneration.lines],
    [t.clientReview, households.reviews],
    [t.qualityAttestation, [...households.attestations, ...retroCases.attestations]],
    // An assembly's convocation and minutes, the consultation's letter and texts (INV-29).
    [t.document, [...events.documents, ...votes.documents]],
    [t.fundEvent, events.events],
    [t.eventEntitlement, events.entitlements],
    // The simulated funds' notices and reports, rendered at their first read.
    [
      t.document,
      simulatedDocumentRows({
        today,
        funds: fundData.funds,
        shareClasses: fundData.shareClasses,
        events: events.events,
        entitlements: events.entitlements,
      }),
    ],
    [t.consultation, votes.consultations],
    [t.resolution, votes.resolutions],
    [t.consultationVoter, votes.voters],
    [t.payment, [...people.payments, ...remuneration.payments, ...events.payments]],
    [t.parameter, [...people.parameters, ...introductions.parameters]],
    [t.timelineEvent, [...people.timeline, ...events.timeline]],
  ] as [PgTable, Record<string, unknown>[]][]
}

/**
 * Hélianthe's 2026 Q3 as a launch of BO-84 writes it, which the seed no longer holds (owner,
 * 01/12, #438 option b): its run, its statement held for the yearly attestation 2026, its
 * lines. For the tests of the steps after the launch (the firm's validation, the approvals,
 * the payment, the attestation lifting its hold); the demo launches it instead.
 */
export function launchedQuarterRows(env: Record<string, string | undefined> = process.env) {
  const data = loadFundData()
  const fundData = fundRows(data, loadFactData(), loadHoldingData())
  const nominals = new Map(
    fundData.shareClasses.map((s) => [
      s.id as string,
      { nominal: s.nominal ?? null, unitDecimals: s.unitDecimals ?? 3 },
    ]),
  )
  const people = peopleRows(nominals, mailbox(env))
  const { launched } = remunerationRows({
    shareClasses: fundData.shareClasses,
    navs: fundData.navs,
    subscriptions: people.subscriptions,
    operations: people.operations,
    holders: people.holders,
    agreements: introductionRows(mailbox(env)).agreements,
  })
  return [
    [t.retroRun, launched.runs],
    [t.retroStatement, launched.statements],
    [t.retroLine, launched.lines],
  ] as [PgTable, Record<string, unknown>[]][]
}

/** Writes `launchedQuarterRows` into a seeded database (tests only). */
export async function insertLaunchedQuarter(
  db: Executor,
  env: Record<string, string | undefined> = process.env,
): Promise<void> {
  for (const [table, rows] of launchedQuarterRows(env))
    if (rows.length > 0) await db.insert(table).values(rows).onConflictDoNothing()
}

/**
 * Whether a run seeds the people: everywhere but a production build whose demo mailbox is not
 * set yet. There, the personas would get addresses of the reserved fallback, which deliver
 * nowhere, and a later run would keep them (rows are never rewritten). The next production
 * build after `DEMO_MAILBOX` is set seeds them.
 */
export const seedPlan = (
  env: Record<string, string | undefined>,
): Required<Pick<SeedOptions, 'people'>> => ({
  people: env.VERCEL_ENV !== 'production' || Boolean(env.DEMO_MAILBOX),
})

/**
 * Inserts what is absent and leaves every existing row as it is, so the demo's own changes
 * survive a second run (foundations 14: the seed is idempotent). All or nothing, in one
 * transaction. Returns the rows inserted.
 *
 * Rows that exist are never updated: a correction to `funds.json` reaches a seeded database
 * only through a reset.
 */
export async function seed(
  db: Executor,
  env: Record<string, string | undefined> = process.env,
  options: SeedOptions = {},
): Promise<number> {
  return db.transaction(async (tx) => {
    await lockRegister(tx)
    return insertSeed(tx, env, options)
  })
}

async function insertSeed(
  db: Executor,
  env: Record<string, string | undefined>,
  options: SeedOptions,
): Promise<number> {
  let inserted = 0
  for (const [table, rows] of seedRows(env, options)) {
    for (let i = 0; i < rows.length; i += 200) {
      const result = await db
        .insert(table)
        .values(rows.slice(i, i + 200))
        .onConflictDoNothing()
      inserted += result.rowCount ?? 0
    }
  }
  await refreshStandIns(db)
  return inserted
}

/**
 * The one exception to « rows that exist are never updated »: a stand-in's row follows the
 * bytes this code renders (its key, digest, size, pages), so that a change of the shared PDF
 * layout or of its texts never leaves a row naming bytes nobody can render: the rows of source
 * `demo_substitute` (owner, 7 December 2026), and, by the same reason, the seed files' pieces
 * (#920, lot 4) and the fund documents' models, whose bytes the same code renders. By their seed ids; nothing else of them
 * changes; the seeded orders' notices too (#919). A stand-in whose class has since got the manager's own DIC (VYC A1, 7 December 2026)
 * is deleted (`deleted_at`, the row kept for the readings that name it): two DICs of one class
 * would put the stand-in, dated later, before the real one.
 */
async function refreshStandIns(db: Executor) {
  const all = fundRows(loadFundData()).documents
  const rows = all.filter((d) => d.source === DEMO_KID_SOURCE)
  await db
    .update(t.document)
    .set({ deletedAt: new Date() })
    .where(
      and(
        eq(t.document.source, DEMO_KID_SOURCE),
        isNull(t.document.deletedAt),
        notInArray(
          t.document.id,
          rows.map((r) => r.id as string),
        ),
      ),
    )
  for (const row of rows) {
    await db
      .update(t.document)
      .set({
        storageKey: row.storageKey,
        sha256: row.sha256,
        sizeBytes: row.sizeBytes,
        pageCount: row.pageCount,
      })
      .where(and(eq(t.document.id, row.id as string), eq(t.document.source, DEMO_KID_SOURCE)))
  }
  // A fund document's model, by its seed id: the bytes `fund-documents.json` pins now.
  for (const row of all.filter((d) => d.source !== DEMO_KID_SOURCE)) {
    await db
      .update(t.document)
      .set({
        storageKey: row.storageKey,
        sha256: row.sha256,
        sizeBytes: row.sizeBytes,
        pageCount: row.pageCount,
      })
      .where(and(eq(t.document.id, row.id as string), ne(t.document.sha256, row.sha256)))
  }
  // The seed files' pieces (#920), by their seed ids: the bytes `seed-pieces.json` pins now.
  const pinned = loadSeedPieces()
  for (const owner of SEED_PIECE_OWNERS) {
    for (const kind of SEED_PIECE_KINDS) {
      const pin = pinned.pieces[pieceName(owner.key, kind)]
      if (!pin) continue
      await db
        .update(t.document)
        .set({
          storageKey: seedPieceKey(owner.key, kind, pin.sha256),
          sha256: pin.sha256,
          sizeBytes: pin.sizeBytes,
          pageCount: pin.pageCount,
        })
        .where(eq(t.document.id, seedPieceId(owner.key, kind)))
    }
  }
  // The seeded orders' notices (#919), by their seed ids, the same way.
  const notices = loadSeedNotices().notices
  for (const { order } of seedNotices()) {
    const pin = notices[order.id as string]
    if (!pin) continue
    await db
      .update(t.document)
      .set({
        storageKey: seedNoticeKey(order.id as string, pin.sha256),
        sha256: pin.sha256,
        sizeBytes: pin.sizeBytes,
        pageCount: pin.pageCount,
      })
      .where(eq(t.document.id, seedNoticeId(order.id as string)))
  }
}

/**
 * Restores the seed: empties every table of `app` but the migration journal and the register's
 * archive (the list is `app.reset_truncate()`'s, migration 0083), then seeds, in one transaction.
 * The append-only tables accept `TRUNCATE` only once `app.reset` is on. The caller
 * holds the migration lock (`MIGRATION_LOCK`), as the seed script does: a reset never runs
 * beside a migration. It empties `demo_checkpoint` too: checkpoints are defined in code.
 */
export async function reset(
  db: Database,
  env: Record<string, string | undefined> = process.env,
  /** Written in the same transaction, after the seed: the reset's own timeline row. */
  then?: (tx: Executor) => Promise<void>,
  /**
   * The soft reset (« Remise à zéro de la démo »): the accounts it keeps, with what belongs to
   * them (`demo/keep.ts`), written again after the seed. Absent, the full reset keeps none.
   */
  keep?: {
    /** The demo mailbox: the real accounts are read in the transaction, after the chain's lock. */
    mailbox: string | undefined
    accounts: readonly string[]
    stats?: { kept: number; dropped: number }
  },
): Promise<number> {
  return db.transaction(async (tx) => {
    // The chain's lock first: no entry can commit between the archive's copy and the TRUNCATE.
    await lockRegister(tx)
    // The seed carries no visitor's mark, whoever asked for the reset: a reset from BO-94 runs in
    // the presenter's request, whose mark would otherwise hide the seed from every other visitor.
    await tx.execute(
      sql`SELECT set_config('app.visitor', '', true), set_config('app.run', '', true)`,
    )
    await tx.execute(sql`SET LOCAL app.reset = 'on'`)
    // The register (foundations 8.5, point 6): the closed chain is archived, and the new chain's
    // first entry names it.
    const closed = await closeRegister(tx)
    // Issue #160: the day's caps survive the reset, which anyone may run as the administrator.
    // The visitors' progress and the presenter's code's attempts survive it too (PRD 50, 4.4, 6.5).
    const carried = await carriedCaps(tx as unknown as Database, env.DEMO_MAILBOX)
    // The soft reset reads what it keeps before the tables are emptied.
    // An account signed up a moment before is kept: the list is read under the chain's lock.
    if (keep) keep.accounts = await realAccounts(tx, keep.mailbox)
    const kept = keep ? await collectKept(tx, keep.accounts) : null
    // Every table but the ones the reset keeps, as their owner (migration 0083): the server's
    // role holds no TRUNCATE.
    await tx.execute(sql`SELECT app.reset_truncate()`)
    await openRegister(tx, closed)
    const rows_ = await insertSeed(tx, env, seedPlan(env))
    await tx
      .insert(t.parameter)
      .values({ key: CARRIED_PARAMETER, value: carried, updatedAt: new Date() })
      .onConflictDoUpdate({ target: t.parameter.key, set: { value: carried } })
    if (kept && keep) {
      const back = await restoreKept(tx, kept)
      keep.stats = { kept: back.written, dropped: back.dropped }
    }
    await then?.(tx)
    return rows_
  })
}
