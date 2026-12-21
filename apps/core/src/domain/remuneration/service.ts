import { type Locale, t as text } from '@1vest/i18n'
import { and, desc, eq, gt, gte, inArray, isNull, lte, ne, or, sql } from 'drizzle-orm'
import type { Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { seenNow, shownTo, visibleSubscription } from '../demo/visitors'
import { renderPdf } from '../documents/pdf'
import { parisDay } from '../documents/received'
import {
  atomically,
  forbidden,
  gateClosed,
  invalid,
  notFound,
  type Outcome,
  ok,
  wrongStatus,
} from '../outcome'
import { record, type Tx, type Writer } from '../write'
import {
  type ClassRule,
  daysBetween,
  type Entitlement,
  type FirmRate,
  type Line,
  type Movement,
  type Nav,
  quarterOf,
  type RetroBaseKind,
  retroLines,
} from './compute'
import {
  firmPartyOf,
  invoiceDocument,
  pdfFileName,
  type StatementFacts,
  statementDocument,
} from './pdf'
import { accountRefusal, invoiceRefusal } from './refusals'

/**
 * The firm's remuneration as its head reads it (foundations 4.5; partner PRD PAR-52 and PAR-53;
 * D2 v145): what 1vest pays it, statement by statement, and what the current quarter earns so
 * far. The firm head only (foundations 4.5, « Who reads what »): an adviser of the firm reads 403
 * (D2 PAR-52 · États, state 5).
 */

export type StatementStatus = 'issued' | 'invoice_received' | 'approved' | 'paid'
export type HoldReason =
  | 'attestation_missing'
  | 'bank_details_unverified'
  | 'agreement_not_in_force'
  | 'firm_not_registered'

/** A period as a quarter: « 3e trimestre 2026 ». */
export type Quarter = { year: number; q: number }

export type StatementRow = {
  id: string
  number: string
  period: { start: string; end: string } & Quarter
  /** Its days start after the quarter's first: the agreement began during it (« Depuis le … »). */
  startsOn: string | null
  issuedOn: string
  amountBeforeTax: number
  status: StatementStatus
  /** In D2's order: attestation, bank details, agreement, registration (v147). */
  holdReasons: HoldReason[]
  paidOn: string | null
  /** « Facture refusée » on PAR-52's line (D2 v153 state 4): when 1vest refused the firm's
   * invoice, while the statement waits for another. Listed by PAR-52 only. */
  refusedAt?: Date | null
}

export type ClassRuleView = {
  base: RetroBaseKind
  feeBp: number
  maxBp: number
  isMaximum: boolean
  pureRegisteredBp: number | null
  validUntil: string | null
}

/** « Encours qui donnent droit à une rétrocession », by fund and class, this quarter so far. */
export type AssetRow = {
  shareClassId: string
  fundName: string
  fundShortName: string
  classCode: string
  rule: ClassRuleView
  /** The NAV a value base was taken at (« Valeur des parts, au 13/11/2026 »). */
  navDate: string | null
  baseAmount: number
  rateBp: number
  amount: number
}

export type RemunerationView = {
  firm: { id: string; name: string }
  /** The agreement in force and its first day (« en vigueur depuis le 15/01/2026 »). */
  agreement: { startsOn: string; status: 'draft' | 'in_force' | 'suspended' | 'ended' } | null
  /** 1vest has not checked the account to credit yet (D2 PAR-52 · États, state 2). */
  bankToConfirm: { changedOn: string | null } | null
  current: { start: string; end: string; amount: number }
  /** The current quarter's statement and the day it is issued (D2 v147, PAR-52 a and c). */
  nextStatement: { period: Quarter; issuedOn: string }
  paidThisYear: { year: number; amount: number; quarters: Quarter[] }
  entryFees: { year: number; amount: number; count: number }
  /** « Ce qui attend le cabinet »: the yearly attestation, the invoices to validate. */
  waiting: {
    attestation: { year: number } | null
    invoices: { statementId: string; period: Quarter }[]
  }
  statements: StatementRow[]
  assets: AssetRow[]
}

const quarterOfPeriod = (start: string): Quarter => {
  const { year, q } = quarterOf(start)
  return { year, q }
}

/**
 * Any adviser of the firm, its head included: a household's file and its reviews (PAR-21, D2
 * v148 `PAR-62-etats` state 3), the report dropped for them. Another firm's or no firm: 404.
 */
export function memberOf(rights: Rights, firmId?: string | null): Outcome<string> {
  if (rights.audience !== 'partner') return notFound()
  const membership = firmId
    ? rights.firms.find((f) => f.adviserFirmId === firmId)
    : rights.firms.length === 1
      ? rights.firms[0]
      : undefined
  if (!membership)
    return firmId || rights.firms.length === 0 ? notFound() : invalid({ firm: 'required' })
  return ok(membership.adviserFirmId)
}

/** The firm the session names, or its only one, if the session is its head. */
export function headOf(rights: Rights, firmId?: string | null): Outcome<string> {
  if (rights.audience !== 'partner') return notFound()
  const membership = firmId
    ? rights.firms.find((f) => f.adviserFirmId === firmId)
    : rights.firms.length === 1
      ? rights.firms[0]
      : undefined
  if (!membership)
    return firmId || rights.firms.length === 0 ? notFound() : invalid({ firm: 'required' })
  // Reserved to the firm head (« Réservé au dirigeant du cabinet »).
  if (membership.role !== 'firm_admin') return forbidden()
  return ok(membership.adviserFirmId)
}

/**
 * The lines of a firm from `start` to `end`, computed from the ledger: its attributions, its
 * agreement's rates, the classes' rules, the units and the published NAVs.
 */
export async function firmLines(
  db: Database | Tx,
  firmId: string,
  start: string,
  end: string,
): Promise<Line[]> {
  return ledgerLines(db, { start, end, firmId })
}

/** An attribution as the computation reads it. */
const attribution = {
  holderId: t.distributionAttribution.holderId,
  shareClassId: t.distributionAttribution.shareClassId,
  adviserFirmId: t.distributionAttribution.adviserFirmId,
  unitsScaled: t.distributionAttribution.unitsScaled,
  amount: t.distributionAttribution.amount,
  startsOn: t.distributionAttribution.startsOn,
  endsOn: t.distributionAttribution.endsOn,
}

/**
 * Of a ledger line joined to its redemption request: prepared by her adviser's firm (#562), so it
 * takes the firm's units only. Every movement the computation reads carries it.
 */
export const preparedByFirm = sql<boolean>`${t.redemptionRequest.adviserFirmId} IS NOT NULL`

/** What the computation needs of a set of holdings, read from the ledger. */
export type Ledger = {
  entitlements: Entitlement[]
  rates: FirmRate[]
  rules: ClassRule[]
  movements: Movement[]
  navs: Nav[]
}

/**
 * The ledger of the holdings a period computes: the attributions in force during it (one firm's,
 * or every firm's on `classIds`), every other firm's units of the same holdings (a redemption
 * beyond the direct units weighs on them first; read here, never shown), the rates, the rules,
 * the movements up to `end` and the published NAVs.
 */
export async function ledgerOf(
  db: Database | Tx,
  q: { start: string; end: string; firmId?: string; classIds?: readonly string[] },
): Promise<Ledger | null> {
  const { start, end } = q
  const during = and(
    lte(t.distributionAttribution.startsOn, end),
    or(isNull(t.distributionAttribution.endsOn), gte(t.distributionAttribution.endsOn, start)),
  )
  const own = await db
    .select(attribution)
    .from(t.distributionAttribution)
    .where(
      and(
        q.firmId ? eq(t.distributionAttribution.adviserFirmId, q.firmId) : undefined,
        q.classIds ? inArray(t.distributionAttribution.shareClassId, [...q.classIds]) : undefined,
        during,
      ),
    )
  if (own.length === 0) return null
  const classIds = [...new Set(own.map((e) => e.shareClassId))]
  const holderIds = [...new Set(own.map((e) => e.holderId))]
  const entitlements = q.firmId
    ? await db
        .select(attribution)
        .from(t.distributionAttribution)
        .where(
          and(
            inArray(t.distributionAttribution.holderId, holderIds),
            inArray(t.distributionAttribution.shareClassId, classIds),
            during,
          ),
        )
    : own
  const rates = await db
    .select({
      adviserFirmId: t.distributionAgreement.adviserFirmId,
      shareClassId: t.distributionAgreement.shareClassId,
      rateBp: t.distributionAgreement.retrocessionBp,
      startsOn: t.distributionAgreement.startsOn,
      endsOn: t.distributionAgreement.endsOn,
    })
    .from(t.distributionAgreement)
    .where(
      and(
        q.firmId ? eq(t.distributionAgreement.adviserFirmId, q.firmId) : undefined,
        inArray(t.distributionAgreement.shareClassId, classIds),
      ),
    )
  const rules = await db
    .select({
      shareClassId: t.shareClassRetroRule.shareClassId,
      base: t.shareClassRetroRule.base,
      feeBp: t.shareClassRetroRule.feeBp,
      unit: t.shareClassRetroRule.unit,
      maxBp: t.shareClassRetroRule.maxBp,
      pureRegisteredBp: t.shareClassRetroRule.pureRegisteredBp,
      validUntil: t.shareClassRetroRule.validUntil,
      lockUpUntil: t.shareClassRetroRule.lockUpUntil,
      unitDecimals: t.shareClass.unitDecimals,
      retrocessionKind: t.shareClass.retrocessionKind,
    })
    .from(t.shareClassRetroRule)
    .innerJoin(t.shareClass, eq(t.shareClass.id, t.shareClassRetroRule.shareClassId))
    .where(inArray(t.shareClassRetroRule.shareClassId, classIds))
  const movements = await db
    .select({
      holderId: t.operation.holderId,
      shareClassId: t.operation.shareClassId,
      type: t.operation.type,
      unitsScaled: t.operation.unitsScaled,
      amount: t.operation.amount,
      valueDate: t.operation.valueDate,
      byFirm: preparedByFirm,
    })
    .from(t.operation)
    .leftJoin(t.redemptionRequest, eq(t.redemptionRequest.operationId, t.operation.id))
    .where(
      and(
        inArray(t.operation.holderId, holderIds),
        inArray(t.operation.shareClassId, classIds),
        lte(t.operation.valueDate, end),
      ),
    )
  const navs = await db
    .select({ shareClassId: t.nav.shareClassId, date: t.nav.date, value: t.nav.value })
    .from(t.nav)
    .where(and(inArray(t.nav.shareClassId, classIds), lte(t.nav.date, end)))
  return {
    entitlements,
    rates: rates
      .filter((r) => r.rateBp !== null)
      .map((r) => ({ ...r, rateBp: r.rateBp as number })),
    rules,
    movements,
    navs,
  }
}

/** The lines of a period: one firm's, or every firm's on `classIds` (BO-84's run). */
export async function ledgerLines(
  db: Database | Tx,
  q: { start: string; end: string; firmId?: string; classIds?: readonly string[] },
): Promise<Line[]> {
  const ledger = await ledgerOf(db, q)
  if (!ledger) return []
  return retroLines({ start: q.start, end: q.end, ...ledger }).filter(
    (l) => !q.firmId || l.adviserFirmId === q.firmId,
  )
}

export const statementRow = (
  s: typeof t.retroStatement.$inferSelect,
  agreementStart: string | null,
) => ({
  id: s.id,
  number: s.number,
  period: { start: s.periodStart, end: s.periodEnd, ...quarterOfPeriod(s.periodStart) },
  startsOn:
    agreementStart && agreementStart > s.periodStart && agreementStart <= s.periodEnd
      ? agreementStart
      : null,
  issuedOn: s.issuedOn,
  amountBeforeTax: s.amountBeforeTax,
  status: s.status,
  holdReasons: s.holdReasons,
  paidOn: s.paidOn,
})

/**
 * The agreement in force today (Paris), else the next to take effect, else the latest one: once a
 * version is signed to follow another, both are in force and their dates say which runs.
 */
export async function termsOf(db: Database | Tx, firmId: string, day?: string) {
  const today = day ? sql`${day}::date` : sql`(now() AT TIME ZONE 'Europe/Paris')::date`
  const [terms] = await db
    .select()
    .from(t.distributionTerms)
    .where(eq(t.distributionTerms.adviserFirmId, firmId))
    .orderBy(
      sql`(${t.distributionTerms.status} = 'in_force' AND ${t.distributionTerms.startsOn} <= ${today} AND (${t.distributionTerms.endsOn} IS NULL OR ${t.distributionTerms.endsOn} >= ${today})) DESC`,
      // The next to take effect, then the latest.
      sql`CASE WHEN ${t.distributionTerms.status} = 'in_force' AND ${t.distributionTerms.startsOn} > ${today} THEN ${t.distributionTerms.startsOn} END ASC NULLS LAST`,
      desc(t.distributionTerms.version),
    )
    .limit(1)
  if (!terms) return null
  // The agreement's first day: its first signed version's, never the version of the day's (a
  // version that follows another starts mid-agreement; step 3c). A statement's period is cut by
  // this day, not by an amendment's.
  const [first] = await db
    .select({ day: sql<string>`min(${t.distributionTerms.startsOn})` })
    .from(t.distributionTerms)
    .where(
      and(eq(t.distributionTerms.adviserFirmId, firmId), ne(t.distributionTerms.status, 'draft')),
    )
  return { ...terms, firstDay: first?.day ?? terms.startsOn }
}

/** `GET /v1/partner/firm/remuneration` (PAR-52). */
export async function getRemuneration(
  db: Database,
  rights: Rights,
  firmId?: string | null,
  now = new Date(),
): Promise<Outcome<RemunerationView>> {
  const head = headOf(rights, firmId)
  if (!head.ok) return head
  const id = head.value
  const [firm] = await db.select().from(t.organisation).where(eq(t.organisation.id, id))
  if (!firm) return notFound()
  const today = parisDay(now)
  const year = Number(today.slice(0, 4))
  const terms = await termsOf(db, id)
  const rows = await db
    .select()
    .from(t.retroStatement)
    .where(eq(t.retroStatement.adviserFirmId, id))
    .orderBy(desc(t.retroStatement.periodStart))
  const statements = await Promise.all(
    rows.map(async (s) => ({
      ...statementRow(s, terms?.firstDay ?? null),
      refusedAt: (await invoiceRefusal(db, s))?.at ?? null,
    })),
  )
  const paid = rows.filter((s) => s.status === 'paid' && s.paidOn?.startsWith(String(year)))
  // The current quarter so far: from its first day, or the agreement's, to today.
  const quarter = quarterOf(today)
  const lines = await shownLines(db, await firmLines(db, id, quarter.start, today))
  const assets = await assetRows(db, lines)
  // Entry fees of the year: the firm's advised orders whose units were issued in the year.
  const fees = await db
    .select({ amount: t.subscription.amount, feeBp: t.subscription.entryFeeBp })
    .from(t.subscription)
    .innerJoin(
      t.operation,
      and(eq(t.operation.subscriptionId, t.subscription.id), eq(t.operation.type, 'subscription')),
    )
    .where(
      and(
        eq(t.subscription.adviserFirmId, id),
        eq(t.subscription.channel, 'advised'),
        gte(t.operation.valueDate, `${year}-01-01`),
        lte(t.operation.valueDate, today),
        visibleSubscription(t.subscription.id),
      ),
    )
  const charged = fees.filter((f) => (f.feeBp ?? 0) > 0)
  const held = rows.find((s) => s.holdReasons.includes('attestation_missing'))
  return ok({
    firm: { id, name: firm.legalName },
    agreement: terms ? { startsOn: terms.firstDay, status: terms.status } : null,
    bankToConfirm:
      firm.billingIban && !firm.billingIbanVerifiedOn
        ? { changedOn: firm.billingIbanChangedOn }
        : null,
    current: {
      start: terms && terms.firstDay > quarter.start ? terms.firstDay : quarter.start,
      end: today,
      amount: lines.reduce((s, l) => s + l.amount, 0),
    },
    // Statements are issued on the 15th of the month after their quarter (hypothesis 2).
    nextStatement: {
      period: { year: quarter.year, q: quarter.q },
      issuedOn: `${quarter.q === 4 ? quarter.year + 1 : quarter.year}-${String(
        quarter.q === 4 ? 1 : quarter.q * 3 + 1,
      ).padStart(2, '0')}-15`,
    },
    paidThisYear: {
      year,
      amount: paid.reduce((s, p) => s + p.amountBeforeTax, 0),
      quarters: paid.map((p) => quarterOfPeriod(p.periodStart)).sort((a, b) => a.q - b.q),
    },
    entryFees: {
      year,
      amount: charged.reduce(
        (s, f) => s + Math.round(((f.amount ?? 0) * (f.feeBp ?? 0)) / 10_000),
        0,
      ),
      count: charged.length,
    },
    waiting: {
      attestation: held ? { year: Number(held.periodStart.slice(0, 4)) } : null,
      invoices: rows
        .filter((s) => s.status === 'issued')
        .map((s) => ({ statementId: s.id, period: quarterOfPeriod(s.periodStart) })),
    },
    statements,
    assets,
  })
}

/**
 * Of a period's lines, those on holders the visitor sees: the guided journeys' display filter
 * (`docs/adr/2026-12-07-guided-journeys.md`), so that the estimate of the quarter and its assets
 * never count another visitor's client, whom the firm's lists and its « Encours » leave out. A
 * statement, a record, is never filtered.
 */
async function shownLines(db: Database | Tx, lines: Line[]): Promise<Line[]> {
  const seen = seenNow()
  if (seen.others || lines.length === 0) return lines
  const marks = await db
    .select({ id: t.holder.id, visitorId: t.holder.visitorId })
    .from(t.holder)
    .where(inArray(t.holder.id, [...new Set(lines.map((l) => l.holderId))]))
  const hidden = new Set(marks.filter((m) => !shownTo(seen, m.visitorId)).map((m) => m.id))
  return lines.filter((l) => !hidden.has(l.holderId))
}

/** The lines summed by class, with each fund's name and the class's published rule. */
async function assetRows(db: Database | Tx, lines: Line[]): Promise<AssetRow[]> {
  const classIds = [...new Set(lines.map((l) => l.shareClassId))]
  if (classIds.length === 0) return []
  const classes = await db
    .select({
      id: t.shareClass.id,
      code: t.shareClass.code,
      fundName: t.fund.name,
      fundShortName: t.fund.shortName,
      rule: t.shareClassRetroRule,
    })
    .from(t.shareClass)
    .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
    .innerJoin(t.shareClassRetroRule, eq(t.shareClassRetroRule.shareClassId, t.shareClass.id))
    .where(inArray(t.shareClass.id, classIds))
  return classes
    .map((c) => {
      const of = lines.filter((l) => l.shareClassId === c.id)
      return {
        shareClassId: c.id,
        fundName: c.fundName,
        fundShortName: c.fundShortName,
        classCode: c.code,
        rule: ruleView(c.rule),
        navDate: of.find((l) => l.navDate)?.navDate ?? null,
        baseAmount: of.reduce((s, l) => s + l.baseAmount, 0),
        rateBp: of[0]?.rateBp ?? 0,
        amount: of.reduce((s, l) => s + l.amount, 0),
      }
    })
    .sort((a, b) => b.amount - a.amount)
}

const ruleView = (r: typeof t.shareClassRetroRule.$inferSelect): ClassRuleView => ({
  base: r.base,
  feeBp: r.feeBp,
  maxBp: r.maxBp,
  isMaximum: r.isMaximum,
  pureRegisteredBp: r.pureRegisteredBp,
  validUntil: r.validUntil,
})

export type StatementLineView = {
  holderId: string
  /** The client: the holder in its own name, or the owner of the company that holds. */
  name: string
  /** The company the client holds through (« Via Santerre Participations SAS »), if any. */
  via: string | null
  /** Its units came with a change of firm during the period (« Au cabinet depuis le … »). */
  since: string | null
  baseAmount: number
  rateBp: number
  days: number
  amount: number
}

export type StatementView = StatementRow & {
  firm: { id: string; name: string }
  /** The period's days, to tell a line counted for fewer. */
  periodDays: number
  groups: {
    shareClassId: string
    fundName: string
    fundShortName: string
    classCode: string
    base: RetroBaseKind
    navValue: string | null
    navDate: string | null
    rateBp: number
    /** The fund's management fee the rate is a share of (BO-84 « frais de gestion 1,80 % »). */
    feeBp: number
    subtotal: number
    lines: StatementLineView[]
  }[]
  lineCount: number
  vatBp: number
  vat: number
  amountWithTax: number
  invoice: {
    number: string
    issuer: 'onevest' | 'firm'
    /** The agreement's: 1vest bills itself in the firm's name, or the firm bills 1vest. */
    mode: 'self_billing' | 'firm_invoice' | null
    documentId: string | null
    receivedAt: Date | null
    receivedBy: string | null
  }
  approvedAt: Date | null
  /**
   * « Facture refusée » (D2 v153): 1vest refused the invoice the firm deposited, and the statement
   * waits for another; the refused invoice's number and document, and the reason. Null otherwise.
   */
  refusal: {
    at: Date
    reason: string
    number: string | null
    documentId: string | null
    /** Who deposited the refused invoice, and when (D2 v153 state 2). */
    depositedAt: Date | null
    depositedBy: string | null
  } | null
  payment: {
    /** The account's last four characters only. */
    ibanEnd: string | null
    country: string | null
    verifiedOn: string | null
    vatRegime: 'standard' | 'franchise' | null
    /** When 1vest refused the current account, until another is given (D2 v152). */
    refusedAt: Date | null
  }
}

/** `GET /v1/partner/firm/statements/{id}` (PAR-53): its head's firm's own. */
export async function getStatement(
  db: Database,
  rights: Rights,
  id: string,
): Promise<Outcome<StatementView>> {
  const [s] = await db.select().from(t.retroStatement).where(eq(t.retroStatement.id, id))
  if (!s) return notFound()
  // Another firm's statement is not shown to exist.
  if (
    rights.audience !== 'partner' ||
    !rights.firms.some((f) => f.adviserFirmId === s.adviserFirmId)
  )
    return notFound()
  const head = headOf(rights, s.adviserFirmId)
  if (!head.ok) return head
  return statementView(db, s)
}

/** A statement as PAR-53 draws it, for its firm head and for 1vest's staff (BO-84). */
export async function statementView(
  db: Database,
  s: typeof t.retroStatement.$inferSelect,
): Promise<Outcome<StatementView>> {
  const [firm] = await db
    .select()
    .from(t.organisation)
    .where(eq(t.organisation.id, s.adviserFirmId))
  if (!firm) return notFound()
  const terms = await termsOf(db, s.adviserFirmId)
  const lines = await db
    .select({
      line: t.retroLine,
      fundName: t.fund.name,
      fundShortName: t.fund.shortName,
      classCode: t.shareClass.code,
      holderType: t.holder.type,
      firstNames: t.person.firstNames,
      lastName: t.person.lastName,
      legalName: t.organisation.legalName,
      legalForm: t.organisation.legalForm,
    })
    .from(t.retroLine)
    .innerJoin(t.shareClass, eq(t.shareClass.id, t.retroLine.shareClassId))
    .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
    .innerJoin(t.holder, eq(t.holder.id, t.retroLine.holderId))
    .leftJoin(t.person, eq(t.person.id, t.holder.personId))
    .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.retroLine.statementId, s.id))
  // The units a change of firm brought during the period count from that day; one from the
  // period's first day holds the whole period and shows no « depuis ».
  const changes = await db
    .select({
      holderId: t.distributionAttribution.holderId,
      shareClassId: t.distributionAttribution.shareClassId,
      startsOn: t.distributionAttribution.startsOn,
    })
    .from(t.distributionAttribution)
    .where(
      and(
        eq(t.distributionAttribution.adviserFirmId, s.adviserFirmId),
        inArray(t.distributionAttribution.reason, ['adviser_change', 'transfer']),
        gt(t.distributionAttribution.startsOn, s.periodStart),
        lte(t.distributionAttribution.startsOn, s.periodEnd),
      ),
    )
  const owners = new Map<string, Person | null>()
  const named: { row: (typeof lines)[number]; person: Person | null; via: string | null }[] = []
  for (const row of lines) {
    let person: Person | null = null
    let via: string | null = null
    if (row.holderType === 'person')
      person = { firstNames: row.firstNames ?? '', lastName: row.lastName ?? '' }
    else {
      via = [row.legalName, row.legalForm].filter(Boolean).join(' ')
      if (!owners.has(row.line.holderId))
        owners.set(row.line.holderId, await ownerOf(db, row.line.holderId))
      person = owners.get(row.line.holderId) ?? null
    }
    named.push({ row, person, via })
  }
  // D2 v147 (j, k): groups by full fund name then class, lines by last then first name, own
  // name before companies, accents ignored; a company without a known owner by its own name.
  const byName = (a: string, b: string) => a.localeCompare(b, 'fr', { sensitivity: 'base' })
  const sortKey = (n: (typeof named)[number]) => [
    n.person?.lastName ?? n.via ?? '',
    n.person?.firstNames ?? '',
  ]
  named.sort(
    (x, y) =>
      byName(x.row.fundName, y.row.fundName) ||
      byName(x.row.classCode, y.row.classCode) ||
      byName(sortKey(x)[0] as string, sortKey(y)[0] as string) ||
      byName(sortKey(x)[1] as string, sortKey(y)[1] as string) ||
      // The same client: in their own name first, then their companies (D2 v147, j).
      Number(x.via !== null) - Number(y.via !== null) ||
      byName(x.via ?? '', y.via ?? ''),
  )
  const groups: StatementView['groups'] = []
  for (const { row, person, via } of named) {
    const l = row.line
    const name = person ? `${person.firstNames} ${person.lastName}`.trim() : (via ?? '')
    let group = groups.find((g) => g.shareClassId === l.shareClassId)
    if (!group) {
      group = {
        shareClassId: l.shareClassId,
        fundName: row.fundName,
        fundShortName: row.fundShortName,
        classCode: row.classCode,
        base: l.base,
        navValue: l.navValue,
        navDate: l.navDate,
        rateBp: l.rateBp,
        feeBp: l.feeBp,
        subtotal: 0,
        lines: [],
      }
      groups.push(group)
    }
    group.subtotal += l.amount
    group.lines.push({
      holderId: l.holderId,
      name,
      via,
      since:
        changes.find((c) => c.holderId === l.holderId && c.shareClassId === l.shareClassId)
          ?.startsOn ?? null,
      baseAmount: l.baseAmount,
      rateBp: l.rateBp,
      days: l.days,
      amount: l.amount,
    })
  }
  const [receiver] = s.invoiceReceivedBy
    ? await db
        .select({ name: t.appUser.displayName })
        .from(t.appUser)
        .where(eq(t.appUser.id, s.invoiceReceivedBy))
    : []
  const iban = firm.billingIban?.replace(/\s+/g, '') ?? null
  const periodStart = terms && terms.firstDay > s.periodStart ? terms.firstDay : s.periodStart
  return ok({
    ...statementRow(s, terms?.firstDay ?? null),
    firm: { id: firm.id, name: firm.legalName },
    periodDays: daysBetween(periodStart, s.periodEnd),
    groups,
    lineCount: lines.length,
    vatBp: s.vatBp,
    vat: s.vat,
    amountWithTax: s.amountWithTax,
    invoice: {
      number: s.invoiceNumber,
      issuer: s.invoiceIssuer,
      mode: terms?.invoicingMode ?? null,
      documentId: s.invoiceDocumentId,
      receivedAt: s.invoiceReceivedAt,
      receivedBy: receiver?.name ?? null,
    },
    approvedAt: s.approvedAt,
    refusal: await invoiceRefusal(db, s),
    payment: {
      ibanEnd: iban ? iban.slice(-4) : null,
      country: iban ? iban.slice(0, 4) : null,
      verifiedOn: firm.billingIbanVerifiedOn,
      vatRegime: (firm.vatRegime as 'standard' | 'franchise' | null) ?? null,
      // « Refusé » (D2 v152 PAR-60 · Facturation, état 6): 1vest refused the current account.
      refusedAt: iban ? ((await accountRefusal(db, s.adviserFirmId))?.at ?? null) : null,
    },
  })
}

