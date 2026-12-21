'use client'

import type { Locale } from '@1vest/i18n'
import { Badge, Button, EmptyState, Icon, SearchField, Select } from '@1vest/ui'
import NextLink from 'next/link'
import { useMemo, useState } from 'react'

/**
 * INV-22's list (D1 `Transparence`, « Lignes détenues à travers vos fonds »): the lines `core`
 * gives, already sorted by estimated exposure, filtered here by fund and by name. Every text and
 * figure is written by the page's server; this only filters.
 */
export type LookRow = {
  key: string
  name: string
  /** « Nom de code », « À travers 2 fonds », or nothing. */
  note: string | null
  sector: string
  country: string
  /** Each fund's weight, and its own estimate when the line's funds do not all give one. */
  funds: {
    id: string
    name: string
    weight: string
    exposure?: string | null
  }[]
  /** « ≈ 6 952 € », or null when no fund gives an estimate. */
  exposure: string | null
  /**
   * Under the line's name, why it has no estimate (D1 v242: « Poids non publié : exposition non
   * estimée »); the numeric cells carry their value only.
   */
  estimateNote: string | null
  source: { label: string; href: string | null }
}

export function LookThroughList({
  rows,
  funds,
  words,
  footnote,
  locale,
}: {
  rows: LookRow[]
  funds: { id: string; name: string }[]
  words: {
    fund: string
    all: string
    search: string
    placeholder: string
    caption: string
    captionNote: string
    cols: {
      name: string
      sector: string
      fund: string
      weight: string
      exposure: string
      source: string
    }
    estimate: string
    noEstimate: string
    searchEmpty: { title: string; body: string; clear: string }
  }
  /** « 2 lignes sans estimation… » under the table, when some line has none. */
  footnote: string | null
  locale: Locale
}) {
  const [fund, setFund] = useState('')
  const [query, setQuery] = useState('')
  const shown = useMemo(() => {
    const q = query.trim().toLocaleLowerCase(locale)
    return rows.filter(
      (r) =>
        (!fund || r.funds.some((f) => f.id === fund)) &&
        (!q || r.name.toLocaleLowerCase(locale).includes(q)),
    )
  }, [rows, fund, query, locale])
  return (
    <section className="inv-lt-list">
      <div className="iv-hstack inv-lt-filters">
        <Select
          label={words.fund}
          value={fund}
          onChange={(e) => setFund(e.target.value)}
          options={[
            { value: '', label: words.all },
            ...funds.map((f) => ({ value: f.id, label: f.name })),
          ]}
          className="inv-lt-field"
          locale={locale}
        />
        <SearchField
          label={words.search}
          showLabel
          value={query}
          onChange={setQuery}
          onClear={() => setQuery('')}
          placeholder={words.placeholder}
          className="inv-lt-field"
          locale={locale}
        />
      </div>
      {shown.length === 0 && query.trim() !== '' ? (
        <EmptyState
          box
          icon="search"
          headingLevel="h3"
          title={words.searchEmpty.title}
          action={
            <p>
              <Button variant="secondary" size="sm" onClick={() => setQuery('')}>
                {words.searchEmpty.clear}
              </Button>
            </p>
          }
        >
          {words.searchEmpty.body.replace('{{query}}', query.trim())}
        </EmptyState>
      ) : (
        <>
          {/* biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div */}
          <div
            className="iv-datatable-wrap"
            // biome-ignore lint/a11y/noNoninteractiveTabindex: a region that scrolls takes the focus
            tabIndex={0}
            role="region"
            aria-labelledby="inv-lt-cap"
          >
            <table className="iv-datatable iv-datatable--stack iv-datatable--fixed iv-datatable--tight">
              <caption id="inv-lt-cap">
                {words.caption}
                <small>{words.captionNote}</small>
              </caption>
              <thead>
                <tr>
                  <th scope="col" style={{ width: 144 }}>
                    {words.cols.name}
                  </th>
                  <th scope="col" style={{ width: 182 }}>
                    {words.cols.sector}
                  </th>
                  <th scope="col">{words.cols.fund}</th>
                  <th scope="col" className="is-num" style={{ width: 84 }}>
                    {words.cols.weight}
                  </th>
                  <th scope="col" className="is-num" style={{ width: 106 }}>
                    {words.cols.exposure}
                  </th>
                  <th scope="col" style={{ width: 206 }}>
                    {words.cols.source}
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.key}>
                    <td data-label={words.cols.name}>
                      <b>{r.name}</b>
                      {r.note && (
                        <>
                          <br />
                          <span className="iv-t-caption iv-muted">{r.note}</span>
                        </>
                      )}
                      {r.estimateNote && (
                        <>
                          <br />
                          <span className="iv-t-caption iv-muted">{r.estimateNote}</span>
                        </>
                      )}
                    </td>
                    <td data-label={words.cols.sector}>
                      {r.sector}
                      <br />
                      <span className="iv-muted">{r.country}</span>
                    </td>
                    <td data-label={words.cols.fund}>
                      {r.funds.map((f, i) => (
                        <span key={f.id}>
                          {i > 0 && <br />}
                          {f.name}
                        </span>
                      ))}
                    </td>
                    <td className="is-num" data-label={words.cols.weight}>
                      {r.funds.map((f, i) => (
                        <span key={f.id}>
                          {i > 0 && <br />}
                          {f.weight}
                        </span>
                      ))}
                    </td>
                    <td className="is-num" data-label={words.cols.exposure}>
                      {r.funds.some((f) => f.exposure !== undefined) ? (
                        // Funds that do not all give an estimate: each fund's, beside its weight.
                        r.funds.map((f, i) => (
                          <span key={f.id}>
                            {i > 0 && <br />}
                            {f.exposure ?? <span className="iv-muted">{words.noEstimate}</span>}
                          </span>
                        ))
                      ) : r.exposure ? (
                        <>
                          {r.exposure}
                          <br />
                          <Badge tone="plain">{words.estimate}</Badge>
                        </>
                      ) : (
                        <span className="iv-muted">{words.noEstimate}</span>
                      )}
                    </td>
                    <td data-label={words.cols.source}>
                      {r.source.href ? (
                        <NextLink className="iv-source" href={r.source.href}>
                          <Icon name="document" />
                          <span>{r.source.label}</span>
                        </NextLink>
                      ) : (
                        <span className="iv-muted">{r.source.label}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {footnote && <p className="iv-t-caption iv-muted">{footnote}</p>}
        </>
      )}
    </section>
  )
}
