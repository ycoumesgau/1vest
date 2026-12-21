import { type MessageKey, t as text } from '@1vest/i18n'
import { z } from 'zod'
import type { Rights } from '../access/authorize'
import type { Audience } from '../auth/signIn'
import type { Database } from '../db/client'
import { estimate as estimateCents } from '../holdings/look-through'
import type { ClientLine } from '../reads/clients'
import { getFund, listFunds } from '../reads/funds'
import { listDocuments, listSubscriptions, listTasks, MAX_PAGE } from '../reads/index'
import { listOperations, OPERATION_TYPES, type OperationItem } from '../reads/operations'
import { listPositions } from '../reads/positions'
import type { Writer } from '../write'
import { COPILOT_READ_TOOLS } from './copilot'
import { fold, pickHolders, readableHolders } from './holders'
import type { Dataset } from './view'

/**
 * What a tool returns is for the model, not the screen: its notes and source descriptions are
 * written in English for the model to say in the user's language; a label it shows as the
 * interface writes it (a status, the lexicon's name) comes from the interface's texts.
 *
 * Claire's tool catalogue (foundations 11.2): one catalogue on the server, filtered by the
 * session's audience, each tool a read of the domain under the session's rights. The reads are
 * those of the screens (`domain/reads`), which start from `authorize`: a tool never reads what
 * the same session could not open on a screen. What a tool returns goes to the model, so it
 * carries the source of each fact (the document and its page, the date of a NAV) and never an
 * internal field the screens hide.
 *
 * A read tool also names its datasets: what `render_view` may draw from its result (`view.ts`).
 */

export type Locale = 'fr' | 'en'

export type LexiconEntry = {
  slug: string
  term: string
  aliases: string[]
  short: string
  long: string | null
  related: string[]
  source: { title: string; url: string | null; date: string } | null
}

export type ToolContext = {
  db: Database
  rights: Rights
  locale: Locale
  /** The lexicon the session's audience sees, in its language (foundations 3.1). */
  lexicon: () => Promise<LexiconEntry[]>
  /** The day the figures are read at; today in tests that fix it. */
  today?: string
  /** The conversation the turn belongs to: what a proposal is tied to (`proposals.ts`). */
  conversationId?: string
  /** Where the conversation was opened (a screen, a file in review): a tool's default subject. */
  context?: Record<string, unknown>
  /**
   * An adviser's chat only (PAR-70 « Ouvrir le dossier »): assembles a meeting pack just created,
   * with the turn's model, and says how it ended. Without it, no pack is prepared from the chat.
   */
  assemblePack?: (w: Writer, id: string) => Promise<'running' | 'done' | 'failed'>
  /** When the turn ends (epoch milliseconds): a tool that waits keeps within it. */
  deadline?: number
}

export type DatasetSpec = {
  description: string
  of: (result: unknown, ctx: ToolContext) => Dataset | null
}

export type ReadTool = {
  description: string
  // biome-ignore lint/suspicious/noExplicitAny: each tool's own schema, checked by `tool()`.
  input: z.ZodObject<any>
  audiences: readonly Audience[]
  run: (ctx: ToolContext, input: Record<string, unknown>) => Promise<unknown>
  datasets?: Record<string, DatasetSpec>
}

const ALL: readonly Audience[] = ['investor', 'partner', 'backoffice']

/** Minor units to euros, as the model reads them. */
const euros = (minor: number | null | undefined) =>
  minor === null || minor === undefined ? null : Math.round(minor) / 100

/** Basis points to percent. */
const pct = (bp: number | null | undefined) =>
  bp === null || bp === undefined ? null : Math.round(bp) / 100

const label = (key: string, locale: Locale) => {
  const v = text(key as MessageKey, locale)
  return v === key ? null : v
}

const holderArg = z
  .string()
  .max(120)
  .optional()
  .describe(
    'The holder (client), by name or id. An investor may leave it out: every holder she reads.',
  )

const fundArg = z.string().min(1).max(120).describe('The fund, by its code, short name or name.')

/** What a holder tool answers when it cannot tell which holder is meant. */
export const holderRefusal = (picked: { error: string; choices?: string[] }) =>
  picked.error === 'which_holder'
    ? {
        error: 'which_holder',
        note: 'Ask the user which holder they mean.',
        choices: picked.choices,
      }
    : { error: 'not_found', note: 'No holder of that name among those this user reads.' }

/** The funds of the catalogue the session sees, every status. */
async function catalogue(ctx: ToolContext) {
  const items: Awaited<ReturnType<typeof listFunds>> extends infer O
    ? O extends { ok: true; value: { items: infer I } }
      ? I
      : never
    : never = []
  let cursor: string | null = null
  for (let pages = 0; pages < 5; pages++) {
    const page = await listFunds(ctx.db, ctx.rights, { open: false, limit: MAX_PAGE, cursor })
    if (!page.ok) break
    items.push(...page.value.items)
    cursor = page.value.next
    if (!cursor) break
  }
  return items
}

export async function findFund(ctx: ToolContext, ref: string) {
  const all = await catalogue(ctx)
  const q = fold(ref)
  const exact = all.find(
    (f) =>
      f.id === ref || fold(f.code) === q || fold(f.shortName ?? '') === q || fold(f.name) === q,
  )
  if (exact) return exact
  const partial = all.filter(
    (f) =>
      fold(f.name).includes(q) || fold(f.shortName ?? '').includes(q) || fold(f.code).includes(q),
  )
  return partial.length === 1 ? partial[0] : undefined
}

const fundNotFound = { error: 'not_found', note: 'No fund of that name that this user may read.' }

type Positions = Extract<Awaited<ReturnType<typeof listPositions>>, { ok: true }>['value']

