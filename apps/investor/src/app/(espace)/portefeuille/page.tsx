import { EmptyState, Note } from '@1vest/ui'
import Link from 'next/link'
import { HolderFilter } from '@/components/holder-filter'
import { Portfolio, type Row } from '@/components/portfolio'
import { PortfolioNav } from '@/components/portfolio-nav'
import { holderChoice, holderOptions, powersAccepted } from '@/lib/company-file'
import { readMyCompanies } from '@/lib/company-file-read'
import { api, BOOK_HOLDERS, holderId } from '@/lib/core'
import {
  figuresOf,
  formOf,
  fundStatusOf,
  legalFormOf,
  navSpan,
  navText,
  partOf,
  receivedOf,
  unitsOf,
  unitsText,
} from '@/lib/positions'
import { parisToday } from '@/lib/redemption'
import { sayer } from '@/lib/text'

/**
 * INV-20 « Portefeuille » (D1 `Portefeuille`, `PortefeuilleDetail`, `MPortefeuille`): its tabs,
 * the figures in the simple or the detailed view the account keeps, the allocation, the value
 * against the amounts paid in, the positions. The complete view is an LP team's (`group-figures`);
 * the look-through is INV-22's page (#437). Every figure is `core`'s; the page writes them.
 */
export default async function PortfolioPage({
  searchParams,
}: {
  searchParams?: Promise<{ titulaire?: string }>
} = {}) {
  const x = await sayer()
  const holder = await holderId()
  const { titulaire } = (await searchParams) ?? {}
  // « Titulaire » (D1 (suite) v64 4 c): his companies whose units he reads, once one holds any.
  const companies = (await readMyCompanies()).filter(powersAccepted)
  const theirs = (
    await Promise.all(
      companies.map(async (c) => ({
        company: c,
        held: ((await api.positions(c.holderId))?.positions.length ?? 0) > 0,
      })),
    )
  )
    .flatMap((b) => (b.held ? [b.company] : []))
    // « Tout » is all of them: as many as `core` reads in one book, so the filter offers no more.
    .slice(0, BOOK_HOLDERS - 1)
  const choice = holder && theirs.length ? holderChoice(titulaire, theirs) : 'mine'
  // One book: his, a company's, or all of them as one (`core` sums them and takes one return).
  const shown =
    choice === 'all' && holder
      ? api.book([holder, ...theirs.map((c) => c.holderId)].join(','))
      : choice === 'mine'
        ? holder
          ? api.positions(holder)
          : null
        : api.positions(choice)
  const [book, catalogue, preferences] = await Promise.all([
    shown,
    api.catalogue(),
    api.preferences(),
  ])
  const names = new Map(theirs.map((c) => [c.holderId, c.name]))
  const ownerOf = (p: object) =>
    'holderId' in p && typeof p.holderId === 'string'
      ? (names.get(p.holderId) ?? null)
      : choice === 'mine'
        ? null
        : (names.get(choice) ?? null)
  const filter =
    theirs.length > 0 ? (
      <HolderFilter
        label={x.say('inv.cf.holder.label')}
        options={holderOptions(theirs, x)}
        value={choice}
      />
    ) : null
  const positions = [...(book?.positions ?? [])].sort((a, b) => b.value - a.value)
  if (!book || positions.length === 0) {
    return (
      <div className="inv-page">
        <PortfolioNav current="overview" />
        {filter}
        <EmptyState box icon="portfolio" title={x.say('inv.home.portfolio.empty')}>
          {x.say('inv.home.portfolio.empty.body')}
        </EmptyState>
      </div>
    )
  }
  const { totals } = book
  const currency = totals.currency
  const span = navSpan(positions)
  const spread = span.from && span.to && span.from !== span.to
  const funds = new Map(catalogue.map((f) => [f.id, f]))
  const simulated = [
    ...new Set(positions.flatMap((p) => (funds.get(p.fund.id)?.simulated ? [p.fund.name] : []))),
  ]
  const first = positions
    .map((p) => p.firstInvestedOn)
    .filter((d): d is string => Boolean(d))
    .sort()[0]
  // « selon les rapports au … »: the latest distribution the figures count, every one up to
  // today as `core` counts them (4.4); a redemption received says « dont … de rachats » instead
  // (D1 v273).
  const today = parisToday(new Date())
  const lastDistribution = positions
    .flatMap((p) =>
      p.operations
        .filter((o) => o.type === 'distribution' && o.valueDate <= today)
        .map((o) => o.valueDate),
    )
    .sort()
    .at(-1)
  const received = receivedOf(totals, currency, x, lastDistribution)
  const range = { from: x.day(span.from ?? ''), to: x.day(span.to ?? '') }
  const asOf = spread ? x.say('inv.pf.asof', range) : x.say('inv.pf.asof.one', { date: range.to })

  const slice = (label: string, cents: number) => ({
    label,
    value: cents / 100,
    display: x.euros(cents, currency),
  })
  const byType = new Map<string, number>()
  for (const p of positions) {
    const held = funds.get(p.fund.id)
    const form = held ? legalFormOf(held) : p.fund.fundType
    byType.set(form, (byType.get(form) ?? 0) + p.value)
  }

  const rows: Row[] = positions.map((p) => {
    const fund = funds.get(p.fund.id)
    const units = unitsOf(p)
    const company = ownerOf(p)
    return {
      id: p.id,
      // A company's position opens no detail: that screen is his own units' (INV-21).
      linked: company === null,
      name: p.fund.name,
      kind: [
        formOf(fund ?? { legalForm: '', fundType: p.fund.fundType }, x),
        partOf(p, x, fund),
        company ? x.say('inv.cf.holder.for', { company }) : null,
      ]
        .filter(Boolean)
        .join(' · '),
      status: fundStatusOf(p.fund.status, x),
      units: unitsText(units, x),
      nav: p.nav ? navText(p.nav, p.currency, x) : '',
      navAt: p.nav ? x.say('inv.pf.at', { date: x.day(p.nav.date) }) : '',
      value: x.money(p.value, p.currency),
      gain: p.gain,
      gainText: x.money(Math.abs(p.gain), p.currency),
    }
  })

  const history = (totals.history ?? []).map((h) => ({
    date: h.date,
    value: h.value / 100,
    paid: h.paidIn / 100,
  }))
  const last = history.at(-1)
  const k = (value: number) =>
    x.say('inv.pf.k', {
      n: value.toLocaleString(x.l === 'en' ? 'en-GB' : 'fr-FR', {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      }),
    })

  return (
    <div className="inv-page">
      <PortfolioNav current="overview" />
      {filter}
      <Portfolio
        perf={{
          title: x.say('inv.pf.figures'),
          navDate: range.to,
          detailed: preferences?.detailedPortfolio ?? false,
          figures: figuresOf(totals),
          labels: { distributed: received.label },
          subs: {
            value: spread ? x.say('inv.pf.sub.value', range) : undefined,
            paid: first ? x.say('inv.pf.sub.paid', { date: x.day(first) }) : undefined,
            distributed: received.sub,
            gain: received.gain,
          },
          notes: {
            nav: spread ? x.say('inv.pf.note.nav', range) : undefined,
            received: received.note,
            todate: x.say('inv.pf.note.todate'),
          },
        }}
        byFund={positions.map((p) => slice(p.fund.name, p.value))}
        byType={[...byType].sort((a, b) => b[1] - a[1]).map(([form, cents]) => slice(form, cents))}
        center={x.euros(totals.value, currency)}
        history={history}
        rows={rows}
        texts={{
          split: x.say('inv.pf.split'),
          splitNote: x.say('inv.pf.split.note'),
          byFund: x.say('inv.pf.split.fund'),
          byType: x.say('inv.pf.split.type'),
          headFund: x.say('inv.pf.split.head.fund'),
          headType: x.say('inv.pf.split.head.type'),
          headValue: x.say('inv.pf.split.head.value'),
          centerFunds: x.say('inv.pf.split.funds', { n: '{{n}}' }),
          centerTypes:
            byType.size === 1
              ? x.say('inv.pf.split.types.one')
              : x.say('inv.pf.split.types', { n: '{{n}}' }),
          asOf,
          line: x.say('inv.pf.line'),
          lineNote: x.say('inv.pf.line.note'),
          lineValue: x.say('inv.pf.line.value'),
          linePaid: x.say('inv.pf.line.paid'),
          lineSummary: last
            ? x.say('inv.pf.line.summary', {
                date: x.day(last.date),
                value: k(last.value / 1000),
                paid: k(last.paid / 1000),
              })
            : '',
          k: x.say('inv.pf.k', { n: '{{n}}' }),
          period: x.say('inv.pf.period'),
          periods: {
            y1: x.say('inv.pf.period.1y'),
            y3: x.say('inv.pf.period.3y'),
            all: x.say('inv.pf.period.all'),
          },
          positions: x.say('inv.pf.positions'),
          positionsNote: x.say('inv.pf.positions.note'),
          cols: {
            fund: x.say('inv.pf.col.fund'),
            status: x.say('inv.pf.col.status'),
            units: x.say('inv.pf.col.units'),
            nav: x.say('inv.pf.col.nav'),
            value: x.say('inv.pf.col.value'),
            gain: x.say('inv.pf.col.gain'),
          },
        }}
        locale={x.l}
      />
      <p className="iv-t-caption iv-muted inv-flat">{x.say('inv.pf.gain.note')}</p>
      {/* Rule 9: a simulated fund's values are marked wherever they are shown (#573). */}
      {simulated.length > 0 && (
        <Note>{x.say('inv.cat.simulated', { names: simulated.join(', ') })}</Note>
      )}
      {/* INV-22 (#437, step 2): D1 `Portefeuille` opens the look-through under the positions. */}
      <div className="iv-hstack" style={{ gap: '8px 24px' }}>
        <Link
          className="iv-button iv-button--secondary iv-button--sm"
          href="/portefeuille/transparence"
        >
          {x.say('inv.lookthrough.open')}
        </Link>
      </div>
    </div>
  )
}
