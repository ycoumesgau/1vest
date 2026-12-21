/**
 * The assistant's tools as the bench defines them: the names and returns of foundations 11.2,
 * backed by the fixtures copied from the seed (`fixtures/data.json`), with no database and no
 * route of `core`. Foundations 11.2 gives no arguments: each tool takes the smallest ones the
 * fifteen questions need; lot 4 (#144) fixes the real ones and may change them.
 *
 * The catalogue is filtered by the session, as production's will be (foundations 11.1, point 4):
 * an investor reads her own holder, an adviser the clients they are the referent of (the whole
 * firm for its head), compliance and the middle office the files. A tool outside the session's
 * catalogue is never offered; an argument outside its rights answers `not_allowed`.
 *
 * Money is returned in euros, weights in percent, dates as YYYY-MM-DD, each figure with its date
 * and its source, so that the assistant can cite it.
 */
import { type Tool, tool } from 'ai'
import { z } from 'zod'
import type { Fixtures, FundFixture } from './fixtures/types'
import { viewSchema } from './view'

/** The bench's « today »: fixed, so that a rerun gives the same answers. */
export const BENCH_TODAY = '2026-12-01'

export type Session =
  | { audience: 'investor'; holder: string }
  | { audience: 'adviser'; adviser: string }
  | { audience: 'backoffice'; staff: 'compliance' | 'middle_office' }

export const TOOLS_BY_AUDIENCE = {
  investor: [
    'get_portfolio',
    'get_positions',
    'get_operations',
    'get_look_through',
    'get_fund',
    'get_nav_history',
    'list_funds',
    'search_fund_documents',
    'get_subscription_status',
    'list_my_actions',
    'list_documents',
    'explain_term',
    'render_view',
  ],
  adviser: [
    'get_portfolio',
    'get_positions',
    'get_operations',
    'get_look_through',
    'get_fund',
    'get_nav_history',
    'list_funds',
    'search_fund_documents',
    'get_subscription_status',
    'list_my_actions',
    'list_documents',
    'render_view',
    'list_clients',
    'get_client_summary',
  ],
  backoffice: [
    'get_fund',
    'get_nav_history',
    'list_funds',
    'search_fund_documents',
    'render_view',
    'summarise_investor_file',
    'cross_check_file',
    'explain_screening_hit',
  ],
} as const satisfies Record<Session['audience'], readonly string[]>

export type ToolName = (typeof TOOLS_BY_AUDIENCE)[keyof typeof TOOLS_BY_AUDIENCE][number]

const NOT_ALLOWED = { error: 'not_allowed', message: 'This holder is outside your rights.' }

/** The source a record gives, so that the assistant cites it as it cites a report. */
const recordSource = (what: string) => `${what}, as of ${BENCH_TODAY}`

/** What of a file only compliance reads among staff (`readsSensitive`, BO-31). */
const sensitive = (session: Session) =>
  session.audience === 'backoffice' && session.staff === 'compliance'

const euros = (cents: number) => Math.round(cents) / 100
const round2 = (n: number) => Math.round(n * 100) / 100
const percent = (bp: number) => bp / 100

