import { and, asc, eq, inArray, isNull, lte, sql } from 'drizzle-orm'
import type { Rights } from '../access/authorize'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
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
import { notify, record, type Tx, type Writer } from '../write'
import { resolvedTransfers } from './attributions'
import {
  ratesAboveMax as above,
  daysBetween,
  type Entitlement,
  heldOn,
  type Line,
  quarterOf,
  type RetroBaseKind,
  retroLines,
  vatOf,
} from './compute'
import { type HoldReason, type Ledger, ledgerOf, preparedByFirm } from './service'

/**
 * BO-84 « Lancer un trimestre », steps 1 to 3 (back-office PRD, BO-84; foundations 4.5 and 6.7;
 * D3 v145 `BO-84-apercu`): choose a quarter and the funds, preview the totals by firm with the
 * anomalies, then issue one statement per firm and tell its head that it is available, with no
 * amount. Built like the centralisation run: the preview is computed as the issue computes it and
 * writes nothing; the issue writes the run, its statements, its lines, their timeline and the
 * notices in one transaction (rule 7), and is not undone in the application. The statements it
 * issues then follow steps 4 and 5 (`backoffice.ts`) unchanged.
 */

/** A run's period is a calendar quarter (foundations 4.5: statements by quarter). */
export type RunPeriod = { start: string; end: string; year: number; q: number; days: number }

export type RunFund = { id: string; name: string; shortName: string }

export type RunChoices = {
  /** The quarters from the first entitlement to today's, newest first. */
  quarters: (RunPeriod & { state: 'open' | 'issued' | 'not_ended' | 'not_next' })[]
  /** The funds whose classes carry a retrocession rule. */
  funds: RunFund[]
}

/** What holds a firm's statement, and the facts its anomaly prints. */
export type RunFirm = {
  id: string
  name: string
  lines: number
  /** Minor units, before tax. */
  amount: number
  /** In D2's order (v147): attestation, bank details, agreement, registration. */
  holdReasons: HoldReason[]
  /** The account changed on that day and 1vest has not checked it; none when there is none. */
  billing: { changedOn: string | null; missing: boolean } | null
  /** The agreement, when it is not in force on the period's last day. */
  agreement: {
    status: 'draft' | 'in_force' | 'suspended' | 'ended' | null
    endsOn: string | null
  } | null
}

/**
 * Units that no firm carries though they came from no direct order (BO-84 « Unités sans
 * cabinet »; BO-85 « transfers waiting for an attribution »): an advised order whose units no
 * attribution names, or units brought by a transfer no attribution names. A direct client's own
 * units, shown to a firm or not, are never here (foundations 4.5, point 1).
 */
export type WithoutFirm = {
  holderId: string
  name: string
  shareClassId: string
  fundShortName: string
  classCode: string
  unitsScaled: number
  /** What its holder's firm would earn on them over the period; null without a firm or rate. */
  amount: number | null
}

/** A holding two firms shared during the period: a change of firm (D3 `BO-84-apercu`). */
export type SharedHolding = {
  holderId: string
  name: string
  shareClassId: string
  fundShortName: string
  classCode: string
  /** The firm the units left, then the one they joined, with the day of the change. */
  firms: { id: string; name: string; days: number }[]
  changedOn: string | null
}

export type RunPreview = {
  period: RunPeriod
  funds: RunFund[]
  totals: {
    firms: number
    lines: number
    amount: number
    /** « En attente à l'émission »: the statements a reason will hold once issued. */
    held: { amount: number; count: number }
  }
  firms: RunFirm[]
  withoutFirm: WithoutFirm[]
  /** Agreement rates above the class's maximum: none can be stored (migration 0026's triggers). */
  ratesAboveMax: {
    firmId: string
    firmName: string
    shareClassId: string
    rateBp: number
    capBp: number
  }[]
  shared: SharedHolding[]
  /** Each class's base, as the note under the table says it. */
  bases: {
    shareClassId: string
    fundName: string
    fundShortName: string
    classCode: string
    base: RetroBaseKind
    navDate: string | null
  }[]
}