/** The positions of each holder, as INV-20 and PAR-25 read them. */
async function positionsOf(ctx: ToolContext, holders: ClientLine[]) {
  const out: { holder: ClientLine; value: Positions }[] = []
  for (const holder of holders) {
    const read = await listPositions(ctx.db, ctx.rights, holder.id, { today: ctx.today })
    if (read.ok) out.push({ holder, value: read.value })
  }
  return out
}

const positionLine = (p: Positions['positions'][number]) => ({
  fund: { code: p.fund.code, name: p.fund.name, type: p.fund.fundType, strategy: p.fund.strategy },
  shareClass: p.shareClass.code,
  units: p.unitsScaled / 10 ** p.shareClass.unitDecimals,
  valueEur: euros(p.value),
  investedEur: euros(p.invested),
  entryFeesEur: euros(p.entryFees),
  distributedEur: euros(p.distributed),
  redeemedEur: euros(p.redeemed),
  gainEur: euros(p.gain),
  multiple: p.multiple,
  dpi: p.dpi,
  yearlyReturnPercent: pct(p.yearlyReturnBp),
  nav: p.nav ? { valueEur: Number(p.nav.value), date: p.nav.date } : null,
  figuresAt: p.figuresAt,
})

type PortfolioResult = {
  holders: {
    holder: string
    totals: Record<string, unknown>
    positions: ReturnType<typeof positionLine>[]
  }[]
  source: string
}

const portfolioOf = (r: unknown) => r as PortfolioResult

const getPortfolio: ReadTool = {
  description:
    'The holder’s portfolio: the value of each position at the latest net asset value (« valeur de la part »), what was paid in, distributed and redeemed, gain, multiple, DPI and yearly return, with the date the figures are at.',
  input: z.object({ holder: holderArg }),
  audiences: ALL,
  run: async (ctx, { holder }) => {
    const picked = await pickHolders(ctx.db, ctx.rights, holder as string | undefined)
    if (!picked.ok) return holderRefusal(picked)
    const read = await positionsOf(ctx, picked.holders)
    return {
      holders: read.map(({ holder: h, value }) => ({
        holder: h.name,
        totals: {
          positions: value.totals.positions,
          funds: value.totals.funds,
          valueEur: euros(value.totals.value),
          investedEur: euros(value.totals.invested),
          distributedEur: euros(value.totals.distributed),
          redeemedEur: euros(value.totals.redeemed),
          gainEur: euros(value.totals.gain),
          multiple: value.totals.multiple,
          dpi: value.totals.dpi,
          yearlyReturnPercent: pct(value.totals.yearlyReturnBp),
        },
        positions: value.positions.filter((p) => p.unitsScaled > 0).map(positionLine),
      })),
      source: 'The holder’s portfolio, at the latest published unit value of each fund',
    } satisfies PortfolioResult
  },
  datasets: {
    value_by_fund: {
      description: 'The value of each fund held, in euros (bar chart, donut, treemap).',
      of: (r) => {
        const lines = portfolioOf(r).holders?.flatMap((h) => h.positions) ?? []
        const byFund = new Map<string, number>()
        for (const p of lines) {
          byFund.set(p.fund.name, (byFund.get(p.fund.name) ?? 0) + (p.valueEur ?? 0))
        }
        return {
          kind: 'series',
          unit: 'EUR',
          items: [...byFund].map(([name, value]) => ({ label: name, value })),
          asOf:
            lines
              .map((p) => p.figuresAt)
              .sort()
              .at(-1) ?? null,
        }
      },
    },
    value_by_strategy: {
      description: 'The value held per strategy of the funds, in euros.',
      of: (r) => {
        const lines = portfolioOf(r).holders?.flatMap((h) => h.positions) ?? []
        const by = new Map<string, number>()
        for (const p of lines) {
          const key = p.fund.strategy ?? p.fund.type
          by.set(key, (by.get(key) ?? 0) + (p.valueEur ?? 0))
        }
        return {
          kind: 'series',
          unit: 'EUR',
          items: [...by].map(([name, value]) => ({ label: name, value })),
        }
      },
    },
    totals: {
      description: 'Key figures of the whole portfolio: value, paid in, distributed, gain.',
      of: (r) => {
        const hs = portfolioOf(r).holders ?? []
        const sum = (k: string) => hs.reduce((n, h) => n + ((h.totals[k] as number) ?? 0), 0)
        const at = hs
          .flatMap((h) => h.positions.map((p) => p.figuresAt))
          .filter(Boolean)
          .sort()
          .at(-1)
        return {
          kind: 'figures',
          items: [
            { label: 'value', value: sum('valueEur'), unit: 'EUR', date: at ?? null },
            { label: 'invested', value: sum('investedEur'), unit: 'EUR' },
            { label: 'distributed', value: sum('distributedEur'), unit: 'EUR' },
            { label: 'gain', value: sum('gainEur'), unit: 'EUR' },
          ],
        }
      },
    },
    positions_table: {
      description: 'One line per position: fund, class, units, value, NAV and its date.',
      of: (r) => ({
        kind: 'table',
        columns: ['fund', 'class', 'units', 'value_eur', 'nav_eur', 'nav_date'],
        sum: ['value_eur'],
        rows: (portfolioOf(r).holders ?? []).flatMap((h) =>
          h.positions.map((p) => [
            p.fund.name,
            p.shareClass,
            p.units,
            p.valueEur,
            p.nav?.valueEur ?? null,
            p.nav?.date ?? null,
          ]),
        ),
      }),
    },
  },
}

type NavResult = { fund: string; shareClass: string; points: { date: string; value: number }[] }

