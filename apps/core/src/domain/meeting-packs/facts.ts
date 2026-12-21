import { createHash } from 'node:crypto'
import { holdersRead } from '../access/report-readers'
import { READ_TOOLS, type ToolContext } from '../assistant/tools'
import type { PackSectionKind } from '../db/schema'
import { getFund } from '../reads/funds'

/**
 * The figures of each section of a meeting pack (PAR-71, rule 1): read from the assistant's tools
 * with the adviser's own rights, with their dates, never written by the model. The model is
 * given them to write its commentary; the preview and the PDF draw them. One record per
 * section, kept small: what the section shows, not the tool's whole answer.
 */
export type Facts = Record<string, unknown>

/** A stable digest of a section's facts: a kept text's figures changed when it differs. */
export function factsDigest(facts: Facts): string {
  const stable = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(stable)
      : v && typeof v === 'object'
        ? Object.fromEntries(
            Object.keys(v as object)
              .sort()
              .map((k) => [k, stable((v as Record<string, unknown>)[k])]),
          )
        : v
  return createHash('sha256')
    .update(JSON.stringify(stable(facts)))
    .digest('hex')
    .slice(0, 32)
}

type Run = (name: string, input: Record<string, unknown>) => Promise<Record<string, unknown>>

const runner =
  (ctx: ToolContext): Run =>
  async (name, input) => {
    const tool = READ_TOOLS[name]
    if (!tool) return {}
    return ((await tool.run(ctx, input)) ?? {}) as Record<string, unknown>
  }

type Position = {
  fund: { code: string; name: string }
  shareClass: string
  units: number
  valueEur: number | null
  investedEur: number | null
  distributedEur: number | null
  gainEur: number | null
  nav: { valueEur: number; date: string } | null
  figuresAt: string | null
}
type PortfolioHolder = { holder: string; totals: Record<string, unknown>; positions: Position[] }

const MAX_COMPANIES = 8
const MAX_DOCUMENTS = 3
const YEAR_MS = 365 * 24 * 3600 * 1000

type Change = {
  date: string
  type: string
  typeLabel: string
  fund: string
  holder: string
  amountEur: number | null
  state: string
}
const MAX_CHANGES = 20

/**
 * « Votre portefeuille »: value, positions and their NAV dates, holder by holder; and what changed
 * since the last meeting (PRD PAR-71): the operations dated on or after the last review recorded
 * for the client (PAR-62), none when no review is recorded.
 */
async function portfolio(run: Run, holderIds: string[], lastMeeting: string | null) {
  const holders: PortfolioHolder[] = []
  const changes: Change[] = []
  for (const id of holderIds) {
    const r = await run('get_portfolio', { holder: id })
    for (const h of (r.holders as PortfolioHolder[] | undefined) ?? []) holders.push(h)
    if (!lastMeeting) continue
    const o = await run('get_operations', { holder: id })
    for (const c of (o.operations as Change[] | undefined) ?? []) {
      if (c.date >= lastMeeting) changes.push(c)
    }
  }
  changes.sort((a, b) => b.date.localeCompare(a.date))
  return {
    holders: holders.map((h) => ({
      holder: h.holder,
      totals: h.totals,
      positions: h.positions.map((p) => ({
        fund: p.fund.name,
        shareClass: p.shareClass,
        units: p.units,
        valueEur: p.valueEur,
        investedEur: p.investedEur,
        distributedEur: p.distributedEur,
        gainEur: p.gainEur,
        nav: p.nav,
      })),
    })),
    lastMeeting,
    changesSinceLastMeeting: lastMeeting
      ? changes.slice(0, MAX_CHANGES).map((c) => ({
          date: c.date,
          type: c.typeLabel,
          fund: c.fund,
          holder: c.holder,
          amountEur: c.amountEur,
          state: c.state,
        }))
      : null,
  }
}

type LookFund = {
  fund: string
  holdingValueEur: number | null
  navDate: string | null
  report: { document: string | null; asOf: string } | null
  companies: {
    name: string
    sector: string | null
    country: string | null
    weightPercent: number | null
    estimatedExposureEur: number | null
    page: number | null
    isCodeName: boolean
  }[]
  sectors: {
    asOf: string
    page: number | null
    items: { label: string; weightPercent: number | null; estimatedExposureEur: number | null }[]
  } | null
}