export type RunInput = { start?: unknown; end?: unknown; fundIds?: unknown }

const DAY = /^\d{4}-\d{2}-\d{2}$/

async function mayRun(db: Database | Tx, rights: Rights) {
  const decision = await authorize(db, rights, 'retrocession.run', { kind: 'house' })
  return decision.allowed ? null : decision.status === 404 ? notFound() : forbidden()
}

const periodOf = (start: string): RunPeriod => {
  const q = quarterOf(start)
  return { start: q.start, end: q.end, year: q.year, q: q.q, days: daysBetween(q.start, q.end) }
}

/** The funds whose classes carry a rule, and those classes. */
async function ruledFunds(db: Database | Tx) {
  const rows = await db
    .select({
      fundId: t.fund.id,
      name: t.fund.name,
      shortName: t.fund.shortName,
      shareClassId: t.shareClassRetroRule.shareClassId,
    })
    .from(t.shareClassRetroRule)
    .innerJoin(t.shareClass, eq(t.shareClass.id, t.shareClassRetroRule.shareClassId))
    .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
    .orderBy(asc(t.fund.name))
  const funds = new Map<string, RunFund & { classIds: string[] }>()
  for (const r of rows) {
    const f = funds.get(r.fundId) ?? {
      id: r.fundId,
      name: r.name,
      shortName: r.shortName,
      classIds: [],
    }
    f.classIds.push(r.shareClassId)
    funds.set(r.fundId, f)
  }
  return [...funds.values()]
}

async function issuedPeriods(db: Database | Tx) {
  const rows = await db
    .select({ start: t.retroRun.periodStart })
    .from(t.retroRun)
    .where(eq(t.retroRun.status, 'issued'))
  return new Set(rows.map((r) => r.start))
}

/**
 * `GET /v1/backoffice/retro-runs/choices` (step 1 « Choisir »): the quarters, from the first
 * entitlement's to today's, each open, issued or not ended yet, and the funds a run computes.
 * Quarters run in order (D3 v145 names the next quarter after the last run as the one to launch):
 * none before the last one issued is listed, and of the quarters ended and not run, only the
 * oldest is `open`; the later ones wait for it (`not_next`).
 */
export async function runChoices(
  db: Database,
  rights: Rights,
  now = new Date(),
): Promise<Outcome<RunChoices>> {
  const refused = await mayRun(db, rights)
  if (refused) return refused
  const today = parisDay(now)
  const [first] = await db
    .select({ day: sql<string | null>`min(${t.distributionAttribution.startsOn})::text` })
    .from(t.distributionAttribution)
  const issued = await issuedPeriods(db)
  const quarters: RunChoices['quarters'] = []
  const last = [...issued].sort().at(-1)
  const earliest = first?.day && first.day <= today ? first.day : today
  const from = last && last > earliest ? last : earliest
  for (let p = periodOf(today); p.end >= from; p = periodOf(dayBefore(p.start))) {
    quarters.push({
      ...p,
      state: issued.has(p.start) ? 'issued' : p.end >= today ? 'not_ended' : 'open',
    })
  }
  // Newest first: every open quarter but the last listed (the oldest) waits for it.
  const oldest = [...quarters].reverse().find((q) => q.state === 'open')
  for (const q of quarters) if (q.state === 'open' && q !== oldest) q.state = 'not_next'
  const funds = (await ruledFunds(db)).map(({ classIds: _c, ...f }) => f)
  return ok({ quarters, funds })
}

const dayAfter = (d: string) =>
  new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)