const getNavHistory: ReadTool = {
  description:
    'The published net asset values (« valeur de la part ») of a fund’s share class, oldest first, each with its date.',
  input: z.object({
    fund: fundArg,
    shareClass: z
      .string()
      .max(10)
      .optional()
      .describe('The class code (A, B…); the first one seen if left out.'),
  }),
  audiences: ALL,
  run: async (ctx, { fund, shareClass }) => {
    const f = await findFund(ctx, fund as string)
    if (!f) return fundNotFound
    const read = await getFund(ctx.db, ctx.rights, f.id)
    if (!read.ok) return fundNotFound
    const classes = read.value.shareClasses
    const cls = shareClass
      ? classes.find((c) => c.code.toLowerCase() === String(shareClass).toLowerCase())
      : classes[0]
    if (!cls) return { error: 'not_found', note: 'No such share class this user may read.' }
    return {
      fund: read.value.name,
      shareClass: cls.code,
      isin: cls.isin,
      points: cls.navHistory.map((n) => ({ date: n.date, value: Number(n.value) })),
      source: `Published unit values of ${read.value.name}, class ${cls.code}`,
    }
  },
  datasets: {
    nav: {
      description: 'The NAV series (line chart).',
      of: (r) => {
        const v = r as NavResult
        if (!v.points) return null
        return {
          kind: 'line',
          unit: 'EUR',
          label: `${v.fund}, ${v.shareClass}`,
          points: v.points,
        }
      },
    },
  },
}

/** What a fund card is drawn from, in `get_fund`'s and `list_funds`' results. */
type CardFacts = {
  id: string
  code: string
  name: string
  shortName?: string | null
  strategy?: string | null
  shareClasses?: { code: string; latestNav: { valueEur: number; date: unknown } | null }[]
}

/** A fund card: the class whose NAV is the latest (first by code on a tie), and its NAV. */
function fundCard(f: CardFacts) {
  const priced = (f.shareClasses ?? [])
    .flatMap((c) =>
      c.latestNav
        ? [{ code: c.code, ...c.latestNav, date: String(c.latestNav.date).slice(0, 10) }]
        : [],
    )
    .sort((a, b) => b.date.localeCompare(a.date) || a.code.localeCompare(b.code))[0]
  return {
    id: f.id,
    code: f.code,
    name: f.name,
    shortName: f.shortName ?? null,
    strategy: f.strategy ?? null,
    shareClass: priced?.code ?? null,
    nav: priced ? { value: priced.valueEur, date: priced.date } : null,
  }
}

type FundResult = CardFacts & {
  documents: { id: string; title: string; date: string | null; category: string }[]
  sectors: {
    asOf: string
    page: number | null
    items: { label: string; weightPercent: number | null }[]
  } | null
  companies: {
    asOf: string
    items: {
      name: string
      sector: string | null
      country: string | null
      weightPercent: number | null
      page: number | null
    }[]
  } | null
}

const getFundTool: ReadTool = {
  description:
    'A fund’s facts as its documents publish them: legal form, strategy, horizon, risk indicator, liquidity, share classes with their latest NAV and fees, the companies and sectors of its latest report (with page and date), and its documents.',
  input: z.object({ fund: fundArg }),
  audiences: ALL,
  run: async (ctx, { fund }) => {
    const f = await findFund(ctx, fund as string)
    if (!f) return fundNotFound
    const read = await getFund(ctx.db, ctx.rights, f.id)
    if (!read.ok) return fundNotFound
    const v = read.value
    const docTitle = (id: string | null) => v.documents.find((d) => d.id === id)?.title ?? null
    return {
      id: v.id,
      code: v.code,
      name: v.name,
      shortName: v.shortName,
      legalForm: v.legalForm,
      status: v.status,
      fundType: v.fundType,
      strategy: v.texts.strategy?.[ctx.locale] ?? v.texts.strategy?.fr ?? v.strategy,
      assetClass: v.assetClass,
      isEltif: v.isEltif,
      sfdrArticle: v.sfdrArticle,
      riskIndicator: v.riskIndicator,
      horizonYears: v.horizonYears,
      lockUpYears: v.lockUpYears,
      liquidity: v.liquidity,
      openForSubscription: v.openForSubscription,
      simulated: v.simulated,
      managementCompany: v.managementCompany?.legalName ?? null,
      presentation: v.texts.card?.[ctx.locale] ?? v.texts.card?.fr ?? null,
      shareClasses: v.shareClasses.map((c) => ({
        code: c.code,
        isin: c.isin,
        currency: c.currency,
        latestNav: c.nav ? { valueEur: Number(c.nav.value), date: c.nav.date } : null,
        fees: c.fees,
      })),
      reservedClassCodes: v.reservedClassCodes,
      sectors: v.sectors && {
        asOf: v.sectors.asOf,
        page: v.sectors.page,
        document: docTitle(v.sectors.documentId),
        basis: v.sectors.basis,
        items: v.sectors.items.map((s) => ({
          label: (s.label as { fr?: string; en?: string } | string | null) ?? null,
          weightPercent: pct(s.weightBp),
        })),
      },
      companies: v.holdings && {
        asOf: v.holdings.asOf,
        document: docTitle(v.holdings.documentId),
        items: v.holdings.items.map((h) => ({
          name: h.name,
          sector: h.sector,
          country: h.country,
          activity: h.activity?.[ctx.locale] ?? null,
          weightPercent: pct(h.weightBp),
          weightBasis: h.weightBasis,
          isCodeName: h.isCodeName,
          page: h.page,
        })),
      },
      documents: v.documents.map((d) => ({
        id: d.id,
        title: d.title,
        category: d.category,
        date: d.publishedAt ? String(d.publishedAt).slice(0, 10) : null,
      })),
    }
  },
  datasets: {
    card: {
      description: 'The fund’s card (fund card).',
      of: (r) => {
        const v = r as FundResult
        return v.id ? { kind: 'funds', items: [fundCard(v)] } : null
      },
    },
    documents: {
      description: 'The fund’s documents (document cards).',
      of: (r) => {
        const v = r as FundResult
        return v.documents
          ? {
              kind: 'documents',
              items: v.documents.map((d) => ({ id: d.id, title: d.title, date: d.date })),
            }
          : null
      },
    },
    sectors: {
      description: 'The breakdown by sector of the latest report, in percent.',
      of: (r, ctx) => {
        const v = r as FundResult
        if (!v.sectors) return null
        return {
          kind: 'series',
          unit: 'percent',
          asOf: v.sectors.asOf,
          items: v.sectors.items.map((s) => ({
            label: bilingual(s.label, ctx.locale),
            value: s.weightPercent ?? 0,
          })),
        }
      },
    },
    companies: {
      description: 'The companies of the latest report with sector, country and weight.',
      of: (r) => {
        const v = r as FundResult
        if (!v.companies) return null
        return {
          kind: 'table',
          columns: ['company', 'sector', 'country', 'weight_percent', 'page'],
          sum: ['weight_percent'],
          rows: v.companies.items.map((c) => [
            c.name,
            c.sector,
            c.country,
            c.weightPercent,
            c.page,
          ]),
        }
      },
    },
  },
}

