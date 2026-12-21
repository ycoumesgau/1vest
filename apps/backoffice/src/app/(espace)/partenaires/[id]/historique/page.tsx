import './history.css'
import { ButtonLink, EmptyState, Icon, Select } from '@1vest/ui'
import Link from 'next/link'
import { firms } from '../../../../../lib/core'
import {
  byLines,
  HISTORY_BY,
  HISTORY_KINDS,
  HISTORY_PERIODS,
  type HistoryBy,
  type HistoryKind,
  type HistoryLine,
  type HistoryPage,
  type HistoryPeriod,
  type HistoryPiece,
  historyFormats,
  lineWords,
  linkHref,
  pageSpan,
  sourceText,
} from '../../../../../lib/firm-history'
import { type Words, words } from '../../../../../lib/say'
import { FilterForm, Pager } from '../../../_parts/client'
import { one, type Query } from '../../../_parts/frame'
import { Region } from '../../../_parts/region'
import { FirmRecord, refused, tabHref } from '../record'
import { HistoryExport } from './export'
import { HistorySearchInput } from './search'
import { EXPORT_SLOT } from './slot'

export const dynamic = 'force-dynamic'

/** A line's words: text, and the links D3 draws (« HEL-2026-T3 », « Convention, version 2 »). */
function Pieces({ pieces, id }: { pieces: HistoryPiece[]; id: string }) {
  return pieces.map((p, i) =>
    typeof p === 'string' ? (
      p
    ) : (
      // biome-ignore lint/suspicious/noArrayIndexKey: the pieces of a line never move.
      <Link key={i} className="iv-link" href={linkHref(id, p.link, tabHref)}>
        {p.text}
      </Link>
    ),
  )
}

/** One line of the table: when, what, by whom, from where (D3 v201 `BO-51-historique`). */
function Row({ line, id, w }: { line: HistoryLine; id: string; w: Words }) {
  const { say } = w
  const col = (key: string) => say(`bo.firm.hist.col.${key}`)
  const words = lineWords(line, historyFormats(w))
  const by = byLines(line.actor, say, line.forClient)
  return (
    <tr>
      <td className="iv-nowrap" data-label={col('at')}>
        {w.date(line.timed ? line.occurredAt : line.occurredAt.slice(0, 10))}
        {line.timed && <span className="bo-sub">{w.time(line.occurredAt)}</span>}
      </td>
      <td data-label={col('event')}>
        <Pieces pieces={words.event} id={id} />
        {words.detail.length > 0 && (
          <span className="bo-sub">
            <Pieces pieces={words.detail} id={id} />
          </span>
        )}
      </td>
      <td data-label={col('by')}>
        {by.name}
        {by.sub && <span className="bo-sub">{by.sub}</span>}
      </td>
      <td data-label={col('source')}>{sourceText(line, say)}</td>
    </tr>
  )
}

const count = (n: number, w: Words) =>
  w.say(n === 1 ? 'bo.firm.hist.count.one' : 'bo.firm.hist.count.many', { n })

/**
 * « 10 événements sur les 12 derniers mois. 38 depuis l'ouverture du cabinet, le 04/03/2024. »;
 * a filter or a search on: « 5 événements sur 10, filtrés : Relevés et paiements. » (D3 v201,
 * state 2), the count of the period kept.
 */
function caption(page: HistoryPage, period: HistoryPeriod, filters: string[], w: Words) {
  const { say } = w
  if (filters.length > 0) {
    return say('bo.firm.hist.caption.kept', {
      kept: count(page.total, w),
      count: page.inPeriod,
      filters: filters.join(', '),
    })
  }
  const since = page.openedOn
    ? say('bo.firm.hist.caption.opened', { count: count(page.all, w), date: w.date(page.openedOn) })
    : say('bo.firm.hist.caption.all', { count: count(page.all, w) })
  if (period === 'all') return since
  // « 38 depuis l'ouverture »: the count alone after the period's sentence.
  const opened = page.openedOn
    ? say('bo.firm.hist.caption.opened', { count: page.all, date: w.date(page.openedOn) })
    : say('bo.firm.hist.caption.all', { count: page.all })
  return `${say(`bo.firm.hist.caption.${period}`, { count: count(page.inPeriod, w) })} ${opened}`
}

