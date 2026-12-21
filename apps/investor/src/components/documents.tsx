'use client'

import type { Locale } from '@1vest/i18n'
import { AppTabs, DocumentRow, EmptyState, List, Select, StatusBanner, TextField } from '@1vest/ui'
import NextLink from 'next/link'
import { useState } from 'react'

export type Doc = {
  id: string
  title: string
  type: string
  meta: string
  /** The line on a phone, without the type (D1 v227 `MDocuments`). */
  metaShort: string
  fundId: string | null
  category: string
  year: string | null
  fresh: boolean
}

type Option = { value: string; label: string }

type Tab = {
  intro: string
  docs: Doc[]
  /** The tab has no document at all (not one the filters leave out). */
  empty: { title: string; body?: string }
  funds: Option[]
  allFunds: string
  types: Option[]
  years: string[]
  other: { title: string; body: string }
}

type Texts = {
  tabs: string
  mine: string
  funds: string
  search: string
  searchHint: string
  fund: string
  type: string
  typeAll: string
  year: string
  yearAll: string
  count: string
  countOne: string
  countNone: string
  none: string
  noneBody: string
}

/**
 * INV-80 (D1 `Documents`, `DocumentsFonds`): « Mes documents » and « Documents des fonds », each
 * with its search in the titles and its filters by fund, type and year; the open tab and the
 * fund chosen are kept in the address, so « Tous les documents du fonds » of a position opens
 * the second tab on its fund.
 */
export function DocumentsView({
  mine,
  funds,
  tab: firstTab,
  fund: firstFund,
  texts,
  locale,
}: {
  mine: Tab
  funds: Tab
  tab: 'mine' | 'funds'
  fund: string
  texts: Texts
  locale: Locale
}) {
  const [tab, setTab] = useState(firstTab)
  const open = (id: string) => {
    const next = id === 'funds' ? 'funds' : 'mine'
    setTab(next)
    try {
      window.history.replaceState(null, '', next === 'funds' ? '?onglet=fonds' : '?')
    } catch {
      // The address is a convenience; the tab opens all the same.
    }
  }
  return (
    <div className="inv-docs-tabs">
      <AppTabs
        label={texts.tabs}
        value={tab}
        onChange={open}
        tabs={[
          {
            id: 'mine',
            label: texts.mine,
            panel: <Panel key="mine" tab={mine} fund="" texts={texts} locale={locale} />,
          },
          {
            id: 'funds',
            label: texts.funds,
            panel: (
              <Panel
                key="funds"
                tab={funds}
                fund={firstTab === 'funds' ? firstFund : ''}
                wide
                texts={texts}
                locale={locale}
              />
            ),
          },
        ]}
        locale={locale}
      />
    </div>
  )
}

function Panel({
  tab,
  fund: firstFund,
  wide,
  texts,
  locale,
}: {
  tab: Tab
  fund: string
  /** The funds' tab: its « Fonds » box holds a fund's full name (D1 v227 `DocumentsFonds`). */
  wide?: boolean
  texts: Texts
  locale: Locale
}) {
  const [query, setQuery] = useState('')
  const [fund, setFund] = useState(tab.funds.some((f) => f.value === firstFund) ? firstFund : '')
  const [type, setType] = useState('')
  const [year, setYear] = useState('')
  const words = query.trim().toLocaleLowerCase(locale)
  const shown = tab.docs.filter(
    (doc) =>
      (!words || doc.title.toLocaleLowerCase(locale).includes(words)) &&
      (!fund || doc.fundId === fund) &&
      (!type || doc.category === type) &&
      (!year || doc.year === year),
  )
  const count =
    shown.length === 0
      ? texts.countNone
      : shown.length === 1
        ? texts.countOne
        : texts.count.replace('{{n}}', String(shown.length))
  return (
    <div className="inv-stack inv-gap20">
      <p className="iv-t-subhead iv-muted inv-flat">{tab.intro}</p>
      <div className="iv-hstack inv-filters">
        <TextField
          className="inv-filters__search"
          label={texts.search}
          icon="search"
          type="search"
          placeholder={texts.searchHint}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          locale={locale}
        />
        <Select
          className={`inv-filters__fund${wide ? ' inv-filters__fund--wide' : ''}`}
          label={texts.fund}
          options={[{ value: '', label: tab.allFunds }, ...tab.funds]}
          value={fund}
          onChange={(event) => setFund(event.target.value)}
          locale={locale}
        />
        <Select
          className="inv-filters__type"
          label={texts.type}
          options={[{ value: '', label: texts.typeAll }, ...tab.types]}
          value={type}
          onChange={(event) => setType(event.target.value)}
          locale={locale}
        />
        <Select
          className="inv-filters__year"
          label={texts.year}
          options={[
            { value: '', label: texts.yearAll },
            ...tab.years.map((y) => ({ value: y, label: y })),
          ]}
          value={year}
          onChange={(event) => setYear(event.target.value)}
          locale={locale}
        />
      </div>
      <section className="inv-stack inv-gap8" aria-labelledby="h-liste">
        <h2 className="iv-t-headline" id="h-liste" aria-live="polite">
          {count}
        </h2>
        {shown.length > 0 ? (
          <List>
            {shown.map((doc) => (
              <DocumentRow
                key={doc.id}
                title={doc.title}
                type={doc.type}
                meta={
                  <>
                    <span className="inv-wide-only">{doc.meta}</span>
                    <span className="inv-narrow-only">{doc.metaShort}</span>
                  </>
                }
                href={`/documents/${doc.id}`}
                linkAs={NextLink}
                fresh={doc.fresh}
                locale={locale}
              />
            ))}
          </List>
        ) : (
          <EmptyState
            box
            icon="folder"
            title={tab.docs.length > 0 ? texts.none : tab.empty.title}
            headingLevel="h3"
          >
            {tab.docs.length > 0 ? texts.noneBody : tab.empty.body}
          </EmptyState>
        )}
      </section>
      <StatusBanner wide icon="folder" title={tab.other.title} locale={locale}>
        {tab.other.body}
      </StatusBanner>
    </div>
  )
}