/** A label stored in both languages, in the session's. */
function bilingual(value: unknown, locale: Locale): string {
  if (typeof value === 'string') return value
  if (value && typeof value === 'object') {
    const v = value as Record<string, unknown>
    return String(v[locale] ?? v.fr ?? '')
  }
  return ''
}

const listFundsTool: ReadTool = {
  description:
    'The fund catalogue this user may read: code, name, type, strategy, status, whether it is open for subscription, its share classes with their latest NAV.',
  input: z.object({
    openOnly: z.boolean().optional().describe('Only the funds open for subscription.'),
  }),
  audiences: ALL,
  run: async (ctx, { openOnly }) => {
    const all = await catalogue(ctx)
    return {
      funds: all
        .filter((f) => !openOnly || f.openForSubscription)
        .map((f) => ({
          id: f.id,
          code: f.code,
          name: f.name,
          shortName: f.shortName,
          fundType: f.fundType,
          strategy: f.texts.strategy?.[ctx.locale] ?? f.texts.strategy?.fr ?? f.strategy,
          status: f.status,
          openForSubscription: f.openForSubscription,
          simulated: f.simulated,
          shareClasses: f.shareClasses.map((c) => ({
            code: c.code,
            latestNav: c.nav ? { valueEur: Number(c.nav.value), date: c.nav.date } : null,
          })),
        })),
      source: 'The fund catalogue',
    }
  },
  datasets: {
    funds: {
      description: 'Fund cards of the catalogue.',
      of: (r) => ({
        kind: 'funds',
        items: ((r as { funds?: CardFacts[] }).funds ?? []).map(fundCard),
      }),
    },
  },
}

/**
 * The look-through view (INV-22, foundations 11.2): the companies and sectors of each fund the
 * holder holds, as each fund's latest report publishes them, and an estimate of the holder's
 * share: the weight times the value of the position, for a weight on net assets or on the
 * portfolio's value only (« estimation »; `holdings/look-through.ts`, the rule INV-22's page reads).
 */
type LookThrough = {
  funds: {
    fund: string
    holdingValueEur: number | null
    navDate: string | null
    report: { document: string | null; documentId: string | null; asOf: string } | null
    companies: {
      name: string
      sector: string | null
      country: string | null
      weightPercent: number | null
      weightBasis: string | null
      estimatedExposureEur: number | null
      page: number | null
      isCodeName: boolean
    }[]
    sectors: {
      asOf: string
      page: number | null
      basis: string | null
      items: { label: string; weightPercent: number | null; estimatedExposureEur: number | null }[]
    } | null
  }[]
  note: string
}