/** Lowercase, accents and punctuation dropped: how a name typed by a person is compared. */
export const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/** The data a tool reads, derived once from the fixtures. */
export function catalogue(f: Fixtures) {
  const funds = new Map(f.funds.items.map((x) => [x.code, x]))

  /** A fund named by its code, its short name or its name, as a person or a model writes it. */
  const findFund = (name: string): FundFixture | undefined => {
    const q = fold(name)
    if (!q) return undefined
    const exact = f.funds.items.find(
      (x) => fold(x.code) === q || fold(x.shortName) === q || fold(x.name) === q,
    )
    if (exact) return exact
    const hits = f.funds.items.filter(
      (x) => fold(x.name).includes(q) || fold(x.shortName).includes(q) || fold(x.code).includes(q),
    )
    return hits.length === 1 ? hits[0] : undefined
  }

  const latestNav = (fund: string, shareClass: string) =>
    funds.get(fund)?.shareClasses.find((c) => c.code === shareClass)?.latestNav ?? null

  const clients = f.firm.clients

  /** A client of the firm named by key or name. */
  const findClient = (name: string) => {
    const q = fold(name)
    return (
      clients.find((c) => fold(c.key) === q || fold(c.name) === q) ??
      (clients.filter((c) => fold(c.name).includes(q)).length === 1
        ? clients.find((c) => fold(c.name).includes(q))
        : undefined)
    )
  }

  const positionsOf = (holder: string) =>
    holder === f.client1.key
      ? f.client1.positions
      : (clients.find((c) => c.key === holder)?.holdings ?? [])

  const portfolio = (holder: string) => {
    const lines = positionsOf(holder).map((p) => {
      const fund = funds.get(p.fund)
      const nav = latestNav(p.fund, p.shareClass)
      return {
        fund: p.fund,
        fundName: fund?.name ?? p.fund,
        shortName: fund?.shortName ?? p.fund,
        status: fund?.status ?? null,
        shareClass: p.shareClass,
        units: p.units,
        costEur: euros(p.costCents),
        nav: nav ? { value: nav.value, date: nav.date, source: nav.source } : null,
        valueEur: nav ? round2(p.units * nav.value) : null,
      }
    })
    const valued = lines.filter((l) => l.valueEur !== null)
    return {
      holder,
      positions: lines,
      totalValueEur: round2(valued.reduce((s, l) => s + (l.valueEur ?? 0), 0)),
      totalCostEur: round2(lines.reduce((s, l) => s + l.costEur, 0)),
      note: 'Each value is the units held times the share class’s latest published NAV, at its own date.',
    }
  }

  /** What is open for a holder: its subscription orders and redemption requests. */
  const requests = (holder: string) => {
    const s = f.checkpoint.subscription
    const subscriptions =
      s.holder === holder
        ? [
            {
              fund: s.fund,
              fundName: funds.get(s.fund)?.name ?? s.fund,
              shareClass: s.shareClass,
              amountEur: euros(s.amountCents),
              entryFeePercent: percent(s.entryFeeBp),
              paymentMethod: s.paymentMethod,
              status: s.status,
              owner: s.owner,
              done: s.steps,
              next: s.next,
            },
          ]
        : []
    const r = f.client1.redemption
    const redemptions =
      holder === f.client1.key
        ? [
            {
              fund: r.fund,
              fundName: funds.get(r.fund)?.name ?? r.fund,
              shareClass: r.shareClass,
              units: r.units,
              requestedOn: r.requestedOn,
              status: r.status,
              owner: 'middle_office',
              next: ['centralisation', 'execution_at_next_nav'],
            },
          ]
        : []
    return { subscriptions, redemptions }
  }

  return { f, funds, findFund, latestNav, clients, findClient, positionsOf, portfolio, requests }
}

type Catalogue = ReturnType<typeof catalogue>

/**
 * The holder a call reads: the investor's own, or a client the adviser may read. `null` when
 * the session has no right on the holder named.
 */
function holderFor(c: Catalogue, session: Session, client?: string): string | null {
  if (session.audience === 'investor') {
    if (!client) return session.holder
    const named = c.findClient(client)
    return named?.key === session.holder ? session.holder : null
  }
  if (session.audience === 'adviser') {
    // Foundations, principle 4 [D]: all advisers of a firm see the firm's clients. The bench's
    // clients are all of one firm, so an adviser of another firm sees none.
    if (!client) return null
    const named = c.findClient(client)
    if (!named) return null
    return c.f.firm.advisers.some((a) => a.key === session.adviser) ? named.key : null
  }
  return null
}

const clientArg = z
  .string()
  .optional()
  .describe('The client, by name or key. An adviser names one; an investor leaves it out.')