type Person = { firstNames: string; lastName: string }

/** The first beneficial owner the company's current file names, whoever entered it. */
async function ownerOf(db: Database, holderId: string): Promise<Person | null> {
  const [block] = await db
    .select({ data: t.fileBlock.data })
    .from(t.fileBlock)
    .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
    .where(
      and(
        eq(t.investorFile.holderId, holderId),
        eq(t.investorFile.isCurrent, 'yes'),
        eq(t.fileBlock.kind, 'beneficial_owners'),
      ),
    )
    .orderBy(desc(t.fileBlock.version))
    .limit(1)
  const owners = (block?.data as { owners?: unknown } | undefined)?.owners
  const first = Array.isArray(owners)
    ? owners.find(
        (o): o is { personId: string } =>
          typeof o === 'object' &&
          o !== null &&
          typeof (o as { personId?: unknown }).personId === 'string',
      )
    : undefined
  if (!first) return null
  const [p] = await db
    .select({ firstNames: t.person.firstNames, lastName: t.person.lastName })
    .from(t.person)
    .where(eq(t.person.id, first.personId))
  return p ?? null
}

/**
 * A spreadsheet cell: quoted when it holds a separator (either), a quote or a line break; a text that a
 * spreadsheet would read as a formula (`=`, `+`, `-`, `@`, tab, carriage return) is kept as text.
 */