/** « Ce que vous détenez à travers vos fonds »: INV-22's look-through, its largest lines. */
async function lookThrough(run: Run, holderIds: string[]) {
  const funds: LookFund[] = []
  let note: string | null = null
  for (const id of holderIds) {
    const r = await run('get_look_through', { holder: id })
    note = (r.note as string | undefined) ?? note
    for (const f of (r.funds as LookFund[] | undefined) ?? []) {
      if (f.companies.length === 0 && !f.sectors) continue
      funds.push({
        ...f,
        companies: [...f.companies]
          .sort((a, b) => (b.weightPercent ?? -1) - (a.weightPercent ?? -1))
          .slice(0, MAX_COMPANIES),
      })
    }
  }
  return { funds, estimate: true, note }
}

type Operation = { date: string; type: string; fund: string; amountEur: number | null }

/** « Vie de vos fonds »: each fund held, its latest value and reports, its distributions. */
async function fundLife(ctx: ToolContext, run: Run, holderIds: string[], since: Date) {
  const held = new Map<string, { name: string }>()
  for (const id of holderIds) {
    const r = await run('get_portfolio', { holder: id })
    for (const h of (r.holders as PortfolioHolder[] | undefined) ?? []) {
      for (const p of h.positions) held.set(p.fund.code, { name: p.fund.name })
    }
  }
  const funds = []
  for (const [code] of held) {
    const f = await run('get_fund', { fund: code })
    if (!f.name) continue
    const classes = (f.shareClasses as { code: string; latestNav: unknown }[] | undefined) ?? []
    const listed = (
      (f.documents as { id: string; title: string; date: string | null; category: string }[]) ?? []
    ).filter((d) => d.date && d.category !== 'kid' && d.category !== 'regulation')
    // The pack goes to its clients: a report on a class only if one of them holds that class,
    // though the adviser reads it through another client (#868); for an adviser, by the units
    // the firm reads (#253), never a class held by a direct order she does not show it.
    const firm = ctx.rights.audience === 'partner'
    const theirs = []
    for (const d of listed) {
      if (await holdersRead(ctx.db, holderIds, d.id, firm)) theirs.push(d)
    }
    const documents = theirs
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
      .slice(0, MAX_DOCUMENTS)
      .map(({ id: _id, ...d }) => d)
    funds.push({
      fund: f.name,
      navs: classes.map((c) => ({ shareClass: c.code, nav: c.latestNav })),
      documents,
    })
  }
  const distributions: Operation[] = []
  for (const id of holderIds) {
    const r = await run('get_operations', { holder: id, type: 'distribution' })
    for (const o of (r.operations as Operation[] | undefined) ?? []) {
      if (new Date(o.date) >= since) distributions.push(o)
    }
  }
  // The window is the prompt's (« the last twelve months »), not a figure: a date that moves
  // every day would mark a kept text « à relire » with no figure changed (D2 v163).
  return { funds, distributions }
}

/**
 * « Fonds présenté »: the class's key facts, its risk indicator, its lock-up or, for an evergreen
 * fund, the recommended holding period, its fees and minimum, and its key information document.
 * Read by `getFund`, the read `get_fund` answers from, for the class's minimum and fees.
 */
async function fundPresented(ctx: ToolContext, shareClassId: string, fundId: string) {
  const read = await getFund(ctx.db, ctx.rights, fundId)
  if (!read.ok) return null
  const f = read.value
  const c = f.shareClasses.find((x) => x.id === shareClassId)
  if (!c) return null
  const kid = f.documents
    .filter((d) => d.category === 'kid' && (!d.shareClassId || d.shareClassId === c.id))
    .map((d) => ({ id: d.id, title: d.title }))[0]
  return {
    fund: f.name,
    shortName: f.shortName,
    fundType: f.fundType,
    shareClass: c.code,
    isin: c.isin,
    nav: c.nav ? { valueEur: Number(c.nav.value), date: c.nav.date } : null,
    minimumAmountEur: c.minimumAmount === null ? null : c.minimumAmount / 100,
    entryFeeCapPercent: c.entryFeeCapBp === null ? null : c.entryFeeCapBp / 100,
    ongoingCostsPercent: c.ongoingCostsBp === null ? null : c.ongoingCostsBp / 100,
    riskIndicator: f.riskIndicator,
    horizonYears: f.horizonYears,
    lockUpYears: f.lockUpYears,
    liquidity: f.liquidity,
    kid: kid ?? null,
  }
}