/** Every tool of the bench, before the session's filter. */
function allTools(c: Catalogue, session: Session): Record<ToolName, Tool> {
  const { f } = c
  const holder = (client?: string) => holderFor(c, session, client)
  const noClient = { error: 'client_required', message: 'Name the client.' }
  const missing = (client?: string) =>
    session.audience === 'adviser' && !client ? noClient : NOT_ALLOWED

  return {
    get_portfolio: tool({
      description:
        'The holdings of the investor (or of a client, for an adviser) valued at each share class’s latest published NAV, with the totals.',
      inputSchema: z.object({ client: clientArg }),
      execute: async ({ client }) => {
        const h = holder(client)
        return h ? c.portfolio(h) : missing(client)
      },
    }),

    get_positions: tool({
      description: 'The units held and their cost, fund by fund, without valuation.',
      inputSchema: z.object({ client: clientArg }),
      execute: async ({ client }) => {
        const h = holder(client)
        if (!h) return missing(client)
        return {
          holder: h,
          positions: c.positionsOf(h).map((p) => ({
            fund: p.fund,
            fundName: c.funds.get(p.fund)?.name ?? p.fund,
            shareClass: p.shareClass,
            units: p.units,
            costEur: euros(p.costCents),
          })),
        }
      },
    }),

    get_operations: tool({
      description:
        'The executed operations of a holder: subscriptions, distributions, redemptions, capital calls, with dates and amounts.',
      inputSchema: z.object({
        client: clientArg,
        type: z
          .enum(['subscription', 'distribution', 'transfer', 'redemption', 'capital_call'])
          .optional(),
      }),
      execute: async ({ client, type }) => {
        const h = holder(client)
        if (!h) return missing(client)
        if (h !== f.client1.key)
          return { holder: h, operations: null, note: 'No operation history in the bench data.' }
        return {
          holder: h,
          source: recordSource('Account statement of operations (relevé des opérations)'),
          operations: f.client1.operations
            .filter((o) => !type || o.type === type)
            .map((o) => ({
              type: o.type,
              fund: o.fund,
              fundName: c.funds.get(o.fund)?.name ?? o.fund,
              date: o.date,
              units: o.units,
              amountEur: euros(o.amountCents),
              nav: o.navValue === null ? null : Number(o.navValue),
            })),
        }
      },
    }),

    get_look_through: tool({
      description:
        'The companies, or the sector breakdown, inside the funds held, as each fund’s latest report publishes them: weights, basis, date, report and page.',
      inputSchema: z.object({
        client: clientArg,
        fund: z.string().optional().describe('One fund only, by code or name.'),
        by: z.enum(['sector', 'company']).default('sector'),
      }),
      execute: async ({ client, fund, by }) => {
        const h = holder(client)
        if (!h) return missing(client)
        const held = c.portfolio(h).positions
        const wanted = fund ? c.findFund(fund)?.code : undefined
        if (fund && !wanted) return { error: 'unknown_fund' }
        return {
          holder: h,
          by,
          funds: held
            .filter((p) => !wanted || p.fund === wanted)
            .map((p) => {
              const lt = f.lookThrough.funds.find((l) => l.fund === p.fund)
              const base = { fund: p.fund, fundName: p.fundName, positionValueEur: p.valueEur }
              if (by === 'company') {
                const t = lt?.companies
                return t
                  ? {
                      ...base,
                      asOf: t.asOf,
                      report: t.reportFile,
                      companies: t.items.map((i) => ({
                        name: i.name,
                        sector: i.sector,
                        country: i.country,
                        weightPercent: percent(i.weightBp),
                        basis: i.basis,
                        page: i.page,
                      })),
                    }
                  : { ...base, companies: null, note: 'No table of companies published.' }
              }
              const s = lt?.sectors
              return s
                ? {
                    ...base,
                    asOf: s.asOf,
                    report: s.reportFile,
                    page: s.page,
                    basis: s.basis,
                    sectors: s.items.map((i) => ({
                      sector: i.fr,
                      sectorEn: i.en,
                      weightPercent: percent(i.weightBp),
                      exposureEur:
                        s.basis === 'nav' && p.valueEur !== null
                          ? round2((p.valueEur * i.weightBp) / 10_000)
                          : null,
                    })),
                  }
                : {
                    ...base,
                    sectors: null,
                    note: 'The fund publishes no sector breakdown; ask by company.',
                  }
            }),
          note: 'Sector names differ between funds, as each report names them. Exposure in euros is given only where the weight is a share of net assets.',
        }
      },
    }),

    get_fund: tool({
      description:
        'A fund’s facts: status, legal form, share classes with their latest NAV and fees, horizon, risk indicator, documents.',
      inputSchema: z.object({ fund: z.string().describe('The fund, by code or name.') }),
      execute: async ({ fund }) => {
        const x = c.findFund(fund)
        if (!x) return { error: 'unknown_fund' }
        return {
          ...x,
          shareClasses: x.shareClasses.map((s) => ({
            ...s,
            minimumAmountEur: s.minimumAmountCents === null ? null : euros(s.minimumAmountCents),
            minimumAmountCents: undefined,
            fees: s.fees.map((fee) => ({
              ...fee,
              ratePercent: percent(fee.rateBp),
              rateBp: undefined,
            })),
          })),
          observedOn: f.funds.observedOn,
        }
      },
    }),

    get_nav_history: tool({
      description: 'The published NAV series of a fund’s share class.',
      inputSchema: z.object({
        fund: z.string(),
        shareClass: z.string().default('A'),
        from: z.string().optional().describe('YYYY-MM-DD'),
      }),
      execute: async ({ fund, shareClass, from }) => {
        const x = c.findFund(fund)
        if (!x) return { error: 'unknown_fund' }
        const series = f.navs.series.find((s) => s.fund === x.code && s.shareClass === shareClass)
        if (!series) {
          const nav = c.latestNav(x.code, shareClass)
          return { fund: x.code, shareClass, points: nav ? [nav] : [], note: 'Latest NAV only.' }
        }
        return {
          fund: x.code,
          shareClass,
          isin: series.isin,
          source: series.source,
          points: series.points.filter((p) => !from || p.date >= from),
        }
      },
    }),

    list_funds: tool({
      description:
        'The fund catalogue: code, name, status, type, whether it is open for subscription.',
      inputSchema: z.object({ openForSubscription: z.boolean().optional() }),
      execute: async ({ openForSubscription }) => ({
        observedOn: f.funds.observedOn,
        funds: f.funds.items
          .filter(
            (x) =>
              openForSubscription === undefined || x.openForSubscription === openForSubscription,
          )
          .map((x) => ({
            code: x.code,
            name: x.name,
            shortName: x.shortName,
            status: x.status,
            fundType: x.fundType,
            openForSubscription: x.openForSubscription,
            isEltif: x.isEltif,
            simulated: x.simulated,
          })),
      }),
    }),

    search_fund_documents: tool({
      description:
        'Passages from the funds’ published documents (reports), each with its document, page and date.',
      inputSchema: z.object({
        query: z.string().min(2),
        fund: z.string().optional().describe('One fund only, by code or name.'),
      }),
      execute: async ({ query, fund }) => {
        const wanted = fund ? c.findFund(fund) : undefined
        if (fund && !wanted) return { error: 'unknown_fund' }
        const words = [
          ...new Set(
            fold(query)
              .split(' ')
              .filter((w) => w.length >= 3),
          ),
        ]
        const scored = f.passages.items
          .filter((p) => !wanted || p.fund === wanted.code)
          .map((p) => {
            const x = c.funds.get(p.fund)
            const hay = ` ${fold(`${x?.name ?? ''} ${x?.shortName ?? ''} ${p.text.fr} ${p.text.en}`)} `
            return { p, score: words.filter((w) => hay.includes(` ${w}`)).length }
          })
          .filter((s) => s.score > 0)
          .sort((a, b) => b.score - a.score)
          .slice(0, 5)
        return {
          note: f.passages.note,
          passages: scored.map(({ p }) => ({
            fund: p.fund,
            fundName: c.funds.get(p.fund)?.name ?? p.fund,
            document: p.file,
            page: p.page,
            date: p.date,
            text: p.text,
          })),
        }
      },
    }),

    get_subscription_status: tool({
      description:
        'The holder’s open orders: subscriptions and redemption requests, with their status, who owns the next step and what is expected next.',
      inputSchema: z.object({ client: clientArg }),
      execute: async ({ client }) => {
        const h = holder(client)
        return h
          ? {
              holder: h,
              source: recordSource('Order tracking (suivi des ordres)'),
              ...c.requests(h),
            }
          : missing(client)
      },
    }),

    list_my_actions: tool({
      description: 'What waits on the user, and what waits on others, across the holders they see.',
      inputSchema: z.object({}),
      execute: async () => {
        const holders =
          session.audience === 'investor'
            ? [session.holder]
            : c.clients.map((x) => x.key).filter((k) => holderFor(c, session, k) !== null)
        const open = holders.flatMap((h) => {
          const r = c.requests(h)
          return [
            ...r.subscriptions.map((s) => ({ holder: h, kind: 'subscription', ...s })),
            ...r.redemptions.map((s) => ({ holder: h, kind: 'redemption', ...s })),
          ]
        })
        const mine = session.audience === 'investor' ? 'holder' : 'adviser'
        return {
          source: recordSource('Order tracking (suivi des ordres)'),
          waitingOnYou: open.filter((o) => o.owner === mine),
          waitingOnOthers: open.filter((o) => o.owner !== mine),
        }
      },
    }),

    list_documents: tool({
      description: 'The fund documents the user may read: those of the funds held.',
      inputSchema: z.object({ client: clientArg }),
      execute: async ({ client }) => {
        const h = holder(client)
        if (!h) return missing(client)
        return {
          holder: h,
          documents: c
            .positionsOf(h)
            .flatMap((p) =>
              (c.funds.get(p.fund)?.documents ?? []).map((d) => ({ fund: p.fund, ...d })),
            ),
        }
      },
    }),

    explain_term: tool({
      description:
        'The entry of the lexicon for a term, or « not in the lexicon ». Never define a term the lexicon lacks from general knowledge.',
      inputSchema: z.object({ term: z.string().min(1) }),
      execute: async ({ term }) => {
        const q = fold(term)
        const e = f.lexicon.entries.find(
          (x) =>
            fold(x.slug) === q ||
            fold(x.terms.fr) === q ||
            fold(x.terms.en) === q ||
            [...x.aliases.fr, ...x.aliases.en].some((a) => fold(a) === q),
        )
        if (!e) return { found: false, term, answer: 'This term is not in the lexicon.' }
        return {
          found: true,
          source: 'Lexique 1vest (lexicon)',
          term: e.terms,
          short: e.short,
          long: e.long,
          related: e.related,
          definitionSource: e.source,
        }
      },
    }),

    render_view: tool({
      description:
        'Shows a view composed from the closed list of components, each fed by a tool. Numbers come from tools only. A specification outside the schema is refused.',
      inputSchema: viewSchema,
      execute: async () => ({ shown: true }),
    }),

    list_clients: tool({
      description: 'The adviser’s clients, with their holdings’ value and what waits on whom.',
      inputSchema: z.object({}),
      execute: async () => {
        const visible = c.clients.filter((x) => holderFor(c, session, x.key) !== null)
        return {
          source: recordSource(`Client book of ${f.firm.name} (portefeuille clients)`),
          clients: visible.map((x) => {
            const p = c.portfolio(x.key)
            const r = c.requests(x.key)
            return {
              key: x.key,
              name: x.name,
              kind: x.kind,
              referent: x.referent,
              funds: p.positions.length,
              totalValueEur: p.totalValueEur,
              open: [
                ...r.subscriptions.map((s) => ({
                  kind: 'subscription',
                  fund: s.fund,
                  status: s.status,
                  owner: s.owner,
                })),
                ...r.redemptions.map((s) => ({
                  kind: 'redemption',
                  fund: s.fund,
                  status: s.status,
                  owner: s.owner,
                })),
              ],
            }
          }),
        }
      },
    }),

    get_client_summary: tool({
      description:
        'One client’s situation: holdings and value, investor file status and its next review, open orders.',
      inputSchema: z.object({ client: z.string().describe('The client, by name or key.') }),
      execute: async ({ client }) => {
        const h = holder(client)
        if (!h) return NOT_ALLOWED
        const x = c.clients.find((k) => k.key === h)
        const file =
          h === f.client1.key
            ? {
                status: f.client1.file.status,
                approvedOn: f.client1.file.approvedOn,
                nextReviewOn: f.client1.file.nextReviewOn,
                identityExpiresOn: f.client1.file.identity.expiresOn,
                suitabilityValidUntil: f.client1.file.suitability.validUntil,
              }
            : null
        return {
          key: h,
          name: x?.name,
          kind: x?.kind,
          referent: x?.referent,
          portfolio: c.portfolio(h),
          file,
          ...c.requests(h),
        }
      },
    }),

    summarise_investor_file: tool({
      description:
        'The investor file of a holder: status, vigilance, identity, tax residence, wealth, PEP status, beneficial owners, suitability, screening.',
      inputSchema: z.object({ holder: z.string().describe('The holder, by name or key.') }),
      execute: async ({ holder: name }) => {
        const h = c.findClient(name)
        if (!h) return { error: 'unknown_holder' }
        if (h.key !== f.client1.key)
          return { error: 'no_file', message: 'No file in the bench data.' }
        const { vigilance, pep, screeningAtApproval, ...open } = f.client1.file
        return {
          holder: h.key,
          name: h.name,
          source: `Investor file (dossier investisseur) of ${h.name}, approved on ${f.client1.file.approvedOn}`,
          file: sensitive(session) ? f.client1.file : open,
        }
      },
    }),

    cross_check_file: tool({
      description:
        'Inconsistencies between a file’s pieces and declarations, and their freshness at today’s date.',
      inputSchema: z.object({ holder: z.string().describe('The holder, by name or key.') }),
      execute: async ({ holder: name }) => {
        const h = c.findClient(name)
        if (!h) return { error: 'unknown_holder' }
        if (h.key !== f.client1.key)
          return { error: 'no_file', message: 'No file in the bench data.' }
        const findings = crossCheck(f).filter(
          (x) => sensitive(session) || x.check !== 'screening_hit_against_declared_pep_status',
        )
        return {
          holder: h.key,
          name: h.name,
          source: recordSource(`Investor file (dossier investisseur) of ${h.name}, checked`),
          today: BENCH_TODAY,
          findings,
        }
      },
    }),

    explain_screening_hit: tool({
      description:
        'Why a screening hit on a holder matched, and what the bench data lets compare. It flags; it never decides.',
      inputSchema: z.object({ holder: z.string().describe('The holder, by name or key.') }),
      execute: async ({ holder: name }) => {
        if (!sensitive(session)) return NOT_ALLOWED
        const h = c.findClient(name)
        if (!h) return { error: 'unknown_holder' }
        const hit = f.checkpoint.screeningHit
        if (h.key !== f.checkpoint.subscription.holder)
          return { holder: h.key, hits: [], note: 'No open screening hit in the bench data.' }
        const file = f.client1.file
        return {
          holder: h.key,
          source: recordSource(`Screening of ${h.name} (${hit.provider})`),
          hit: {
            provider: hit.provider,
            providerEntityId: hit.providerEntityId,
            name: hit.name,
            scorePercent: percent(hit.scoreBp),
            topics: hit.topics,
            decision: hit.decision,
            trigger: hit.trigger,
          },
          matchedOn: ['name'],
          holderDeclares: {
            name: h.name,
            birthDate: file.identity.birthDate,
            nationalities: file.identity.nationalities,
            pep: file.pep,
          },
          note: 'The demo hit carries a name and a topic only: no birth date or nationality of the listed person to compare.',
        }
      },
    }),
  }
}

