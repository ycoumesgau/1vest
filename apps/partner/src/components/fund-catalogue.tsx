'use client'

import { type Locale, type MessageKey, t } from '@1vest/i18n'
import {
  Button,
  ButtonLink,
  EmptyState,
  FundCard,
  fill,
  IconButton,
  Menu,
  RiskIndicator,
  SearchField,
  SegmentedControl,
  Select,
} from '@1vest/ui'
import NextLink from 'next/link'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { type Card, closedCount, folded, KINDS, openCount } from '../lib/catalogue'

/** The closed funds shown before « Afficher les N autres fonds fermés » (D2 v137, state 1). */
const FIRST_CLOSED = 4

type View = 'open' | 'all'

/** The phone's width (D2 v137, PAR-40 · États 4 and 5): « Ouverts », the type behind a button. */
const PHONE = '(max-width: 599.98px)'
const subscribe = (done: () => void) => {
  const media = window.matchMedia(PHONE)
  media.addEventListener('change', done)
  return () => media.removeEventListener('change', done)
}
const usePhone = () =>
  useSyncExternalStore(
    subscribe,
    () => window.matchMedia(PHONE).matches,
    () => false,
  )

/**
 * PAR-40 « Fonds » (D2 v137): the open funds, or every fund with the closed ones those of the
 * firm's clients first; a type and a search narrow both lists. The cards are written on the
 * server; this part only chooses which to show.
 */