const getLookThrough: ReadTool = {
  description:
    'Look-through view: the companies or transactions held through the holder’s funds, with weights, sector, country, the report’s date and page; and an estimated exposure in euros (the weight times the value of the position), only for a weight on the fund’s net assets or its portfolio’s value.',
  input: z.object({
    holder: holderArg,
    fund: z.string().max(120).optional().describe('One fund only, by code or name.'),
  }),
  audiences: ALL,
  run: async (ctx, { holder, fund }) => {
    const picked = await pickHolders(ctx.db, ctx.rights, holder as string | undefined)
    if (!picked.ok) return holderRefusal(picked)
    const read = await positionsOf(ctx, picked.holders)
    const held = new Map<string, { value: number; nav: string | null; name: string }>()
    for (const { value } of read) {
      for (const p of value.positions) {
        if (p.unitsScaled <= 0) continue
        const e = held.get(p.fund.id) ?? { value: 0, nav: null, name: p.fund.name }
        e.value += p.value
        e.nav = p.nav?.date ?? e.nav
        held.set(p.fund.id, e)
      }
    }
    const only = fund ? await findFund(ctx, fund as string) : undefined
    if (fund && !only) return fundNotFound
    const funds: LookThrough['funds'] = []
    for (const [fundId, h] of held) {
      if (only && only.id !== fundId) continue
      const f = await getFund(ctx.db, ctx.rights, fundId)
      if (!f.ok) continue
      const docTitle = (id: string | null) =>
        f.value.documents.find((d) => d.id === id)?.title ?? null
      // INV-22's rule, shared with the page: the weight times the position's value.
      const estimate = (bp: number | null, basis: string | null) => {
        const cents = estimateCents(h.value, bp, basis)
        return cents === null ? null : cents / 100
      }
      const companies = f.value.holdings
      const sectors = f.value.sectors
      funds.push({
        fund: f.value.name,
        holdingValueEur: euros(h.value),
        navDate: h.nav,
        report: companies
          ? {
              document: docTitle(companies.documentId),
              documentId: docTitle(companies.documentId) ? companies.documentId : null,
              asOf: companies.asOf,
            }
          : sectors
            ? {
                document: docTitle(sectors.documentId),
                documentId: docTitle(sectors.documentId) ? sectors.documentId : null,
                asOf: sectors.asOf,
              }
            : null,
        companies: (companies?.items ?? []).map((c) => ({
          name: c.name,
          sector: c.sector,
          country: c.country,
          weightPercent: pct(c.weightBp),
          weightBasis: c.weightBasis,
          estimatedExposureEur: estimate(c.weightBp, c.weightBasis),
          page: c.page,
          isCodeName: c.isCodeName,
        })),
        sectors: sectors && {
          asOf: sectors.asOf,
          page: sectors.page,
          basis: sectors.basis,
          items: sectors.items.map((s) => ({
            label: bilingual(s.label, ctx.locale),
            weightPercent: pct(s.weightBp),
            estimatedExposureEur: estimate(s.weightBp, sectors.basis),
          })),
        },
      })
    }
    return {
      funds,
      note: 'Exposures are estimates: the holding’s value at its NAV date times the weight of the fund’s report, which may be of an earlier date. A weight published on the portfolio’s cost (weightBasis portfolio_cost) is not a share of value: it gives no estimate (null), and none is to be computed from it; such lines are absent from the views by company, sector and country. Sector names differ between funds, as each report names them. Companies are those of each fund’s report; past performance of a company does not foretell the fund’s.',
    } satisfies LookThrough
  },
  datasets: {
    by_company: {
      description: 'Estimated exposure per company, in euros (bar chart, treemap).',
      of: (r) => {
        // A company held through several funds is one line, its exposures added (the owner,
        // 8 December 2026: a ranking, not one line per report).
        const by = new Map<string, { value: number; funds: Set<string> }>()
        for (const f of (r as LookThrough).funds ?? []) {
          for (const c of f.companies) {
            if (c.estimatedExposureEur === null) continue
            const at = by.get(c.name) ?? { value: 0, funds: new Set<string>() }
            at.value += c.estimatedExposureEur
            at.funds.add(f.fund)
            by.set(c.name, at)
          }
        }
        return {
          kind: 'series',
          unit: 'EUR',
          estimate: true,
          items: [...by].map(([label, { value, funds }]) => ({
            label,
            // An estimate, rounded to the euro (D1 suite v25: « ≈ 6 952 € »).
            value: Math.round(value),
            group: funds.size === 1 ? ([...funds][0] ?? null) : null,
          })),
        }
      },
    },
    by_sector: {
      description: 'Estimated exposure per sector across the funds, in euros (treemap, donut).',
      of: (r) => {
        const lines = ((r as LookThrough).funds ?? []).flatMap((f) =>
          (f.sectors?.items ?? []).flatMap((s) =>
            s.estimatedExposureEur === null ? [] : [[s.label, s.estimatedExposureEur] as const],
          ),
        )
        return { kind: 'series', unit: 'EUR', estimate: true, items: oneLinePerLabel(lines) }
      },
    },
    by_country: {
      description: 'Estimated exposure per country of the companies, in euros.',
      of: (r) => {
        const lines = ((r as LookThrough).funds ?? []).flatMap((f) =>
          f.companies.flatMap((c) =>
            c.estimatedExposureEur === null || !c.country
              ? []
              : [[c.country, c.estimatedExposureEur] as const],
          ),
        )
        return { kind: 'series', unit: 'EUR', estimate: true, items: oneLinePerLabel(lines) }
      },
    },
    companies_table: {
      description: 'One line per company: fund, company, sector, country, weight, page.',
      of: (r) => ({
        kind: 'table',
        columns: ['fund', 'company', 'sector', 'country', 'weight_percent', 'page'],
        rows: ((r as LookThrough).funds ?? []).flatMap((f) =>
          f.companies.map((c) => [f.fund, c.name, c.sector, c.country, c.weightPercent, c.page]),
        ),
      }),
    },
  },
}

/**
 * One line per label in a breakdown (the owner's test of 8 December 2026, D1 suite v25): the
 * reports name the same sector or country in several ways (« Soins de santé » and « Santé »,
 * « USA » and « États-Unis »); the chart adds them under one name. Each fund's own words stay
 * as published in the tool's answer.
 */
const SAME_LABEL = new Map<string, string>([
  ['soins de sante', 'Santé'],
  ['sante', 'Santé'],
  ['produits industriels', 'Industrie'],
  ['industrial products', 'Industrials'],
  ['produits financiers', 'Finance'],
  ['financial products', 'Financials'],
  ['usa', 'États-Unis'],
  ['etats unis', 'États-Unis'],
])

/** Adds the values of the labels that name the same thing, rounded to the euro (estimates). */
export function oneLinePerLabel(entries: Iterable<readonly [string, number]>) {
  const by = new Map<string, { label: string; value: number }>()
  for (const [label, value] of entries) {
    const key = fold(SAME_LABEL.get(fold(label)) ?? label)
    const at = by.get(key) ?? { label: SAME_LABEL.get(fold(label)) ?? label, value: 0 }
    at.value += value
    by.set(key, at)
  }
  return [...by.values()].map(({ label, value }) => ({ label, value: Math.round(value) }))
}

const EVENT_KIND: Record<
  string,
  'capital_call' | 'distribution' | 'subscription' | 'redemption' | 'other'