export const sheetCell = (v: string) => {
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v
  // A comma too, but in a French figure (« 0,81 »): a spreadsheet that splits on commas (en-US)
  // must not cut a name in two and run its second half.
  const quote = /[";\r\n]/.test(safe) || (safe.includes(',') && !/^-?\d+,\d+$/.test(safe))
  return quote ? `"${safe.replaceAll('"', '""')}"` : safe
}

/**
 * Who reads a statement's files: its firm head (`getStatement`), or the retrocession staff
 * (BO-84, `getStaffStatement`), each under its own rights.
 */
export type StatementRead = (
  db: Database,
  rights: Rights,
  id: string,
) => Promise<Outcome<StatementView>>

/**
 * « Tableur » (PAR-53): the statement's lines as CSV, by fund and class, then by client, in the
 * reader's language (`?locale=en`); French figures take a decimal comma.
 */
export async function statementSheet(
  db: Database,
  rights: Rights,
  id: string,
  locale: Locale = 'fr',
  read: StatementRead = getStatement,
): Promise<Outcome<{ fileName: string; csv: string }>> {
  const view = await read(db, rights, id)
  if (!view.ok) return view
  const s = view.value
  const decimal = (n: string) => (locale === 'fr' ? n.replace('.', ',') : n)
  const euros = (minor: number) => decimal((minor / 100).toFixed(2))
  const header = ['fund', 'class', 'client', 'via', 'base', 'rate', 'days', 'amount'] as const
  const rows = [
    header.map((k) => text(`partner.pay.sheet.${k}`, locale)),
    ...s.groups.flatMap((g) =>
      g.lines.map((l) => [
        g.fundName,
        g.classCode,
        l.name,
        l.via ?? '',
        euros(l.baseAmount),
        decimal((l.rateBp / 100).toFixed(2)),
        String(l.days),
        euros(l.amount),
      ]),
    ),
  ]
  return ok({
    fileName: `${s.number}.csv`,
    csv: `${rows.map((r) => r.map(sheetCell).join(';')).join('\r\n')}\r\n`,
  })
}

/**
 * PAR-53 « Voir le relevé » and « Voir la facture » (D2 v147 `PAR-53-releve`, `PAR-53-facture`):
 * the statement or its self-billed invoice as a PDF, under the rights of `getStatement`. A firm
 * that deposits its own invoice reads that one, not 1vest's draft.
 */
export async function statementPdf(
  db: Database,
  rights: Rights,
  id: string,
  kind: 'statement' | 'invoice',
  locale: Locale = 'fr',
  read: StatementRead = getStatement,
): Promise<Outcome<{ fileName: string; bytes: Uint8Array }>> {
  const view = await read(db, rights, id)
  if (!view.ok) return view
  const v = view.value
  if (kind === 'invoice' && v.invoice.issuer !== 'onevest') return notFound()
  const [firm] = await db.select().from(t.organisation).where(eq(t.organisation.id, v.firm.id))
  if (!firm) return notFound()
  const rules = await db
    .select({
      shareClassId: t.shareClassRetroRule.shareClassId,
      lockUpUntil: t.shareClassRetroRule.lockUpUntil,
    })
    .from(t.shareClassRetroRule)
    .where(
      inArray(
        t.shareClassRetroRule.shareClassId,
        v.groups.map((g) => g.shareClassId),
      ),
    )
  const facts: StatementFacts = {
    locale,
    view: v,
    firm: firmPartyOf(firm),
    lockUpUntil: Object.fromEntries(rules.map((r) => [r.shareClassId, r.lockUpUntil])),
  }
  const { bytes } = await renderPdf(
    kind === 'statement' ? statementDocument(facts) : invoiceDocument(facts),
  )
  return ok({ fileName: pdfFileName(v, kind, locale), bytes })
}

/**
 * `POST …/firm/statements/{id}/actions/validate-invoice` (PAR-53 « Valider la facture »): the
 * firm head accepts in one click the invoice 1vest drew up in the firm's name (hypothesis 4).
 * The statement keeps waiting for what it waits for (its `hold_reason`): 1vest approves it
 * once nothing holds it.
 */
export async function validateInvoice(
  db: Database,
  w: Writer,
  id: string,
): Promise<Outcome<StatementRow>> {
  const [found] = await db.select().from(t.retroStatement).where(eq(t.retroStatement.id, id))
  if (!found || !w.rights.firms.some((f) => f.adviserFirmId === found.adviserFirmId))
    return notFound()
  const head = headOf(w.rights, found.adviserFirmId)
  if (!head.ok) return head
  return atomically(db, async (tx) => {
    const [s] = await tx
      .select()
      .from(t.retroStatement)
      .where(eq(t.retroStatement.id, id))
      .for('update')
    if (!s) return notFound()
    if (s.status !== 'issued') return wrongStatus(s.status)
    // Only the invoice 1vest draws up in the firm's name under a self-billing mandate is
    // validated here; a firm that deposits its own invoice, or whose VAT regime is unknown, has
    // nothing to validate (D2 v147, g and h).
    const terms = await termsOf(tx, s.adviserFirmId)
    if (s.invoiceIssuer !== 'onevest' || terms?.invoicingMode !== 'self_billing')
      return gateClosed('firm_invoice')
    const [firm] = await tx
      .select({ vatRegime: t.organisation.vatRegime })
      .from(t.organisation)
      .where(eq(t.organisation.id, s.adviserFirmId))
    if (!firm?.vatRegime) return gateClosed('billing_missing')
    const [updated] = await tx
      .update(t.retroStatement)
      .set({
        status: 'invoice_received',
        invoiceReceivedAt: w.now,
        invoiceReceivedBy: w.rights.userId,
        updatedAt: w.now,
      })
      .where(eq(t.retroStatement.id, id))
      .returning()
    await record(tx, w, {
      subjectType: 'retro_statement',
      subjectId: id,
      action: 'retro_statement.invoice_validated',
      before: { status: s.status },
      after: { status: 'invoice_received', invoiceNumber: s.invoiceNumber },
    })
    return ok(statementRow(updated as typeof s, terms?.firstDay ?? null))
  })
}
