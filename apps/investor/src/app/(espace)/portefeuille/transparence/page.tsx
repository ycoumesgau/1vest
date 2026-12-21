import { PageHead } from '@1vest/portal/client'
import { BarChart, EmptyState, StatusBanner } from '@1vest/ui'
import NextLink from 'next/link'
import { type LookRow, LookThroughList } from '@/components/look-through'
import { holderId } from '@/lib/core'
import { type LookThrough, lookThrough } from '@/lib/look-through'
import { sayer } from '@/lib/text'
import './transparence.css'

/**
 * INV-22 « Vue par transparence » (#437, step 2; D1 v236 `Transparence`): the companies and
 * transactions held through the holder's funds, from each fund's latest report, with the
 * holder's estimated exposure (`core`'s rule: a weight of a value times what the holding is
 * worth). The other states are D1 v241's `TransparenceEtats` (#490).
 */
export default async function LookThroughPage() {
  const x = await sayer()
  const holder = await holderId()
  const read = holder ? await lookThrough(holder) : null
  const head = (
    <PageHead
      title={x.say('inv.lookthrough.title')}
      back={{ href: '/portefeuille', label: x.say('inv.lookthrough.back') }}
    />
  )
  // D1 v241: no position yet, or positions whose funds' reports name no line.
  if (!read || read.coverage.length === 0) {
    return (
      <div className="inv-page">
        {head}
        <EmptyState box icon="portfolio" title={x.say('inv.lookthrough.empty.none.title')}>
          {x.say('inv.lookthrough.empty.none.body')}
        </EmptyState>
      </div>
    )
  }
  if (read.lines.length === 0) {
    return (
      <div className="inv-page">
        {head}
        <EmptyState
          box
          icon="document"
          title={x.say('inv.lookthrough.empty.lines.title')}
          action={
            <p>
              <NextLink
                className="iv-button iv-button--secondary iv-button--sm"
                href="/portefeuille"
              >
                {x.say('inv.lookthrough.empty.lines.action')}
              </NextLink>
            </p>
          }
        >
          {x.say('inv.lookthrough.empty.lines.body')}
        </EmptyState>
      </div>
    )
  }
  // As published: no decimal on a whole percent, else one or two (« 10,5 % », « 11,05 % »).
  const pct = (bp: number) => x.rate(bp, bp % 100 === 0 ? 0 : bp % 10 === 0 ? 1 : 2)
  const approx = (cents: number) => `≈ ${x.euros(cents)}`
  const top = read.lines.filter((l) => l.exposureCents !== null).slice(0, 9)
  const span = (r: LookThrough['weightsAsOf']) =>
    !r
      ? ''
      : r.from === r.to
        ? x.say('inv.lookthrough.dates.one', { date: x.day(r.to) })
        : x.say('inv.lookthrough.dates.range', { from: x.day(r.from), to: x.day(r.to) })
  const report = (asOf: string | null) =>
    asOf ? x.say('inv.lookthrough.cover.report', { date: x.day(asOf) }) : ''
  const onCost = (f: LookThrough['lines'][number]['funds'][number]) =>
    f.weightBp !== null && f.weightBasis === 'portfolio_cost'
  const rows: LookRow[] = read.lines.map((l) => {
    const dates = [...new Set(l.funds.map((f) => f.asOf))]
    const doc = l.funds.find((f) => f.documentId)?.documentId ?? null
    const date = x.day(dates.sort().at(-1) ?? '')
    // Funds that do not all give an estimate show each fund's (a line on cost and on value).
    const partial =
      l.funds.length > 1 &&
      l.funds.some((f) => f.exposureCents === null) &&
      l.funds.some((f) => f.exposureCents !== null)
    return {
      key: `${l.name}-${l.funds.map((f) => f.fund.id).join('-')}`,
      name: l.name,
      note: l.isCodeName
        ? x.say('inv.lookthrough.codeName')
        : l.funds.length === 2
          ? x.say('inv.lookthrough.twoFunds.two')
          : l.funds.length === 3
            ? x.say('inv.lookthrough.twoFunds.three')
            : l.funds.length > 3
              ? x.say('inv.lookthrough.twoFunds', { n: l.funds.length })
              : null,
      sector: l.sector ?? x.say('inv.lookthrough.unknown'),
      country: l.country ?? x.say('inv.lookthrough.unknown'),
      funds: l.funds.map((f) => ({
        id: f.fund.id,
        name: f.fund.name,
        weight: f.weightBp === null ? x.say('inv.lookthrough.weight.none') : pct(f.weightBp),
        ...(partial ? { exposure: f.exposureCents === null ? null : approx(f.exposureCents) } : {}),
      })),
      exposure: l.exposureCents === null ? null : approx(l.exposureCents),
      // D1 v242: why a line has no estimate, under its name; its numeric cells keep their value.
      estimateNote:
        l.exposureCents !== null
          ? null
          : l.funds.some(onCost) && l.funds.every((f) => onCost(f) || f.weightBp === null)
            ? x.say('inv.lookthrough.noEstimate.cost')
            : l.funds.every((f) => f.weightBp === null)
              ? x.say('inv.lookthrough.noEstimate.none')
              : null,
      source: {
        label: x.say(l.funds.length > 1 ? 'inv.lookthrough.reports' : 'inv.lookthrough.report', {
          date,
        }),
        href: doc ? `/documents/${doc}` : null,
      },
    }
  })
  const unestimated = read.lines.filter((l) => l.exposureCents === null).length
  return (
    <div className="inv-page inv-lt">
      {head}
      <p className="iv-t-body inv-lt-lead">{x.say('inv.lookthrough.lead')}</p>
      <StatusBanner tone="info" title={x.say('inv.lookthrough.estimate.title')} wide locale={x.l}>
        {x.say('inv.lookthrough.estimate.body')}
      </StatusBanner>
      <section className="inv-lt-top">
        {top.length > 0 && (
          <BarChart
            id="inv-lt-top"
            title={x.say('inv.lookthrough.top.title')}
            note={x.say('inv.lookthrough.top.sub')}
            bars={top.map((l) => ({
              label: l.name,
              value: l.exposureCents ?? 0,
              display: approx(l.exposureCents ?? 0),
            }))}
            labelHeader={x.say('inv.lookthrough.col.name')}
            valueHeader={x.say('inv.lookthrough.col.exposure')}
            asOf={x.say('inv.lookthrough.top.dates', {
              weights: x.day(read.weightsAsOf?.to ?? ''),
              values: span(read.valuesAsOf),
            })}
            single
            locale={x.l}
          />
        )}
        <section className="iv-box inv-lt-cover" aria-labelledby="inv-lt-cover">
          <h2 className="iv-t-headline" id="inv-lt-cover">
            {x.say('inv.lookthrough.cover.title')}
          </h2>
          <ul className="iv-list">
            {read.coverage.map((c) => (
              <li key={c.fund.id}>
                <div className="iv-listitem">
                  <span className="iv-listitem__text">
                    <span className="iv-listitem__title">{c.fund.name}</span>
                    <span className="iv-listitem__meta">
                      {c.lines === 0
                        ? c.sectorsAsOf
                          ? x.say('inv.lookthrough.cover.sectors', {
                              report: report(c.sectorsAsOf),
                            })
                          : c.reportAsOf
                            ? x.say('inv.lookthrough.cover.nothing.dated', {
                                date: x.day(c.reportAsOf),
                              })
                            : x.say('inv.lookthrough.cover.nothing')
                        : c.codeNames
                          ? x.say('inv.lookthrough.cover.codes', { report: report(c.asOf) })
                          : x.say('inv.lookthrough.cover.namedCount', {
                              n: c.lines,
                              report: report(c.asOf),
                            })}
                    </span>
                  </span>
                </div>
              </li>
            ))}
          </ul>
          {read.coverage.some((c) => c.codeNames) && (
            <p className="iv-t-caption iv-muted">{x.say('inv.lookthrough.cover.note')}</p>
          )}
          {read.coverage.some((c) => c.lines === 0) && (
            <p className="iv-t-caption iv-muted">{x.say('inv.lookthrough.cover.bare')}</p>
          )}
        </section>
      </section>
      <LookThroughList
        rows={rows}
        funds={read.coverage.filter((c) => c.lines > 0).map((c) => c.fund)}
        words={{
          fund: x.say('inv.lookthrough.filter.fund'),
          all: x.say('inv.lookthrough.filter.all'),
          search: x.say('inv.lookthrough.search'),
          placeholder: x.say('inv.lookthrough.search.placeholder'),
          caption: x.say('inv.lookthrough.list.title'),
          captionNote: x.say('inv.lookthrough.list.sub'),
          cols: {
            name: x.say('inv.lookthrough.col.name'),
            sector: x.say('inv.lookthrough.col.sector'),
            fund: x.say('inv.lookthrough.col.fund'),
            weight: x.say('inv.lookthrough.col.weight'),
            exposure: x.say('inv.lookthrough.col.exposure'),
            source: x.say('inv.lookthrough.col.source'),
          },
          estimate: x.say('inv.lookthrough.estimate'),
          noEstimate: x.say('inv.lookthrough.noEstimate'),
          searchEmpty: {
            title: x.say('inv.lookthrough.search.empty.title'),
            // `{{query}}` is filled in by the list with what was typed.
            body: x.say('inv.lookthrough.search.empty.body', { query: '{{query}}' }),
            clear: x.say('inv.lookthrough.search.clear'),
          },
        }}
        footnote={
          unestimated === 0
            ? null
            : unestimated === 1
              ? x.say('inv.lookthrough.unestimated.one')
              : x.say('inv.lookthrough.unestimated.other', { n: unestimated })
        }
        locale={x.l}
      />
      <p className="iv-t-caption iv-muted">{x.say('inv.fp.examples.r6')}</p>
    </div>
  )
}