> = {
  capital_call: 'capital_call',
  distribution: 'distribution',
  subscription: 'subscription',
  redemption: 'redemption',
}

type OperationsResult = {
  operations: {
    date: string
    type: string
    typeLabel: string | null
    fund: string
    amountEur: number | null
    state: string | null
    example: boolean
  }[]
}

const getOperations: ReadTool = {
  description:
    'The holder’s operations, newest first: subscriptions, capital calls, distributions, redemptions, transfers, and the orders still open, with date, fund, amount and state.',
  input: z.object({
    holder: holderArg,
    fund: z.string().max(120).optional().describe('One fund only, by code or name.'),
    type: z.enum(OPERATION_TYPES).optional(),
    year: z
      .string()
      .regex(/^\d{4}$/)
      .optional(),
  }),
  audiences: ALL,
  run: async (ctx, { holder, fund, type, year }) => {
    const picked = await pickHolders(ctx.db, ctx.rights, holder as string | undefined)
    if (!picked.ok) return holderRefusal(picked)
    const f = fund ? await findFund(ctx, fund as string) : undefined
    if (fund && !f) return fundNotFound
    const items: (OperationItem & { holder: string })[] = []
    for (const h of picked.holders) {
      const read = await listOperations(ctx.db, ctx.rights, h.id, {
        fund: f?.id ?? null,
        type: (type as string | undefined) ?? null,
        year: (year as string | undefined) ?? null,
        limit: MAX_PAGE,
      })
      if (read.ok) items.push(...read.value.items.map((i) => ({ ...i, holder: h.name })))
    }
    return {
      operations: items.map((i) => ({
        date: i.date,
        type: i.type,
        typeLabel: label(`operations.type.${i.type}`, ctx.locale),
        fund: i.fund.name,
        holder: i.holder,
        amountEur: euros(i.amount),
        units: i.unitsScaled === null ? null : i.unitsScaled / 10 ** i.unitDecimals,
        state: i.status
          ? label(`status.investor.${i.status}`, ctx.locale)
          : label(`operations.done.${i.type}`, ctx.locale),
        example: i.example,
      })),
      note: 'An operation marked example is a date laid by the demonstration on a fund (« Exemple de démonstration »).',
      source: 'The holder’s operations',
    }
  },
  datasets: {
    timeline: {
      description: 'The operations as a timeline of calls and distributions.',
      of: (r) => ({
        kind: 'events',
        items: ((r as OperationsResult).operations ?? []).map((o) => ({
          date: o.date,
          kind: EVENT_KIND[o.type] ?? 'other',
          label: o.fund,
          amount: o.amountEur,
        })),
      }),
    },
    table: {
      description: 'One line per operation.',
      of: (r) => ({
        kind: 'table',
        columns: ['date', 'type', 'fund', 'amount_eur', 'state'],
        rows: ((r as OperationsResult).operations ?? []).map((o) => [
          o.date,
          o.typeLabel ?? o.type,
          o.fund,
          o.amountEur,
          o.state,
        ]),
      }),
    },
  },
}

const getSubscriptionStatus: ReadTool = {
  description:
    'The holder’s subscriptions (orders): fund, amount, status as the user’s screens say it, who must act now, and the actions open to this user.',
  input: z.object({ holder: holderArg }),
  audiences: ALL,
  run: async (ctx, { holder }) => {
    const picked = await pickHolders(ctx.db, ctx.rights, holder as string | undefined)
    if (!picked.ok) return holderRefusal(picked)
    const lines = []
    for (const h of picked.holders) {
      const read = await listSubscriptions(ctx.db, ctx.rights, { holderId: h.id, limit: MAX_PAGE })
      if (!read.ok) continue
      for (const s of read.value.items) {
        lines.push({
          id: s.id,
          holder: h.name,
          fund: s.fund?.name ?? null,
          amountEur: euros(s.amount ?? null),
          status: s.status,
          statusLabel: s.statusKey ? text(s.statusKey, ctx.locale) : null,
          awaiting: s.ownerRole ?? null,
          signedAt: s.signedAt ? String(s.signedAt).slice(0, 10) : null,
          actions: s.actions,
        })
      }
    }
    return {
      subscriptions: lines,
      source: 'The holder’s subscriptions',
    }
  },
  datasets: {
    table: {
      description: 'One line per subscription: fund, amount, status.',
      of: (r) => ({
        kind: 'table',
        // No total: drafts, refusals and cancellations sit beside what was subscribed.
        columns: ['fund', 'amount_eur', 'status'],
        rows: (
          (
            r as {
              subscriptions?: {
                fund: string | null
                amountEur: number | null
                statusLabel: string | null
              }[]
            }
          ).subscriptions ?? []
        ).map((s) => [s.fund, s.amountEur, s.statusLabel]),
      }),
    },
  },
}

const listMyActions: ReadTool = {
  description:
    'What waits on this user now: the orders whose next step is theirs, and for the staff the open tasks of their team.',
  input: z.object({}),
  audiences: ALL,
  run: async (ctx) => {
    const owned = await listSubscriptions(ctx.db, ctx.rights, { owned: true, limit: MAX_PAGE })
    const tasks = await listTasks(ctx.db, ctx.rights)
    return {
      orders: owned.ok
        ? owned.value.items.map((s) => ({
            id: s.id,
            holder: (s as { holderName?: string | null }).holderName ?? null,
            fund: s.fund?.name ?? null,
            statusLabel: s.statusKey ? text(s.statusKey, ctx.locale) : null,
            actions: s.actions,
          }))
        : [],
      tasks: tasks.ok
        ? tasks.value.slice(0, 40).map((x) => ({
            kind: x.kind,
            dueAt: x.dueAt ? String(x.dueAt).slice(0, 10) : null,
            about: (x as { subjectLabel?: string | null }).subjectLabel ?? null,
          }))
        : [],
    }
  },
}

