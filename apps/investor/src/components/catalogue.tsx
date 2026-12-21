'use client'

import { type Locale, type MessageKey, t } from '@1vest/i18n'
import {
  EmptyState,
  FundCard,
  fill,
  Icon,
  Note,
  RiskIndicator,
  SegmentedControl,
  Select,
} from '@1vest/ui'
import NextLink from 'next/link'
import { type ReactNode, useId, useState } from 'react'
import { type Card, FORMS, type Form, type Group, shown, type View } from '../lib/catalogue'

/** Closed funds shown before « Afficher les 30 autres fonds fermés » (D1 `CatalogueTous`). */
const CLOSED_FIRST = 3

/**
 * INV-30 « Souscrire » (D1 `Catalogue`, `CatalogueTous`, `CatalogueAucun`, `CatalogueVide`,
 * `CatalogueVideOuverts`, `MCatalogue`): the
 * funds open to the session first; every fund on demand, in three counted sections (open,
 * reserved to other investors, closed); a type of fund and a name narrow them as one types, the
 * count found told to screen readers; R1 under the list.
 */
export function Catalogue({
  cards,
  total,
  view: first,
  banner,
  locale,
}: {
  cards: Card[]
  /** Every fund of the catalogue: « 41 fonds, dont les fonds fermés… ». */
  total: number
  view: View
  banner?: ReactNode
  locale: Locale
}) {
  const say = (key: MessageKey, values?: Record<string, string | number>) =>
    values ? fill(t(key, locale), values) : t(key, locale)
  const [view, setView] = useState<View>(first)
  const [form, setForm] = useState<Form | ''>('')
  const [query, setQuery] = useState('')
  const [allClosed, setAllClosed] = useState(false)
  const search = useId()
  const heading = useId()
  // After the view changes, the first heading of the list takes the focus.
  const toList = () =>
    setTimeout(() => document.querySelector<HTMLElement>(`[data-list="${heading}"] h2`)?.focus())
  const found = shown(cards, view, form, query)
  const filtered = Boolean(form || query.trim())
  // Nothing to list with no filter set (D1 v188): no fund at all (`CatalogueVide`), or none open
  // to the session (`CatalogueVideOuverts`). Then nothing to narrow, and no adviser banner.
  const bare = !filtered && shown(cards, view, '', '').length === 0
  const nothing = bare && total === 0
  const simulated = found.filter((c) => c.simulated).map((c) => c.name)
  const choose = (next: View) => {
    setView(next)
    const url = new URL(window.location.href)
    if (next === 'all') url.searchParams.set('vue', 'tous')
    else url.searchParams.delete('vue')
    window.history.replaceState(null, '', url)
  }
  const clear = () => {
    setForm('')
    setQuery('')
  }

  const grid = (list: Card[]) => (
    <div className="inv-cat-grid">
      {list.map((card) => (
        <FundCard
          key={card.id}
          name={card.name}
          href={card.href}
          linkAs={NextLink}
          assetClass={card.line}
          family={card.family ?? undefined}
          locale={locale}
          status={card.badge}
          description={card.summary}
          facts={card.facts.map((fact) => ({
            label: fact.label,
            value:
              fact.risk != null ? (
                <RiskIndicator level={fact.risk} compact locale={locale} />
              ) : (
                fact.value
              ),
          }))}
          asOf={card.asOf}
          why={card.why}
          whyIcon={card.whyIcon}
          action={
            <NextLink
              className={
                card.action.primary
                  ? 'iv-button iv-button--primary iv-button--sm'
                  : card.action.secondary
                    ? 'iv-button iv-button--secondary iv-button--sm'
                    : 'iv-button iv-button--tertiary iv-button--sm'
              }
              href={card.href}
            >
              {card.action.label}
            </NextLink>
          }
        />
      ))}
    </div>
  )

  const groups: { group: Group; title: MessageKey; count: (n: number) => string }[] = [
    {
      group: 'open',
      title: 'inv.cat.group.open',
      count: (n) => (n === 1 ? say('inv.cat.count.one') : say('inv.cat.count', { n })),
    },
    {
      group: 'reserved',
      title: 'inv.cat.group.reserved',
      count: (n) => say('inv.cat.count.reserved', { n }),
    },
    {
      group: 'closed',
      title: 'inv.cat.group.closed',
      count: (n) => say('inv.cat.count.closed', { n }),
    },
  ]

  /** What was asked, in the words of `CatalogueAucun`. */
  const none = () => {
    const values = { form, query: query.trim(), n: total }
    const which = form && query.trim() ? 'both' : form ? 'form' : 'query'
    return say(`inv.cat.none.${view === 'open' ? 'open' : 'all'}.${which}`, values)
  }

  const after = (
    <>
      <p className="iv-t-caption iv-muted inv-cat-r1">{say('inv.risk')}</p>
      {simulated.length > 0 && (
        <Note>{say('inv.cat.simulated', { names: simulated.join(', ') })}</Note>
      )}
    </>
  )

  return (
    <div className="inv-page" data-list={heading}>
      {!bare && banner}
      {!nothing && (
        <div className="inv-cat-filters">
          <SegmentedControl
            label={say('inv.cat.view')}
            options={[
              { value: 'open', label: say('inv.cat.view.open') },
              { value: 'all', label: say('inv.cat.view.all') },
            ]}
            value={view}
            onChange={choose}
          />
          {!bare && (
            <>
              <span className="inv-cat-spacer" />
              <div className="inv-cat-pick">
                <Select
                  label={say('inv.cat.type')}
                  value={form}
                  onChange={(e) => setForm(e.target.value as Form | '')}
                  options={[
                    { value: '', label: say('inv.cat.type.all') },
                    ...FORMS.map((f) => ({ value: f, label: f })),
                  ]}
                  locale={locale}
                />
                <div className="iv-field">
                  <label className="iv-field__label" htmlFor={search}>
                    <span className="inv-wide-only">{say('inv.cat.search')}</span>
                    <span className="inv-narrow-only">{say('inv.cat.search.short')}</span>
                  </label>
                  <div className="iv-input iv-input--search">
                    <Icon name="search" size="sm" />
                    <input
                      id={search}
                      type="search"
                      placeholder={say('inv.cat.search.placeholder')}
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}
      <p className="iv-sr" aria-live="polite">
        {filtered &&
          (found.length === 1
            ? say('inv.cat.found.one')
            : say('inv.cat.found', { n: found.length }))}
      </p>

      {nothing ? (
        <EmptyState
          icon="folder"
          title={say('inv.cat.empty')}
          headingLevel="h2"
          box
          action={
            <NextLink className="iv-button iv-button--secondary" href="/portefeuille">
              {say('inv.cat.empty.portfolio')}
            </NextLink>
          }
        >
          {say('inv.cat.empty.body')}
        </EmptyState>
      ) : bare ? (
        <EmptyState
          icon="clock"
          title={say('inv.cat.empty.open')}
          headingLevel="h2"
          box
          action={
            <button
              type="button"
              className="iv-button iv-button--secondary"
              onClick={() => {
                choose('all')
                toList()
              }}
            >
              {say('inv.cat.empty.open.see')}
            </button>
          }
        >
          {say('inv.cat.empty.open.body')}
        </EmptyState>
      ) : found.length === 0 ? (
        <EmptyState
          icon="search"
          title={say(view === 'open' ? 'inv.cat.none.open' : 'inv.cat.none')}
          headingLevel="h2"
          box
          action={
            <div className="inv-cat-none">
              <button type="button" className="iv-button iv-button--secondary" onClick={clear}>
                {say('inv.cat.clear')}
              </button>
              {view === 'open' && (
                <button
                  type="button"
                  className="iv-button iv-button--tertiary"
                  onClick={() => {
                    choose('all')
                    toList()
                  }}
                >
                  {say('inv.cat.search.all')}
                </button>
              )}
            </div>
          }
        >
          {none()}
        </EmptyState>
      ) : view === 'open' ? (
        <section className="inv-stack" aria-labelledby={heading}>
          <h2 className="iv-t-title-3" id={heading}>
            {say('inv.cat.open.title')}
          </h2>
          {grid(found)}
          {after}
        </section>
      ) : (
        <>
          {groups.map(({ group, title, count }) => {
            const list = found.filter((c) => c.group === group)
            if (list.length === 0) return null
            const cut = group === 'closed' && !allClosed && !filtered && list.length > CLOSED_FIRST
            return (
              <section key={group} className="inv-stack" aria-labelledby={`${heading}-${group}`}>
                <div>
                  <h2 className="iv-t-title-3" id={`${heading}-${group}`} tabIndex={-1}>
                    {say(title)}
                  </h2>
                  <p className="iv-t-subhead iv-muted">{count(list.length)}</p>
                </div>
                {grid(cut ? list.slice(0, CLOSED_FIRST) : list)}
                {cut && (
                  <button
                    type="button"
                    className="iv-button iv-button--secondary inv-cat-start"
                    onClick={() => setAllClosed(true)}
                  >
                    {list.length - CLOSED_FIRST === 1
                      ? say('inv.cat.closed.more.one')
                      : say('inv.cat.closed.more', { n: list.length - CLOSED_FIRST })}
                  </button>
                )}
              </section>
            )
          })}
          {after}
        </>
      )}

      {view === 'open' && found.length > 0 && (
        <section className="iv-box inv-cat-more" aria-labelledby={`${heading}-more`}>
          <div>
            <h2 className="iv-t-headline" id={`${heading}-more`}>
              {say('inv.cat.more.title')}
            </h2>
            <p className="iv-t-subhead iv-muted">{say('inv.cat.more', { n: total })}</p>
          </div>
          <button
            type="button"
            className="iv-button iv-button--secondary iv-button--sm"
            onClick={() => {
              choose('all')
              toList()
            }}
          >
            {say('inv.cat.more.action')}
          </button>
        </section>
      )}
    </div>
  )
}