export function FundCatalogue({
  open,
  closed,
  initial,
  locale,
}: {
  open: Card[]
  closed: Card[]
  initial: View
  locale: Locale
}) {
  const [view, setView] = useState<View>(initial)
  const [kind, setKind] = useState('')
  const [query, setQuery] = useState('')
  const [more, setMore] = useState(false)
  const [typeMenu, setTypeMenu] = useState(false)
  const typeBox = useRef<HTMLDivElement>(null)
  const phone = usePhone()
  useEffect(() => {
    if (!typeMenu) return
    const away = (event: MouseEvent | KeyboardEvent) => {
      if (
        event instanceof KeyboardEvent
          ? event.key !== 'Escape'
          : typeBox.current?.contains(event.target as Node)
      )
        return
      setTypeMenu(false)
    }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', away)
    typeBox.current?.querySelector<HTMLElement>('[role="menuitemradio"]')?.focus()
    return () => {
      document.removeEventListener('mousedown', away)
      document.removeEventListener('keydown', away)
    }
  }, [typeMenu])
  const say = (key: MessageKey, values: Record<string, string | number> = {}) =>
    fill(t(key, locale), Object.fromEntries(Object.entries(values).map(([k, v]) => [k, String(v)])))
  const wanted = folded(query)
  const keep = (c: Card) =>
    (!kind || c.kinds.includes(kind)) && (!wanted || c.search.includes(wanted))
  const shownOpen = open.filter(keep)
  const shownClosed = closed.filter(keep)
  const narrowed = Boolean(kind || wanted)
  const clear = () => {
    setQuery('')
    setKind('')
  }

  const card = (c: Card) => (
    <FundCard
      key={c.id}
      name={c.name}
      href={`/fonds/${c.id}`}
      linkAs={NextLink}
      assetClass={c.line}
      family={c.family ?? undefined}
      locale={locale}
      status={c.badge}
      description={c.description ?? undefined}
      facts={c.facts.map((f) => ({
        label: f.label,
        value: f.risk != null ? <RiskIndicator level={f.risk} compact locale={locale} /> : f.value,
      }))}
      asOf={
        c.asOf.length > 0
          ? c.asOf.map((line, i) => (
              <span key={line}>
                {i > 0 && <br />}
                {line}
              </span>
            ))
          : undefined
      }
      why={c.why?.text}
      whyIcon={c.why?.icon}
      action={
        <ButtonLink
          as={NextLink}
          href={c.action.href}
          variant={c.action.primary ? 'primary' : 'tertiary'}
          size="sm"
          className="par-funds__action"
        >
          {c.action.label}
        </ButtonLink>
      }
    />
  )

  const toAll = () => {
    setView('all')
    setMore(false)
  }

  const noHit = (all: boolean) => (
    <EmptyState
      box
      icon="search"
      title={say(all ? 'partner.funds.nohit.title.all' : 'partner.funds.nohit.title', {
        query: query.trim() || (kind ?? ''),
      })}
      action={
        <div className="iv-hstack par-funds__nohit">
          {!all && (
            <Button variant="secondary" onClick={toAll}>
              {say('partner.funds.nohit.all')}
            </Button>
          )}
          <Button variant="tertiary" onClick={clear}>
            {say('partner.funds.nohit.clear')}
          </Button>
        </div>
      }
    >
      {all ? null : say('partner.funds.nohit.body')}
    </EmptyState>
  )

  const risk = <p className="iv-t-caption iv-muted par-funds__risk">{say('inv.risk')}</p>

  const openView = () => {
    // State 2: open funds, none of them in the firm's agreement.
    if (!narrowed && open.length > 0 && !open.some((c) => c.openToFirm))
      return (
        <EmptyState
          box
          icon="lock"
          title={say('partner.funds.none.title')}
          action={
            <Button variant="secondary" onClick={toAll}>
              {say('partner.funds.none.all')}
            </Button>
          }
        >
          {say('partner.funds.none.body')}
        </EmptyState>
      )
    if (narrowed && shownOpen.length === 0) return noHit(false)
    return (
      <>
        <section className="iv-vstack par-funds__list" aria-labelledby="h-open">
          <div>
            <h2 className="iv-t-title-3 par-funds__heading" id="h-open">
              {say('partner.funds.open')}
            </h2>
            <p className="iv-t-subhead iv-muted">{openCount(shownOpen, locale)}</p>
          </div>
          <div className="par-funds__grid">{shownOpen.map(card)}</div>
          {risk}
        </section>
        {closed.length > 0 && (
          <section className="iv-box par-funds__more" aria-labelledby="h-closed">
            <div className="par-funds__more-text">
              <h2 className="iv-t-headline" id="h-closed">
                {say('partner.funds.closed.box')}
              </h2>
              <p className="iv-t-subhead iv-muted">{closedCount(closed, 'count', locale)}</p>
            </div>
            <Button variant="secondary" size="sm" onClick={toAll}>
              {say('partner.funds.closed.show')}
            </Button>
          </section>
        )}
      </>
    )
  }

  const allView = () => {
    if (narrowed && shownOpen.length === 0 && shownClosed.length === 0) return noHit(true)
    const listed = more ? shownClosed : shownClosed.slice(0, FIRST_CLOSED)
    const rest = shownClosed.length - listed.length
    return (
      <>
        {shownOpen.length > 0 && (
          <section
            className="iv-box par-funds__more par-funds__more--open"
            aria-labelledby="h-open"
          >
            <div className="par-funds__more-text">
              <h2 className="iv-t-headline" id="h-open">
                {say('partner.funds.open')}
              </h2>
              <p className="iv-t-subhead iv-muted">
                {say('partner.funds.open.same', { count: openCount(shownOpen, locale) })}
              </p>
            </div>
          </section>
        )}
        {shownClosed.length > 0 && (
          <section className="iv-vstack par-funds__list" aria-labelledby="h-closed">
            <div>
              <h2 className="iv-t-title-3 par-funds__heading" id="h-closed">
                {say('partner.funds.closed')}
              </h2>
              <p className="iv-t-subhead iv-muted">
                {phone
                  ? say('partner.funds.closed.phone', {
                      count: closedCount(shownClosed, 'count', locale),
                    })
                  : closedCount(shownClosed, 'first', locale)}
              </p>
            </div>
            <div className="par-funds__grid">{listed.map(card)}</div>
            {rest > 0 && (
              <Button variant="secondary" className="par-funds__rest" onClick={() => setMore(true)}>
                {say('partner.funds.closed.more', { count: rest })}
              </Button>
            )}
            {risk}
          </section>
        )}
      </>
    )
  }

  return (
    <>
      <div className="par-funds__tools">
        <SegmentedControl<View>
          label={say('partner.funds.view')}
          options={[
            {
              value: 'open',
              label: say(phone ? 'partner.funds.view.open.short' : 'partner.funds.view.open'),
            },
            { value: 'all', label: say('partner.funds.view.all') },
          ]}
          value={view}
          onChange={(v) => {
            setView(v)
            setMore(false)
          }}
        />
        <span className="par-funds__gap" />
        {!phone && (
          <Select
            label={say('partner.funds.type')}
            className="par-funds__type"
            value={kind}
            onChange={(event) => setKind(event.target.value)}
            options={[
              { value: '', label: say('partner.funds.type.all') },
              ...KINDS.map((k) => ({ value: k, label: k })),
            ]}
            locale={locale}
          />
        )}
        <div className="iv-hstack par-funds__find">
          <SearchField
            label={say('partner.funds.search')}
            showLabel={!phone}
            placeholder={
              phone ? say('partner.funds.search') : say('partner.funds.search.placeholder')
            }
            className="par-funds__search"
            value={query}
            onChange={setQuery}
            onClear={() => setQuery('')}
            locale={locale}
          />
          {phone && (
            <div className="par-more" ref={typeBox}>
              <IconButton
                icon="filter"
                label={kind ? `${say('partner.funds.type')}, ${kind}` : say('partner.funds.type')}
                aria-haspopup="menu"
                aria-expanded={typeMenu}
                onClick={() => setTypeMenu((o) => !o)}
              />
              {typeMenu && (
                <div className="par-more__menu">
                  <Menu
                    label={say('partner.funds.type')}
                    items={['', ...KINDS].map((k) => ({
                      label: k || say('partner.funds.type.all'),
                      checked: kind === k,
                      onSelect: () => {
                        setKind(k)
                        setTypeMenu(false)
                      },
                    }))}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      {view === 'open' ? openView() : allView()}
    </>
  )
}