const listDocumentsTool: ReadTool = {
  description:
    'The documents of the holder this user may read: statements, attestations, reports, pieces of the file, with title, category and date.',
  input: z.object({ holder: holderArg }),
  audiences: ALL,
  run: async (ctx, { holder }) => {
    const picked = await pickHolders(ctx.db, ctx.rights, holder as string | undefined)
    if (!picked.ok) return holderRefusal(picked)
    const docs = []
    for (const h of picked.holders) {
      const read = await listDocuments(ctx.db, ctx.rights, h.id)
      if (!read.ok) continue
      for (const d of read.value) {
        docs.push({
          id: d.id,
          holder: h.name,
          title: d.title,
          category: d.category,
          date: d.publishedAt ? String(d.publishedAt).slice(0, 10) : null,
        })
      }
    }
    return { documents: docs.slice(0, 60) }
  },
  datasets: {
    documents: {
      description: 'Document cards.',
      of: (r) => ({
        kind: 'documents',
        items: (
          (r as { documents?: { id: string; title: string; date: string | null }[] }).documents ??
          []
        ).map((d) => ({ id: d.id, title: d.title, date: d.date })),
      }),
    },
  },
}

/**
 * Passages of the funds' published documents, as `core` holds them: the companies and sectors
 * each report prints, with the report, its page and its date. Searched by words. The lines are
 * the fund's, whose portfolio every class shares, served as `getFund` serves them to whoever reads
 * the fund; a report the session may not read is never named (`getFund` keeps only those, #868).
 */
const searchFundDocuments: ReadTool = {
  description:
    'Search the funds’ published documents (reports, documentation) by words: returns passages with the document, its page and its date.',
  input: z.object({
    query: z.string().min(2).max(200),
    fund: z.string().max(120).optional().describe('One fund only, by code or name.'),
  }),
  audiences: ALL,
  run: async (ctx, { query, fund }) => {
    const funds = fund
      ? [await findFund(ctx, fund as string)].filter(Boolean)
      : await catalogue(ctx)
    if (fund && funds.length === 0) return fundNotFound
    const words = fold(query as string)
      .split(' ')
      .filter((w) => w.length > 2)
    const passages: {
      fund: string
      document: string | null
      documentId: string | null
      page: number | null
      date: string
      text: string
    }[] = []
    for (const f of funds) {
      if (!f) continue
      const read = await getFund(ctx.db, ctx.rights, f.id)
      if (!read.ok) continue
      const v = read.value
      const doc = (id: string | null) => v.documents.find((d) => d.id === id) ?? null
      for (const h of v.holdings?.items ?? []) {
        const activity = h.activity?.[ctx.locale] ?? ''
        const body = `${h.name}${h.sector ? `, ${h.sector}` : ''}${h.country ? `, ${h.country}` : ''}${activity ? ` : ${activity}` : ''}${h.weightBp !== null ? ` (${pct(h.weightBp)} %)` : ''}`
        const hay = fold(`${v.name} ${v.shortName ?? ''} ${body}`)
        if (words.length === 0 || words.some((w) => hay.includes(w))) {
          const d = doc(v.holdings?.documentId ?? null)
          passages.push({
            fund: v.name,
            document: d?.title ?? null,
            documentId: d?.id ?? null,
            page: h.page,
            date: v.holdings?.asOf ?? '',
            text: body,
          })
        }
      }
      if (v.sectors) {
        const body = v.sectors.items
          .map((s) => `${bilingual(s.label, ctx.locale)} ${pct(s.weightBp)} %`)
          .join(' ; ')
        const hay = fold(`${v.name} ${v.shortName ?? ''} secteur sector ${body}`)
        if (words.some((w) => hay.includes(w))) {
          const d = doc(v.sectors.documentId)
          passages.push({
            fund: v.name,
            document: d?.title ?? null,
            documentId: d?.id ?? null,
            page: v.sectors.page,
            date: v.sectors.asOf,
            text: body,
          })
        }
      }
      for (const d of v.documents) {
        if (words.some((w) => fold(d.title).includes(w))) {
          passages.push({
            fund: v.name,
            document: d.title,
            documentId: d.id,
            page: null,
            date: d.publishedAt ? String(d.publishedAt).slice(0, 10) : '',
            text: d.title,
          })
        }
      }
    }
    return { passages: passages.slice(0, 20), found: passages.length }
  },
  datasets: {
    documents: {
      description: 'The documents the passages come from.',
      of: (r) => {
        const seen = new Map<
          string,
          { id: string; title: string; date: string | null; page: number | null }
        >()
        for (const p of (
          r as {
            passages?: {
              documentId: string | null
              document: string | null
              date: string
              page: number | null
            }[]
          }
        ).passages ?? []) {
          if (p.documentId && !seen.has(p.documentId)) {
            seen.set(p.documentId, {
              id: p.documentId,
              title: p.document ?? '',
              date: p.date || null,
              page: p.page,
            })
          }
        }
        return { kind: 'documents', items: [...seen.values()] }
      },
    },
  },
}

/** Foundations 3.1: the lexicon's entry, or « not in the lexicon ». It writes nothing. */
const explainTerm: ReadTool = {
  description:
    'The entry of the lexicon (« Lexique ») for a term, with its source; or that the term is not in the lexicon.',
  input: z.object({ term: z.string().min(1).max(80) }),
  audiences: ALL,
  run: async (ctx, { term }) => {
    const entries = await ctx.lexicon()
    const q = fold(term as string)
    const hit =
      entries.find((e) => fold(e.term) === q || e.aliases.some((a) => fold(a) === q)) ??
      entries.find((e) => fold(e.term).includes(q) || q.includes(fold(e.term)))
    if (!hit) return { inLexicon: false, term }
    return {
      inLexicon: true,
      term: hit.term,
      short: hit.short,
      long: hit.long,
      related: hit.related,
      source: `${text('ui.glossary.title', ctx.locale)}, « ${hit.term} »`,
      publishedSource: hit.source,
    }
  },
}