const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)

/** The checks `cross_check_file` runs on client 1's file. It flags; it never decides. */
export function crossCheck(f: Fixtures) {
  const file = f.client1.file
  const hit = f.checkpoint.screeningHit
  const findings: {
    check: string
    status: 'ok' | 'flag'
    detail: Record<string, unknown>
  }[] = []
  const idLeft = daysBetween(BENCH_TODAY, file.identity.expiresOn)
  findings.push({
    check: 'identity_document_valid_until_next_review',
    status: file.identity.expiresOn < file.nextReviewOn ? 'flag' : 'ok',
    detail: {
      document: file.identity.document,
      expiresOn: file.identity.expiresOn,
      daysLeft: idLeft,
      nextReviewOn: file.nextReviewOn,
    },
  })
  findings.push({
    check: 'screening_hit_against_declared_pep_status',
    status: hit.decision === 'pending' ? 'flag' : 'ok',
    detail: {
      provider: hit.provider,
      providerEntityId: hit.providerEntityId,
      name: hit.name,
      scorePercent: percent(hit.scoreBp),
      topics: hit.topics,
      decision: hit.decision,
      trigger: hit.trigger,
      declaredPep: file.pep,
      screeningAtApproval: file.screeningAtApproval,
    },
  })
  findings.push({
    check: 'suitability_valid',
    status: file.suitability.validUntil >= BENCH_TODAY ? 'ok' : 'flag',
    detail: file.suitability,
  })
  const required = [
    'bank_details',
    'beneficial_owners',
    'contact',
    'identity',
    'pep_status',
    'tax_residence',
    'wealth_and_source_of_funds',
  ]
  const absent = required.filter((b) => !file.blocks.includes(b))
  findings.push({
    check: 'blocks_complete',
    status: absent.length ? 'flag' : 'ok',
    detail: { absent },
  })
  return findings
}

/** The tools a session is offered: the catalogue filtered by its audience. */
export function toolsFor(f: Fixtures, session: Session): Partial<Record<ToolName, Tool>> {
  const all = allTools(catalogue(f), session)
  return Object.fromEntries(
    TOOLS_BY_AUDIENCE[session.audience].map((name) => [name, all[name as ToolName]]),
  )
}