/** « Votre dossier »: the file's status, what is due, whom it waits on. */
async function file(run: Run, holderIds: string[]) {
  const files = []
  for (const id of holderIds) {
    const r = await run('get_client_summary', { client: id })
    if (!r.name) continue
    files.push({ holder: r.name, file: r.file ?? null, awaiting: r.awaiting ?? null })
  }
  return { files }
}

const CLOSED = ['units_issued', 'rejected', 'cancelled']

/** « Prochaines étapes »: the subscriptions still open, and whom they wait on. */
async function nextSteps(run: Run, holderIds: string[]) {
  const open = []
  for (const id of holderIds) {
    const r = await run('get_subscription_status', { holder: id })
    for (const s of (r.subscriptions as Record<string, unknown>[] | undefined) ?? []) {
      if (CLOSED.includes(String(s.status))) continue
      open.push({
        holder: s.holder,
        fund: s.fund,
        amountEur: s.amountEur,
        statusLabel: s.statusLabel,
        awaiting: s.awaiting,
      })
    }
  }
  return { subscriptions: open }
}

/** Whether a section has anything to show: one without is proposed unticked. */
export function hasFacts(kind: PackSectionKind, facts: Facts | null): boolean {
  if (!facts) return false
  switch (kind) {
    case 'portfolio':
      return ((facts.holders as PortfolioHolder[]) ?? []).some((h) => h.positions.length > 0)
    case 'look_through':
      return ((facts.funds as unknown[]) ?? []).length > 0
    case 'fund_life':
      return ((facts.funds as unknown[]) ?? []).length > 0
    case 'fund_presented':
      return true
    case 'file':
      return (
        (facts.files as { file: { overdue?: boolean; dueOn?: string | null } | null }[]) ?? []
      ).some((f) => Boolean(f.file?.overdue || f.file?.dueOn))
    case 'next_steps':
      return ((facts.subscriptions as unknown[]) ?? []).length > 0
  }
}

export type SectionPlan = { kind: PackSectionKind; shareClassId?: string; fundId?: string }

/** The facts of each section planned, read now with the adviser's rights. */
export async function readFacts(
  ctx: ToolContext,
  holderIds: string[],
  plan: SectionPlan[],
  now: Date,
  /** The day of the last review recorded for the client or household, if any. */
  lastMeeting: string | null = null,
): Promise<Map<string, Facts | null>> {
  const run = runner(ctx)
  const out = new Map<string, Facts | null>()
  const since = new Date(now.getTime() - YEAR_MS)
  for (const s of plan) {
    const key = sectionKey(s)
    switch (s.kind) {
      case 'portfolio':
        out.set(key, await portfolio(run, holderIds, lastMeeting))
        break
      case 'look_through':
        out.set(key, await lookThrough(run, holderIds))
        break
      case 'fund_life':
        out.set(key, await fundLife(ctx, run, holderIds, since))
        break
      case 'fund_presented':
        out.set(
          key,
          s.shareClassId && s.fundId ? await fundPresented(ctx, s.shareClassId, s.fundId) : null,
        )
        break
      case 'file':
        out.set(key, await file(run, holderIds))
        break
      case 'next_steps':
        out.set(key, await nextSteps(run, holderIds))
        break
    }
  }
  return out
}

/** A section's identity in a pack: its kind, and the class a « Fonds présenté » presents. */
export const sectionKey = (s: { kind: PackSectionKind; shareClassId?: string }) =>
  s.kind === 'fund_presented' ? `${s.kind}:${s.shareClassId ?? ''}` : s.kind