type ClientsResult = {
  clients: {
    id: string
    name: string
    valueEur: number | null
    awaiting: string | null
    awaitingLabel: string | null
    fileStatus: string | null
    fileStatusLabel: string | null
    funds: string[]
  }[]
}

const listClientsTool: ReadTool = {
  description:
    'The clients (holders) this user reads: name, value held at the latest NAV, file status, whom the next step waits on, funds held.',
  input: z.object({
    q: z.string().max(100).optional().describe('Any part of a name.'),
  }),
  audiences: ['partner', 'backoffice'],
  run: async (ctx, { q }) => {
    const all = await readableHolders(ctx.db, ctx.rights)
    const words = q ? fold(q as string).split(' ') : []
    return {
      clients: all
        .filter((h) => words.every((w) => fold(h.name).includes(w)))
        .slice(0, 60)
        .map((h) => ({
          id: h.id,
          name: h.name,
          type: h.type,
          valueEur: h.value ? euros(h.value.amount) : null,
          valueAt: h.value?.navTo ?? null,
          fileStatus: h.file?.status ?? null,
          // The words the user's screens say, for a view's cells (#461); the codes stay beside.
          fileStatusLabel: h.file
            ? label(
                ctx.rights.audience === 'partner'
                  ? `partner.clients.file.${h.file.status}`
                  : `bo.file.status.${h.file.status}`,
                ctx.locale,
              )
            : null,
          fileDue: h.file?.dueOn ?? null,
          awaiting: h.awaiting,
          awaitingLabel: h.awaiting
            ? label(`partner.clients.awaiting.${h.awaiting}`, ctx.locale)
            : null,
          funds: h.funds.map((f) => f.name),
          referent: h.referent?.name ?? null,
        })),
    }
  },
  datasets: {
    value_by_client: {
      description: 'Value held per client, in euros.',
      of: (r) => ({
        kind: 'series',
        unit: 'EUR',
        items: ((r as ClientsResult).clients ?? [])
          .filter((c) => c.valueEur !== null)
          .map((c) => ({ label: c.name, value: c.valueEur ?? 0 })),
      }),
    },
    table: {
      description: 'One line per client.',
      of: (r) => ({
        kind: 'table',
        columns: ['client', 'value_eur', 'file_status', 'awaiting'],
        sum: ['value_eur'],
        rows: ((r as ClientsResult).clients ?? []).map((c) => [
          c.name,
          c.valueEur,
          c.fileStatusLabel ?? c.fileStatus,
          c.awaitingLabel ?? c.awaiting,
        ]),
      }),
    },
  },
}

const getClientSummary: ReadTool = {
  description:
    'One client in a few lines: file status and due date, value held, funds, orders in progress and whom they wait on.',
  input: z.object({ client: z.string().min(1).max(120).describe('The client, by name or id.') }),
  audiences: ['partner', 'backoffice'],
  run: async (ctx, { client }) => {
    const picked = await pickHolders(ctx.db, ctx.rights, client as string)
    if (!picked.ok) return holderRefusal(picked)
    const h = picked.holders[0] as ClientLine
    const subs = await listSubscriptions(ctx.db, ctx.rights, { holderId: h.id, limit: MAX_PAGE })
    return {
      name: h.name,
      type: h.type,
      channel: h.channel,
      firm: h.firm?.name ?? null,
      referent: h.referent?.name ?? null,
      file: h.file && {
        status: h.file.status,
        nextReviewAt: h.file.nextReviewAt,
        approvedOn: h.file.approvedOn,
        dueOn: h.file.dueOn,
        overdue: h.file.overdue,
      },
      awaiting: h.awaiting,
      valueEur: h.value ? euros(h.value.amount) : null,
      valueAt: h.value?.navTo ?? null,
      funds: h.funds.map((f) => f.name),
      ordersInProgress: subs.ok
        ? subs.value.items
            .filter((s) => !['units_issued', 'rejected', 'cancelled'].includes(s.status ?? ''))
            .map((s) => ({
              fund: s.fund?.name ?? null,
              amountEur: euros(s.amount ?? null),
              statusLabel: s.statusKey ? text(s.statusKey, ctx.locale) : (s.status ?? null),
              awaiting: s.ownerRole,
            }))
        : [],
    }
  },
}

/** The read tools, by name (foundations 11.2). `render_view` is built in `catalogue.ts`. */
export const READ_TOOLS: Record<string, ReadTool> = {
  get_portfolio: getPortfolio,
  get_positions: {
    ...getPortfolio,
    description: `${getPortfolio.description} (Same as get_portfolio.)`,
  },
  get_operations: getOperations,
  get_look_through: getLookThrough,
  get_fund: getFundTool,
  get_nav_history: getNavHistory,
  list_funds: listFundsTool,
  search_fund_documents: searchFundDocuments,
  get_subscription_status: getSubscriptionStatus,
  list_my_actions: listMyActions,
  list_documents: listDocumentsTool,
  explain_term: explainTerm,
  list_clients: listClientsTool,
  get_client_summary: getClientSummary,
  ...COPILOT_READ_TOOLS,
}

/** The read tools of an audience. */
export const readToolsFor = (audience: Audience): [string, ReadTool][] =>
  Object.entries(READ_TOOLS).filter(([, tool]) => tool.audiences.includes(audience))
