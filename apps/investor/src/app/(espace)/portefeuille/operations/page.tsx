import type { MessageKey } from '@1vest/i18n'
import { ButtonLink, DemoTag, EmptyState, Select, StatusBanner } from '@1vest/ui'
import {
  ExportFailed,
  FilterForm,
  OperationsEvents,
  OperationsTable,
} from '@/components/operations'
import { PortfolioNav } from '@/components/portfolio-nav'
import { api, holderId } from '@/lib/core'
import {
  choicesOf,
  EXPORT_PATH,
  FILTER_PARAMS,
  operationRow,
  paramsOf,
  queryOf,
} from '@/lib/operations'
import { sayer } from '@/lib/text'

/**
 * INV-23 « Opérations » (D1 v218 `Operations`, `MOperations`; v221 `OperationsVide`,
 * `OperationsAucune`, `OperationsExportEchec`): her operations, newest first, an order still
 * open at its date with its state and a link to its tracking, the movements of the register
 * (units issued, distributions received). The filters and the exports are `core`'s: the page
 * sends the address's filters and shows what comes back. The calendar (INV-27) is lot 7's
 * (#147): its tab comes with its page. The institutional view (`OperationsInstit`) belongs to
 * « Engagements » and comes with it.
 */
export default async function OperationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = await searchParams
  const x = await sayer()
  const holder = await holderId()
  const query = queryOf(params)
  const page = holder ? await api.operations(holder, query) : null
  const rows = (page?.items ?? []).map((o) => operationRow(o, x))
  const filtered = Object.keys(query).length > 0
  const exported = paramsOf(query)
  const exportHref = (format: 'xlsx' | 'pdf') =>
    `${EXPORT_PATH}?${exported ? `${exported}&` : ''}format=${format}`
  const failed =
    params.export === 'failed' && (params.format === 'pdf' || params.format === 'xlsx')
      ? params.format
      : null

  const items = page?.items ?? []
  const cumulative = items
    .filter((o) => !o.dated)
    .map((o) => o.cumulative?.asOf)
    .filter((d): d is string => Boolean(d))
    .sort()
    .at(-1)
  const examples = items.filter((o) => o.example)
  const published = [
    ...new Set(examples.filter((o) => o.navKind === 'nav').map((o) => x.day(o.date))),
  ]
  const publishedText =
    published.length === 0
      ? ''
      : x.say(published.length === 1 ? 'inv.ops.demo.nav.one' : 'inv.ops.demo.nav.many', {
          dates: published.join(', '),
        })

  const tabs = <PortfolioNav current="operations" />

  // R1 whole, then R2, at every width (D1 v225 `MOperations`).
  const risk = (
    <p className="iv-t-caption iv-muted">
      {x.say('inv.risk')} {x.say('ui.line.r2')}
    </p>
  )
  const heading = (
    <h2 className="iv-t-headline" id="h-ops">
      {x.say('inv.ops.title')}
    </h2>
  )

  // D1 v221 `OperationsVide`: nothing to filter or export yet.
  if (!page || (items.length === 0 && !filtered)) {
    return (
      <div className="inv-page inv-ops">
        {tabs}
        <section className="inv-ops__list" aria-labelledby="h-ops">
          {heading}
          <EmptyState
            box
            icon="history"
            title={x.say('inv.ops.empty')}
            action={
              <ButtonLink href="/souscrire" variant="primary">
                {x.say('inv.ops.empty.funds')}
              </ButtonLink>
            }
          >
            {x.say('inv.ops.empty.body')}
          </EmptyState>
        </section>
        {risk}
      </div>
    )
  }

  const f = page.filters
  // D1 v221 `OperationsAucune`: the sentence names the filters that are set.
  const noMatch = () => {
    const fund = f.funds.find((one) => one.id === query.fund)?.name
    const none = x.say(
      query.type
        ? (`inv.ops.nomatch.none.${query.type}` as MessageKey)
        : 'inv.ops.nomatch.none.any',
    )
    return x.say('inv.ops.nomatch.sentence', {
      none,
      fund: fund ? x.say('inv.ops.nomatch.fund', { fund }) : '',
      year: query.year ? x.say('inv.ops.nomatch.year', { year: query.year }) : '',
      change: x.say('inv.ops.nomatch.change'),
    })
  }
  const banner = failed && (
    <ExportFailed>
      <StatusBanner
        tone="error"
        wide
        title={x.say(`inv.ops.export.failed.${failed}`)}
        actions={
          <ButtonLink href={exportHref(failed)} variant="secondary" size="sm">
            {x.say('inv.ops.export.retry')}
          </ButtonLink>
        }
        locale={x.l}
      >
        {x.say('inv.ops.export.failed.body')}
      </StatusBanner>
    </ExportFailed>
  )
  const { types: shownTypes, years: shownYears } = choicesOf(f, query)
  const value = (name: keyof typeof FILTER_PARAMS) => {
    const v = params[FILTER_PARAMS[name]]
    return typeof v === 'string' ? v : ''
  }
  const exports = (block?: boolean) => (
    <>
      <ButtonLink
        href={exportHref('xlsx')}
        variant="secondary"
        size={block ? undefined : 'sm'}
        block={block}
        icon="download"
      >
        {x.say('inv.ops.export.xlsx')}
      </ButtonLink>
      <ButtonLink
        href={exportHref('pdf')}
        variant="secondary"
        size={block ? undefined : 'sm'}
        block={block}
        icon="download"
      >
        {x.say('inv.ops.export.pdf')}
      </ButtonLink>
    </>
  )

  return (
    <div className="inv-page inv-ops">
      {tabs}
      <FilterForm className="inv-ops__filters">
        <Select
          name={FILTER_PARAMS.fund}
          label={x.say('inv.ops.filter.fund')}
          defaultValue={value('fund')}
          className="inv-ops__fund"
          options={[
            { value: '', label: x.say('inv.ops.filter.fund.all') },
            ...f.funds.map((fund) => ({ value: fund.id, label: fund.name })),
          ]}
          locale={x.l}
        />
        <div className="inv-ops__pair">
          <Select
            name={FILTER_PARAMS.type}
            label={x.say('inv.ops.filter.type')}
            defaultValue={value('type')}
            className="inv-ops__type"
            options={[
              { value: '', label: x.say('inv.ops.filter.type.all') },
              ...shownTypes.map((type) => ({ value: type, label: x.say(`inv.op.${type}`) })),
            ]}
            locale={x.l}
          />
          <Select
            name={FILTER_PARAMS.year}
            label={x.say('inv.ops.filter.year')}
            defaultValue={value('year')}
            className="inv-ops__year"
            options={[
              {
                value: '',
                label: x.say('inv.ops.filter.year.all'),
                short: x.say('inv.ops.filter.year.all.short'),
              },
              ...shownYears.map((year) => ({ value: String(year), label: String(year) })),
            ]}
            locale={x.l}
          />
        </div>
      </FilterForm>

      <section className="inv-ops__list" aria-labelledby="h-ops">
        <div className="inv-ops__head">
          {heading}
          {rows.length > 0 && <div className="inv-ops__exports inv-wide-only">{exports()}</div>}
        </div>
        {rows.length === 0 ? (
          <EmptyState
            box
            icon="search"
            title={x.say('inv.ops.nomatch')}
            action={
              <ButtonLink href="/portefeuille/operations" variant="secondary">
                {x.say('inv.ops.nomatch.reset')}
              </ButtonLink>
            }
          >
            {noMatch()}
          </EmptyState>
        ) : (
          <>
            {banner && <div className="inv-wide-only">{banner}</div>}
            <div className="inv-wide-only">
              <OperationsTable
                rows={rows}
                texts={{
                  caption: x.say('inv.ops.caption'),
                  cols: {
                    date: x.say('inv.ops.col.date'),
                    fund: x.say('inv.ops.col.fund'),
                    op: x.say('inv.ops.col.op'),
                    units: x.say('inv.ops.col.units'),
                    nav: x.say('inv.ops.col.nav'),
                    amount: x.say('inv.ops.col.amount'),
                  },
                }}
                locale={x.l}
              />
            </div>
            <div className="inv-narrow-only">
              <OperationsEvents rows={rows} labelledBy="h-ops" locale={x.l} />
            </div>
          </>
        )}
        {rows.length > 0 && (
          <p className="iv-t-caption iv-muted">
            {x.say('inv.ops.note.fees')}
            {cumulative ? ` ${x.say('inv.ops.note.cumulative', { date: x.day(cumulative) })}` : ''}
          </p>
        )}
        {rows.length > 0 && examples.length > 0 && (
          <p className="iv-t-footnote iv-muted inv-ops__demo">
            <DemoTag locale={x.l} />
            <span>
              <span className="inv-wide-only">{x.say('inv.ops.demo')}</span>
              <span className="inv-narrow-only">{x.say('inv.ops.demo.short')}</span>
              {publishedText ? ` ${publishedText}` : ''}
            </span>
          </p>
        )}
        {rows.length > 0 && banner && <div className="inv-narrow-only">{banner}</div>}
        {rows.length > 0 && (
          <div className="inv-ops__exports--block inv-narrow-only">{exports(true)}</div>
        )}
      </section>

      {risk}
    </div>
  )
}