const dayBefore = (d: string) =>
  new Date(Date.parse(`${d}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10)

/** The input of a preview or an issue, checked: a quarter ended and not run, and its funds. */
async function checked(
  db: Database | Tx,
  input: RunInput,
  now: Date,
): Promise<Outcome<{ period: RunPeriod; funds: (RunFund & { classIds: string[] })[] }>> {
  const start = typeof input.start === 'string' ? input.start : ''
  const end = typeof input.end === 'string' ? input.end : ''
  if (!DAY.test(start) || Number.isNaN(Date.parse(start))) return invalid({ start: 'invalid' })
  const period = periodOf(start)
  if (period.start !== start) return invalid({ start: 'not_a_quarter' })
  if (end && end !== period.end) return invalid({ end: 'not_a_quarter' })
  const asked = Array.isArray(input.fundIds)
    ? input.fundIds.filter((x): x is string => typeof x === 'string')
    : typeof input.fundIds === 'string'
      ? input.fundIds.split(',').filter(Boolean)
      : []
  if (asked.length === 0) return invalid({ fundIds: 'required' })
  const all = await ruledFunds(db)
  const funds = all.filter((f) => asked.includes(f.id))
  if (funds.length !== new Set(asked).size) return invalid({ fundIds: 'unknown' })
  // A quarter is launched once it has ended (D3 v145: « se lance après le 31/12/2026 »).
  if (period.end >= parisDay(now)) return gateClosed('not_ended')
  const issued = await issuedPeriods(db)
  if (issued.has(period.start)) return wrongStatus('issued')
  // Quarters run in order: none before the last one issued, none past the next one.
  if ([...issued].some((s) => s > period.start)) return gateClosed('not_next')
  const last = [...issued].sort().at(-1)
  const [first] = await db
    .select({ day: sql<string | null>`min(${t.distributionAttribution.startsOn})::text` })
    .from(t.distributionAttribution)
  const next = last
    ? periodOf(dayAfter(periodOf(last).end))
    : first?.day
      ? periodOf(first.day)
      : period
  if (period.start > next.start) return gateClosed('not_next')
  // A run covers every fund with a rule: a period is issued once, so a fund left out would never
  // be (owner, 01/12, #438: a quarter is launched for every fund at once).
  if (funds.length !== all.length) return gateClosed('all_funds')
  return ok({ period, funds })
}

type HolderName = { name: string }

async function holderNames(db: Database | Tx, ids: readonly string[]) {
  const names = new Map<string, HolderName>()
  if (ids.length === 0) return names
  const rows = await db
    .select({
      id: t.holder.id,
      firstNames: t.person.firstNames,
      lastName: t.person.lastName,
      legalName: t.organisation.legalName,
    })
    .from(t.holder)
    .leftJoin(t.person, eq(t.person.id, t.holder.personId))
    .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(inArray(t.holder.id, [...ids]))
  for (const r of rows)
    names.set(r.id, {
      name: r.lastName ? `${r.firstNames ?? ''} ${r.lastName}`.trim() : (r.legalName ?? ''),
    })
  return names
}

async function classFacts(db: Database | Tx, classIds: readonly string[]) {
  const rows =
    classIds.length === 0
      ? []
      : await db
          .select({
            id: t.shareClass.id,
            code: t.shareClass.code,
            fundName: t.fund.name,
            fundShortName: t.fund.shortName,
          })
          .from(t.shareClass)
          .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
          .where(inArray(t.shareClass.id, [...classIds]))
  return new Map(rows.map((r) => [r.id, r]))
}

/**
 * The units of the run's holdings that no firm carries and that came from no direct order. Each
 * such incoming operation stands as an attribution to the holder's firm (none: no amount), so the
 * computation says what of it is still held on the period's last day, after the redemptions took
 * the direct units first, and what its holder's firm would earn on it.
 */
async function withoutFirm(
  db: Database | Tx,
  period: RunPeriod,
  classIds: readonly string[],
  ledger: Ledger | null,
): Promise<WithoutFirm[]> {
  const ops = await db
    .select({
      id: t.operation.id,
      holderId: t.operation.holderId,
      shareClassId: t.operation.shareClassId,
      type: t.operation.type,
      unitsScaled: t.operation.unitsScaled,
      amount: t.operation.amount,
      valueDate: t.operation.valueDate,
      subscriptionId: t.operation.subscriptionId,
      channel: t.subscription.channel,
      holderFirmId: t.holder.adviserFirmId,
      byFirm: preparedByFirm,
    })
    .from(t.operation)
    .innerJoin(t.holder, eq(t.holder.id, t.operation.holderId))
    .leftJoin(t.subscription, eq(t.subscription.id, t.operation.subscriptionId))
    .leftJoin(t.redemptionRequest, eq(t.redemptionRequest.operationId, t.operation.id))
    .where(
      and(inArray(t.operation.shareClassId, [...classIds]), lte(t.operation.valueDate, period.end)),
    )
  if (ops.length === 0) return []
  const holderIds = [...new Set(ops.map((o) => o.holderId))]
  const attributions = await db
    .select({
      holderId: t.distributionAttribution.holderId,
      shareClassId: t.distributionAttribution.shareClassId,
      adviserFirmId: t.distributionAttribution.adviserFirmId,
      subscriptionId: t.distributionAttribution.subscriptionId,
      unitsScaled: t.distributionAttribution.unitsScaled,
      amount: t.distributionAttribution.amount,
      startsOn: t.distributionAttribution.startsOn,
      endsOn: t.distributionAttribution.endsOn,
    })
    .from(t.distributionAttribution)
    .where(
      and(
        inArray(t.distributionAttribution.holderId, holderIds),
        inArray(t.distributionAttribution.shareClassId, [...classIds]),
        lte(t.distributionAttribution.startsOn, period.end),
      ),
    )
  const rules = ledger?.rules ?? []
  // BO-85 settled them: given to a firm from a later day, or kept with no firm.
  const resolved = await resolvedTransfers(db)
  const missing: (Entitlement & { holderFirmId: string | null })[] = []
  for (const o of ops) {
    if (o.unitsScaled <= 0) continue
    const same = (a: (typeof attributions)[number]) =>
      a.holderId === o.holderId && a.shareClassId === o.shareClassId
    let carried: boolean
    if (o.type === 'subscription') {
      // A direct order's units are the holder's own; an order with no row is read as direct.
      if (!o.subscriptionId || o.channel === 'direct') continue
      carried = attributions.some((a) => same(a) && a.subscriptionId === o.subscriptionId)
    } else if (o.type === 'transfer') {
      // A transfer's row carries its units from its day (`seed/remuneration.ts`, BO-85).
      carried =
        resolved.has(o.id) ||
        attributions.some(
          (a) =>
            same(a) &&
            a.subscriptionId === null &&
            a.startsOn === o.valueDate &&
            a.unitsScaled === o.unitsScaled,
        )
    } else continue
    if (carried) continue
    missing.push({
      holderId: o.holderId,
      shareClassId: o.shareClassId,
      // A placeholder firm when the holder has none: it has no rate, so no amount.
      adviserFirmId: o.holderFirmId ?? `none:${o.holderId}`,
      unitsScaled: o.unitsScaled,
      amount: o.amount,
      startsOn: o.valueDate,
      endsOn: null,
      holderFirmId: o.holderFirmId,
    })
  }
  if (missing.length === 0) return []
  const facts = await classFacts(db, classIds)
  const names = await holderNames(db, [...new Set(missing.map((m) => m.holderId))])
  const movements = ops.map((o) => ({
    holderId: o.holderId,
    shareClassId: o.shareClassId,
    type: o.type,
    unitsScaled: o.unitsScaled,
    amount: o.amount,
    valueDate: o.valueDate,
    byFirm: o.byFirm,
  }))
  const real: Entitlement[] = attributions.map(({ subscriptionId: _s, ...a }) => a)
  const out: WithoutFirm[] = []
  const keys = [...new Set(missing.map((m) => `${m.holderId}|${m.shareClassId}`))]
  for (const key of keys) {
    const [holderId, shareClassId] = key.split('|') as [string, string]
    const mine = missing.filter((m) => m.holderId === holderId && m.shareClassId === shareClassId)
    const all = [
      ...real.filter((a) => a.holderId === holderId && a.shareClassId === shareClassId),
      ...mine,
    ]
    const moves = movements.filter(
      (m) => m.holderId === holderId && m.shareClassId === shareClassId,
    )
    const held = heldOn(all, moves, period.end)
    const units = Math.round(mine.reduce((s, e) => s + (held.get(e)?.units ?? 0), 0))
    if (units <= 0) continue
    const firmId = mine[0]?.holderFirmId ?? null
    let amount: number | null = null
    if (firmId && ledger) {
      const rates = ledger.rates.filter((r) => r.adviserFirmId === firmId)
      const lines = (entitlements: Entitlement[]) =>
        retroLines({
          start: period.start,
          end: period.end,
          entitlements,
          rates,
          rules,
          movements: moves,
          navs: ledger.navs,
        })
          .filter((l) => l.adviserFirmId === firmId)
          .reduce((s, l) => s + l.amount, 0)
      if (rates.some((r) => r.shareClassId === shareClassId)) {
        const without = all.filter((e) => !mine.includes(e as (typeof mine)[number]))
        amount = lines(all) - lines(without)
      }
    }
    const cls = facts.get(shareClassId)
    out.push({
      holderId,
      name: names.get(holderId)?.name ?? '',
      shareClassId,
      fundShortName: cls?.fundShortName ?? '',
      classCode: cls?.code ?? '',
      unitsScaled: units,
      amount,
    })
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }))
}

/** What will hold each firm's statement once issued, read from the firm on that day. */
async function firmsOf(
  db: Database | Tx,
  period: RunPeriod,
  lines: readonly Line[],
): Promise<RunFirm[]> {
  const ids = [...new Set(lines.map((l) => l.adviserFirmId))]
  if (ids.length === 0) return []
  const orgs = await db
    .select({
      id: t.organisation.id,
      name: t.organisation.legalName,
      iban: t.organisation.billingIban,
      changedOn: t.organisation.billingIbanChangedOn,
      verifiedOn: t.organisation.billingIbanVerifiedOn,
    })
    .from(t.organisation)
    .where(inArray(t.organisation.id, ids))
  const terms = await db
    .select()
    .from(t.distributionTerms)
    .where(inArray(t.distributionTerms.adviserFirmId, ids))
  // The yearly attestation of the period's year, sent (a correction keeps the sent one in force).
  const attested = new Set(
    (
      await db
        .select({ firmId: t.qualityAttestation.adviserFirmId })
        .from(t.qualityAttestation)
        .where(
          and(
            inArray(t.qualityAttestation.adviserFirmId, ids),
            eq(t.qualityAttestation.year, period.year),
            inArray(t.qualityAttestation.status, ['sent', 'read', 'replaced']),
          ),
        )
    ).map((r) => r.firmId),
  )
  return orgs
    .map((org): RunFirm => {
      const own = lines.filter((l) => l.adviserFirmId === org.id)
      // The agreement in force, or the latest one (as `termsOf`).
      const agreement =
        terms
          .filter((x) => x.adviserFirmId === org.id)
          .sort(
            (a, b) =>
              Number(b.status === 'in_force') - Number(a.status === 'in_force') ||
              b.version - a.version,
          )[0] ?? null
      // In force on the period's last day, by any version: one ended since, or renewed, counts.
      const inForce = terms.some(
        (x) =>
          x.adviserFirmId === org.id &&
          (x.status === 'in_force' || x.status === 'ended') &&
          x.startsOn <= period.end &&
          (!x.endsOn || x.endsOn >= period.end),
      )
      const billingOk = !!org.iban && !!org.verifiedOn
      const holdReasons: HoldReason[] = []
      if (!attested.has(org.id)) holdReasons.push('attestation_missing')
      if (!billingOk) holdReasons.push('bank_details_unverified')
      if (!inForce) holdReasons.push('agreement_not_in_force')
      return {
        id: org.id,
        name: org.name,
        lines: own.length,
        amount: own.reduce((s, l) => s + l.amount, 0),
        holdReasons,
        billing: billingOk ? null : { changedOn: org.changedOn, missing: !org.iban },
        agreement: inForce
          ? null
          : { status: agreement?.status ?? null, endsOn: agreement?.endsOn ?? null },
      }
    })
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, 'fr'))
}

/** The run as both the preview and the issue compute it. */
async function compute(
  db: Database | Tx,
  period: RunPeriod,
  funds: (RunFund & { classIds: string[] })[],
): Promise<{ preview: RunPreview; lines: Line[] }> {
  const classIds = funds.flatMap((f) => f.classIds)
  const ledger = await ledgerOf(db, { start: period.start, end: period.end, classIds })
  const lines = ledger
    ? retroLines({ start: period.start, end: period.end, ...ledger }).filter((l) => l.amount > 0)
    : []
  const firms = await firmsOf(db, period, lines)
  const facts = await classFacts(db, classIds)
  const names = await holderNames(db, [...new Set(lines.map((l) => l.holderId))])
  // Two firms on one holding during the period: a change of firm, the quarter split.
  const shared: SharedHolding[] = []
  const byHolding = new Map<string, Line[]>()
  for (const l of lines) {
    const key = `${l.holderId}|${l.shareClassId}`
    byHolding.set(key, [...(byHolding.get(key) ?? []), l])
  }
  for (const [key, own] of byHolding) {
    if (own.length < 2) continue
    const [holderId, shareClassId] = key.split('|') as [string, string]
    const mine = (ledger?.entitlements ?? []).filter(
      (e) => e.holderId === holderId && e.shareClassId === shareClassId,
    )
    // The firm the holder left first, then the one it joined (D3 v145: Lormel, then Hélianthe).
    const since = (firmId: string) =>
      mine
        .filter((e) => e.adviserFirmId === firmId)
        .map((e) => e.startsOn)
        .sort()[0] ?? ''
    own.sort((a, b) => since(a.adviserFirmId).localeCompare(since(b.adviserFirmId)))
    const starts = mine
      .map((e) => e.startsOn)
      .filter((d) => d > period.start && d <= period.end)
      .sort()
    const cls = facts.get(shareClassId)
    shared.push({
      holderId,
      name: names.get(holderId)?.name ?? '',
      shareClassId,
      fundShortName: cls?.fundShortName ?? '',
      classCode: cls?.code ?? '',
      firms: own.map((l) => ({
        id: l.adviserFirmId,
        name: firms.find((f) => f.id === l.adviserFirmId)?.name ?? '',
        days: l.days,
      })),
      changedOn: starts.at(-1) ?? null,
    })
  }
  shared.sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }))
  // A rate above the class's maximum: the triggers refuse one, and the run still checks it.
  const ratesAboveMax: RunPreview['ratesAboveMax'] = above(
    ledger?.rates ?? [],
    ledger?.rules ?? [],
    period,
  ).map((r) => ({
    firmId: r.adviserFirmId,
    firmName: firms.find((f) => f.id === r.adviserFirmId)?.name ?? '',
    shareClassId: r.shareClassId,
    rateBp: r.rateBp,
    capBp: r.capBp,
  }))
  const bases: RunPreview['bases'] = []
  for (const id of classIds) {
    const rule = ledger?.rules.find((x) => x.shareClassId === id)
    const cls = facts.get(id)
    if (!rule || !cls) continue
    const navDate =
      lines
        .filter((l) => l.shareClassId === id && l.navDate)
        .map((l) => l.navDate as string)
        .sort()
        .at(-1) ?? null
    bases.push({
      shareClassId: id,
      fundName: cls.fundName,
      fundShortName: cls.fundShortName,
      classCode: cls.code,
      base: rule.base,
      navDate,
    })
  }
  const held = firms.filter((f) => f.holdReasons.length > 0)
  return {
    lines,
    preview: {
      period,
      funds: funds.map(({ classIds: _c, ...f }) => f),
      totals: {
        firms: firms.length,
        lines: lines.length,
        amount: lines.reduce((s, l) => s + l.amount, 0),
        held: { amount: held.reduce((s, f) => s + f.amount, 0), count: held.length },
      },
      firms,
      withoutFirm: await withoutFirm(db, period, classIds, ledger),
      ratesAboveMax,
      shared,
      bases,
    },
  }
}

/**
 * `GET /v1/backoffice/retro-runs/preview?start=&end=&fundIds=` (step 2 « Aperçu »): the run as
 * the issue would write it, nothing written. 400 for a period that is not a calendar quarter or
 * no fund, 409 `gate` `not_ended` before its last day has passed, `wrong_status` `issued` once
 * it was run.
 */
export async function previewRun(
  db: Database,
  rights: Rights,
  input: RunInput,
  now = new Date(),
): Promise<Outcome<RunPreview>> {
  const refused = await mayRun(db, rights)
  if (refused) return refused
  const input_ = await checked(db, input, now)
  if (!input_.ok) return input_
  return ok((await compute(db, input_.value.period, input_.value.funds)).preview)
}

/** « HEL », « LOR »: the first three letters of the firm's own name, « Cabinet » left out. */
export const firmCode = (name: string) =>
  name
    .replace(/^cabinet\s+/i, '')
    .normalize('NFD')
    .replace(/[^A-Za-z]/g, '')
    .slice(0, 3)
    .toUpperCase()

/** « AF-2026-T3-0042 »: 1vest's self-billing number, the firm's own sequence kept. */
async function invoiceSeqs(tx: Tx, firmIds: readonly string[]) {
  const rows = await tx
    .select({ firmId: t.retroStatement.adviserFirmId, number: t.retroStatement.invoiceNumber })
    .from(t.retroStatement)
    .where(eq(t.retroStatement.invoiceIssuer, 'onevest'))
  const seq = (n: string) => /^AF-\d{4}-T\d-(\d{4})$/.exec(n)?.[1] ?? null
  const own = new Map<string, string>()
  let max = 0
  for (const r of rows) {
    const s = seq(r.number)
    if (!s) continue
    max = Math.max(max, Number(s))
    if (!own.has(r.firmId)) own.set(r.firmId, s)
  }
  for (const id of firmIds) {
    if (own.has(id)) continue
    max += 1
    own.set(id, String(max).padStart(4, '0'))
  }
  return own
}

/**
 * `POST /v1/backoffice/retro-runs` `{ start, end, fundIds }` (step 3 « Émettre »): the run, one
 * statement per firm « Émis », with what holds it, its lines, 1vest's invoice in the firm's
 * name, and a notice to the firm's heads (in the app and by e-mail, no amount). The same refusals
 * as the preview; a run issued meanwhile answers `wrong_status` `issued`.
 */
export async function issueRun(
  db: Database,
  w: Writer,
  input: RunInput,
): Promise<
  Outcome<{ runId: string; statements: { id: string; firmId: string; number: string }[] }>
> {
  const refused = await mayRun(db, w.rights)
  if (refused) return refused
  return atomically(db, async (tx) => {
    const input_ = await checked(tx, input, w.now)
    if (!input_.ok) return input_
    const { period, funds } = input_.value
    const { preview, lines } = await compute(tx, period, funds)
    const issuedOn = parisDay(w.now)
    const [run] = await tx
      .insert(t.retroRun)
      .values({
        periodStart: period.start,
        periodEnd: period.end,
        status: 'issued',
        fundIds: funds.map((f) => f.id),
        authorUserId: w.rights.userId,
        issuedAt: w.now,
        totals: { amount: preview.totals.amount, lines: preview.totals.lines },
        anomalies: [
          ...preview.withoutFirm.map((x) => ({ code: 'units_without_firm', holderId: x.holderId })),
          ...preview.ratesAboveMax.map(() => ({ code: 'rate_above_max' })),
        ],
      })
      .onConflictDoNothing()
      .returning({ id: t.retroRun.id })
    if (!run) return wrongStatus('issued')
    const orgs =
      preview.firms.length === 0
        ? []
        : await tx
            .select({ id: t.organisation.id, vatRegime: t.organisation.vatRegime })
            .from(t.organisation)
            .where(
              inArray(
                t.organisation.id,
                preview.firms.map((f) => f.id),
              ),
            )
    const seqs = await invoiceSeqs(
      tx,
      preview.firms.map((f) => f.id),
    )
    const taken = new Set(
      (await tx.select({ number: t.retroStatement.number }).from(t.retroStatement)).map(
        (r) => r.number,
      ),
    )
    const statements: { id: string; firmId: string; number: string }[] = []
    for (const firm of preview.firms) {
      const base = `${firmCode(firm.name) || 'CAB'}-${period.year}-T${period.q}`
      let number = base
      for (let n = 2; taken.has(number); n++) number = `${base}-${n}`
      taken.add(number)
      // « Franchise en base »: no VAT; otherwise 20 %, which a regime chosen later reprices.
      const vatBp = orgs.find((o) => o.id === firm.id)?.vatRegime === 'franchise' ? 0 : 2000
      const vat = vatOf(firm.amount, vatBp)
      const [s] = await tx
        .insert(t.retroStatement)
        .values({
          runId: run.id,
          adviserFirmId: firm.id,
          periodStart: period.start,
          periodEnd: period.end,
          number,
          issuedOn,
          status: 'issued',
          holdReasons: firm.holdReasons,
          amountBeforeTax: firm.amount,
          vatBp,
          vat,
          amountWithTax: firm.amount + vat,
          invoiceNumber: `AF-${period.year}-T${period.q}-${seqs.get(firm.id)}`,
          invoiceIssuer: 'onevest',
        })
        .returning({ id: t.retroStatement.id })
      if (!s) throw new Error('retro_statement not written')
      statements.push({ id: s.id, firmId: firm.id, number })
      await record(tx, w, {
        subjectType: 'retro_statement',
        subjectId: s.id,
        action: 'retro_statement.issued',
        after: {
          number,
          status: 'issued',
          holdReasons: firm.holdReasons,
          amountBeforeTax: firm.amount,
          lines: firm.lines,
        },
      })
      // « Chaque cabinet est prévenu qu'un relevé est disponible » (D3 v145): its heads, in the
      // app and by E5, which names no amount (rule 9).
      await notify(tx, w, await headsOf(tx, firm.id), {
        code: 'N20',
        subjectType: 'retro_statement',
        subjectId: s.id,
        // Foundations 12.1: N20 opens PAR-52, the firm's statements.
        target: '/cabinet/remuneration',
      })
    }
    if (lines.length > 0) {
      const statementOf = new Map(statements.map((s) => [s.firmId, s.id]))
      await tx.insert(t.retroLine).values(
        lines.map((l) => ({
          runId: run.id,
          statementId: statementOf.get(l.adviserFirmId) ?? null,
          ...l,
        })),
      )
    }
    await record(tx, w, {
      subjectType: 'retro_run',
      subjectId: run.id,
      action: 'retro_run.issued',
      after: {
        period: { start: period.start, end: period.end },
        fundIds: funds.map((f) => f.id),
        firms: preview.totals.firms,
        lines: preview.totals.lines,
        amount: preview.totals.amount,
        held: preview.totals.held.count,
        withoutFirm: preview.withoutFirm.length,
      },
      staffOnly: true,
    })
    return ok({ runId: run.id, statements })
  })
}

/** The firm's heads: who reads its statements (as `backoffice.ts`). */
async function headsOf(tx: Tx, firmId: string) {
  const rows = await tx
    .select({ userId: t.firmMembership.userId })
    .from(t.firmMembership)
    .where(
      and(
        eq(t.firmMembership.adviserFirmId, firmId),
        eq(t.firmMembership.role, 'firm_admin'),
        isNull(t.firmMembership.revokedAt),
      ),
    )
  return rows.map((r) => r.userId)
}