/**
 * BO-51 « Historique » (D3 v201 `BO-51-historique`, `-etats`, `-390`; #572 step 3e): the firm's
 * lines of the register, newest first, read only, as `core` keeps them (`firms/:id/history`):
 * the search, « Événement », « Par » and « Période » are `core`'s, so that a page and its count
 * agree. « Exporter » downloads every line of the firm with the register's hashes (the owner's
 * choice, 7 December 2026).
 */
export default async function FirmHistory({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Query
}) {
  const { id } = await params
  const query = await searchParams
  const w = await words()
  const { say, locale } = w
  const kindAsked = one(query.evenement) ?? ''
  const byAsked = one(query.par) ?? ''
  const period: HistoryPeriod =
    HISTORY_PERIODS.find((p) => p === one(query.periode)) ?? HISTORY_PERIODS[0]
  const typed = (one(query.q) ?? '').trim().slice(0, 100)
  // A search from two characters, accents aside, as `core` reads it (D3 v201, state 8).
  const q = typed.normalize('NFD').replace(/\p{Diacritic}/gu, '').length >= 2 ? typed : ''
  const asked = Math.min(10_000, Math.max(1, Math.trunc(Number(one(query.page))) || 1))
  const by = HISTORY_BY.find((b) => b === byAsked) ?? null
  const ask: Record<string, string> = { period, page: String(asked), locale }
  if (by) ask.by = by
  if (q) ask.q = q
  const [read, first] = await Promise.all([firms.one(id), firms.history(id, { period, locale })])
  refused(read.status)
  // The kinds `core` serves this reader (the remuneration's are « Rémunération »'s readers').
  // Unreadable, the filters stay (state 6): every kind, until `core` answers.
  const kinds: HistoryKind[] = first.status === 200 ? first.body.kinds : [...HISTORY_KINDS]
  const kind = kinds.find((k) => k === kindAsked) ?? null
  if (kind) ask.kind = kind
  let history = kind || by || q || asked > 1 ? await firms.history(id, ask) : first
  // A page past the last (a filter narrowed): the last one.
  if (history.status === 200 && history.body.items.length === 0 && history.body.total > 0) {
    const last = Math.max(1, Math.ceil(history.body.total / history.body.perPage))
    history = await firms.history(id, { ...ask, page: String(last) })
  }
  refused(history.status)
  const page = history.status === 200 ? history.body : null
  const narrowed = Boolean(kind || by || q)
  const pages = page ? Math.max(1, Math.ceil(page.total / page.perPage)) : 1
  const href = tabHref(id, 'history')
  // The query a pager keeps; « Retirer les filtres » keeps the period alone.
  const kept = new URLSearchParams()
  if (kind) kept.set('evenement', kind)
  if (by) kept.set('par', by)
  if (period !== HISTORY_PERIODS[0]) kept.set('periode', period)
  if (q) kept.set('q', q)
  const clear = period === HISTORY_PERIODS[0] ? href : `${href}?periode=${period}`
  // « Effacer la recherche » keeps the filters; with a filter on, « Retirer les filtres ».
  const clearSearch = (() => {
    const keep = new URLSearchParams(kept)
    keep.delete('q')
    return keep.size ? `${href}?${keep.toString()}` : href
  })()
  const filters = [
    kind ? say(`bo.firm.hist.kind.${kind}`) : null,
    by ? say(`bo.firm.hist.by.${by}`) : null,
    q ? say('bo.firm.hist.caption.search', { q }) : null,
  ].filter((f): f is string => f !== null)
  const hidden = (names: string[]) =>
    names.map((n) => {
      const value = n === 'evenement' ? kind : n === 'par' ? by : n === 'periode' ? period : q
      return value ? <input key={n} type="hidden" name={n} value={value} /> : null
    })
  // « Sur les 12 derniers mois, tous événements » (D3 v201, state 3); with filters, each one named.
  const set = [kind && say(`bo.firm.hist.kind.${kind}`), by && say(`bo.firm.hist.by.${by}`)].filter(
    (v): v is string => Boolean(v),
  )
  const what = set.length
    ? set.map((v) => say('bo.firm.hist.empty.what.kind', { kind: v })).join(', ')
    : say('bo.firm.hist.empty.what.all')
  return (
    <FirmRecord
      id={id}
      firm={read.status === 200 ? read.body : null}
      tab="history"
      readable={read.status === 200}
      down={say('bo.firm.hist.unavailable')}
      // The export's failure has its own banner, above the filters (state 11): not the record's.
      query={one(query.erreur) === 'export' ? { ...query, erreur: undefined } : query}
      w={w}
    >
      <div className="bo-head bo51h-head">
        <p className="bo-lede">{say('bo.firm.hist.lead')}</p>
        <div className="bo-actions bo-actions--nowrap">
          <form method="get" className="iv-field bo-headsearch">
            <label className="iv-sr" htmlFor="bo51h-q">
              {say('bo.firm.hist.search')}
            </label>
            <div className="iv-input iv-input--search">
              <Icon name="search" size="sm" />
              <HistorySearchInput
                id="bo51h-q"
                defaultValue={typed}
                wide={say('bo.firm.hist.search')}
                narrow={say('bo.firm.hist.search.short')}
              />
            </div>
            {hidden(['evenement', 'par', 'periode'])}
          </form>
          <HistoryExport
            href={`${href}/export`}
            failedBefore={one(query.erreur) === 'export'}
            // No event at all: nothing to export (D3 v201, state 5); unreadable, it stays open.
            disabled={page?.all === 0}
            texts={{
              export: say('bo.audit.export'),
              busy: say('bo.audit.export.busy'),
              since: say('bo.firm.hist.export.since', { time: '{{time}}' }),
              failedTitle: say('bo.audit.export.failed.title'),
              failed: say('bo.firm.hist.export.failed'),
              retry: say('bo.audit.export.retry'),
              file: say('bo.firm.hist.export.file'),
            }}
            locale={locale}
          />
        </div>
      </div>
      <div id={EXPORT_SLOT} />
      <FilterForm className="bo-filters bo-filters--dense bo51h-filters">
        <Select
          className="bo51h-kind"
          name="evenement"
          label={say('bo.firm.hist.filter.kind')}
          defaultValue={kind ?? ''}
          options={[
            { value: '', label: say('bo.firm.hist.filter.kind.all') },
            ...kinds.map((value) => ({ value, label: say(`bo.firm.hist.kind.${value}`) })),
          ]}
          locale={locale}
        />
        <Select
          className="bo51h-by"
          name="par"
          label={say('bo.firm.hist.filter.by')}
          defaultValue={by ?? ''}
          options={[
            { value: '', label: say('bo.firm.hist.by.all') },
            ...HISTORY_BY.map((value: HistoryBy) => ({
              value,
              label: say(`bo.firm.hist.by.${value}`),
            })),
          ]}
          locale={locale}
        />
        <Select
          className="bo51h-period"
          name="periode"
          label={say('bo.firm.hist.filter.period')}
          defaultValue={period}
          options={HISTORY_PERIODS.map((value) => ({
            value,
            label: say(`bo.firm.hist.period.${value}`),
          }))}
          locale={locale}
        />
        {hidden(['q'])}
      </FilterForm>
      {!page && (
        // D3 v201, state 6: the filters stay, the table gives way.
        <div role="alert">
          <EmptyState
            icon="error"
            title={say('bo.firm.hist.unavailable')}
            headingLevel="h2"
            box
            action={
              <ButtonLink as={Link} variant="secondary" href={kept.size ? `${href}?${kept}` : href}>
                {say('bo.firm.hist.retry')}
              </ButtonLink>
            }
          >
            {say('bo.firm.hist.unavailable.text')}
          </EmptyState>
        </div>
      )}
      {page && page.total === 0 && (
        <div className="iv-box">
          {page.all === 0 ? (
            <EmptyState
              icon="document"
              title={
                page.openedOn
                  ? say('bo.firm.hist.empty.none', { date: w.date(page.openedOn) })
                  : say('bo.firm.hist.empty.none.undated')
              }
            >
              {say('bo.firm.hist.empty.none.text')}
            </EmptyState>
          ) : narrowed ? (
            <EmptyState
              icon="search"
              title={
                q ? say('bo.firm.hist.empty.filtered.q', { q }) : say('bo.firm.hist.empty.filtered')
              }
              action={
                <ButtonLink as={Link} variant="secondary" href={kind || by ? clear : clearSearch}>
                  {say(kind || by ? 'bo.firm.hist.empty.clear' : 'bo.firm.hist.empty.clear.q')}
                </ButtonLink>
              }
            >
              {/* « Changez la recherche » only when there is one; filters alone (D3 v202, #851). */}
              {q
                ? say(`bo.firm.hist.empty.filtered.${period}`, { what })
                : say('bo.firm.hist.empty.filters.text')}
            </EmptyState>
          ) : (
            <EmptyState
              icon="clock"
              title={say(`bo.firm.hist.empty.period.${period === '30d' ? '30d' : '12m'}`)}
              action={
                <ButtonLink as={Link} variant="secondary" href={`${href}?periode=all`}>
                  {say('bo.firm.hist.empty.period.all')}
                </ButtonLink>
              }
            >
              {say('bo.firm.hist.empty.period.text', {
                date: page.lastOn ? w.date(page.lastOn) : '',
              })}
            </EmptyState>
          )}
        </div>
      )}
      {page && page.total > 0 && (
        <Region cls="iv-datatable-wrap" by="bo51h-titre">
          <table className="iv-datatable iv-datatable--compact iv-datatable--dense iv-datatable--stack bo-histtable bo51-stack">
            <caption id="bo51h-titre">
              {say('bo.firm.hist.title')}
              <small>
                {caption(page, period, filters, w)}
                {narrowed && (
                  <>
                    {' '}
                    <Link className="iv-link" href={clear}>
                      {say('bo.firm.hist.empty.clear')}
                    </Link>
                  </>
                )}
              </small>
            </caption>
            <thead>
              <tr>
                <th scope="col" className="bo51h-at">
                  {say('bo.firm.hist.col.at')}
                </th>
                <th scope="col">{say('bo.firm.hist.col.event')}</th>
                <th scope="col" className="bo51h-by-col">
                  {say('bo.firm.hist.col.by')}
                </th>
                <th scope="col" className="bo51h-source">
                  {say('bo.firm.hist.col.source')}
                </th>
              </tr>
            </thead>
            <tbody>
              {page.items.map((line) => (
                <Row key={line.id} line={line} id={id} w={w} />
              ))}
            </tbody>
          </table>
        </Region>
      )}
      {page && page.total > 0 && (
        <div className="bo-pager">
          <p className="iv-t-footnote iv-muted">
            {say(
              // Filtered, the caption says « 5 sur 10 »: the line counts the lines kept alone.
              narrowed
                ? 'bo.firm.hist.lines.kept'
                : period === 'all'
                  ? 'bo.firm.hist.lines.all'
                  : 'bo.firm.hist.lines',
              pageSpan(Math.min(page.page, pages), page.perPage, page.total),
            )}
          </p>
          {pages > 1 && (
            <Pager
              label={say('bo.firm.hist.pages')}
              current={Math.min(page.page, pages)}
              total={pages}
              query={kept.toString()}
              locale={locale}
            />
          )}
        </div>
      )}
      <div className="bo-cols bo-cols--2">
        {/* At phone width the frame keeps the firm's note alone (D3 v201 `BO-51-historique-390`). */}
        <p className="iv-note bo51h-note-lines">
          <Icon name="info" />
          <span>{say('bo.firm.hist.note')}</span>
        </p>
        <p className="iv-note">
          <Icon name="lock" />
          <span>{say('bo.firm.hist.note.firm')}</span>
        </p>
      </div>
    </FirmRecord>
  )
}
