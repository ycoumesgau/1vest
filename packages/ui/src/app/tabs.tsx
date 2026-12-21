'use client'

import {
  type ElementType,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
} from 'react'
import { cx, fill, tx, type WithLocale } from '../core'
import { counted } from '../helpers'
import { actionWords, type CountSpace, countWords } from './counts'

/**
 * What a tab's point says (D0 v58): something is under way (`info`, blue), has reached its alert
 * threshold (`warning`, orange) or is late (`error`, red). Nothing when all is up to date.
 */
export type TabDot = 'info' | 'warning' | 'error'

/** The control points left in a tab (D0 v80, v82): blocking, to look at, information. */
export type TabPoints = { block?: number; look?: number; info?: number }

/**
 * A count says how many things wait for the person, a point that one thing moves or lags: a tab
 * never has both (D0 v58). One count only (D0 v80, v82): `points`, the control points left, wins
 * over `count` while they count something, orange with `todo` (yours to do), neutral otherwise:
 * unread items, never what is under way elsewhere, which is a point.
 */
export type TabMark =
  | { count?: number; todo?: boolean; points?: TabPoints; dot?: never }
  | { dot?: TabDot; count?: never; todo?: never; points?: never }

export type AppTab = {
  id: string
  label: string
  panel: ReactNode
} & TabMark

/**
 * The count of a tab's control points (D0 v82): the total of the blocking, to look at and
 * information points left, those that comply never counted; red with one blocking point, orange
 * with one to look at, blue with information only; none once all comply. Read « , 5 points :
 * 1 bloquant, 3 à regarder, 1 information » in the back office; in a client's space with the
 * client's words (D0 v89: « , 3 actions : 1 urgente, 2 à faire »), never « bloquant ».
 */
function PointsCount({
  points,
  said,
  space,
  locale,
}: { points: TabPoints; said?: string; space?: CountSpace } & WithLocale) {
  const block = counted(points.block)
  const look = counted(points.look)
  const info = counted(points.info)
  const total = block + look + info
  if (total === 0) return null
  const parts = [
    block > 0 &&
      fill(tx(block === 1 ? 'ui.tabs.points.block.one' : 'ui.tabs.points.block.many', locale), {
        count: block,
      }),
    look > 0 &&
      fill(tx(look === 1 ? 'ui.tabs.points.look.one' : 'ui.tabs.points.look.many', locale), {
        count: look,
      }),
    info > 0 &&
      fill(tx(info === 1 ? 'ui.tabs.points.info.one' : 'ui.tabs.points.info.many', locale), {
        count: info,
      }),
  ].filter(Boolean)
  const tone = block > 0 ? 'block' : look > 0 ? 'todo' : 'info'
  return (
    <span className={`iv-apptab__count iv-apptab__count--${tone}`}>
      <span aria-hidden="true">{total > 99 ? '99+' : total}</span>
      <span className="iv-sr">
        {said ??
          (space === 'office'
            ? fill(tx(total === 1 ? 'ui.tabs.points.one' : 'ui.tabs.points.many', locale), {
                count: total,
                parts: parts.join(tx('ui.tabs.points.and', locale)),
              })
            : countWords({ block, todo: look, info }, 'client', locale))}
      </span>
    </span>
  )
}

/**
 * A tab's count, said in full: « , 3 non lus » by default, or what the screen says it counts.
 * `todo` (D0 v71, RemainingWork): the actions left on that tab, in the warning's tint, « , 5
 * actions à faire » in a client's space, « , 5 à faire » in the back office (D0 v90: actions, not control points).
 * `points` (D0 v82): the control points left, which win: a tab has one count. « 99+ » at most
 * (D0 v88).
 */
function TabCount({
  count: given,
  said,
  todo,
  points,
  space,
  locale,
}: {
  count?: number
  said?: string
  todo?: boolean
  points?: TabPoints
  space?: CountSpace
} & WithLocale) {
  // The points win while they count something; once all comply, the unread count shows again.
  if (points && counted(points.block) + counted(points.look) + counted(points.info) > 0)
    return <PointsCount points={points} said={said} space={space} locale={locale} />
  // Nothing waits (none, zero, or not a number): no count.
  const count = counted(given)
  if (count === 0) return null
  return (
    <span className={cx('iv-apptab__count', todo && 'iv-apptab__count--todo')}>
      <span aria-hidden="true">{count > 99 ? '99+' : count}</span>
      <span className="iv-sr">
        {said ??
          (todo ? actionWords(count, space, locale) : countWords({ unread: count }, space, locale))}
      </span>
    </span>
  )
}

/** A tab's point, 8 px after its name, read aloud as « , en cours », « , à regarder », « , en retard ». */
function TabPoint({ dot, locale }: { dot?: TabDot } & WithLocale) {
  if (!dot) return null
  return (
    <span className={cx('iv-apptab__dot', dot !== 'info' && `iv-apptab__dot--${dot}`)}>
      <span className="iv-sr">{tx(`ui.tabs.dot.${dot}`, locale)}</span>
    </span>
  )
}

/** Brings a tab into the row's view, 24 px clear of its edge, as D0's preview does. */
function bringIntoRow(row: HTMLElement, tab: Element) {
  const edge = row.getBoundingClientRect()
  const box = tab.getBoundingClientRect()
  if (box.right > edge.right) row.scrollLeft += box.right - edge.right + 24
  else if (box.left < edge.left) row.scrollLeft -= edge.left - box.left + 24
}

/**
 * AppTabsNav (D0 v55): page tabs, when each tab is a page with its own address (Portefeuille:
 * « Vue d'ensemble », « Opérations », « Calendrier »). A `nav.iv-apptabs--nav` named by its
 * section, of links `a.iv-apptab`; the page shown carries `aria-current="page"` (the same mark as
 * an open tab). No `tablist`, no arrows: Tab goes from one link to the next, Enter opens the page.
 * The row scrolls on a phone (44 px tabs) and brings the page shown, then the tab focused, into
 * view. It goes first in WebShell's content, across its grid, and scrolls with the page; a tab
 * may count what waits for the person (D0 v57), or carry a point (D0 v58), never both.
 * AppBreadcrumb goes over the title.
 */
export function AppTabsNav({
  label,
  tabs,
  linkAs: As = 'a',
  space,
  locale,
}: {
  /** The section's name: « Engagements ». */
  label: string
  /**
   * `count`: what waits for the person, never a total (D0 v57); `said`, how a screen reader says
   * it when it is not unread items (« , 2 votes à exprimer »), from the screen's own key; `dot`,
   * that something moves or lags there (D0 v58).
   */
  tabs: ({ href: string; label: string; said?: string; current?: boolean } & TabMark)[]
  /** A router's link component, `a` by default. */
  linkAs?: ElementType
  /** Whose space: the counts' default words (D0 v89), the client's by default. */
  space?: CountSpace
} & WithLocale) {
  const row = useRef<HTMLElement>(null)
  const shown = tabs.find((tab) => tab.current)?.href
  useEffect(() => {
    const current = row.current?.querySelector('[aria-current="page"]')
    if (row.current && current && shown) bringIntoRow(row.current, current)
  }, [shown])
  return (
    <nav
      ref={row}
      className="iv-apptabs iv-apptabs--nav"
      aria-label={label}
      onFocus={(event) => {
        if (row.current) bringIntoRow(row.current, event.target)
      }}
    >
      {tabs.map((tab, index) => (
        <As
          // biome-ignore lint/suspicious/noArrayIndexKey: the tabs of a section never move
          key={`${index}-${tab.href}`}
          className="iv-apptab"
          href={tab.href}
          aria-current={tab.current ? 'page' : undefined}
        >
          {tab.label}
          <TabCount
            count={tab.count}
            said={tab.said}
            todo={tab.todo}
            points={tab.points}
            space={space}
            locale={locale}
          />
          <TabPoint dot={tab.dot} locale={locale} />
        </As>
      ))}
    </nav>
  )
}

/**
 * AppTabs: several views of one object, one shown at a time, two to seven tabs (the cap rose from
 * six to seven in D0 v30: a back-office file has seven). One tab stop; arrows, Home and End move
 * and open (the view follows the focus). The row scrolls when wider than the screen and brings
 * the open tab into view. A tab counts what waits, or carries a point (D0 v58), never both.
 * The consumer keeps the open tab in the address (`onChange`).
 */
export function AppTabs({
  label,
  tabs,
  value,
  onChange,
  fillWidth,
  space,
  locale,
}: {
  label: string
  tabs: AppTab[]
  value: string
  onChange: (id: string) => void
  /** `.iv-apptabs--fill`: two or three tabs in a narrow panel or on a phone. */
  fillWidth?: boolean
  /** Whose space: the counts' default words (D0 v89), the client's by default. */
  space?: CountSpace
} & WithLocale) {
  const base = useId()
  const refs = useRef<Record<string, HTMLButtonElement | null>>({})
  const index = Math.max(
    0,
    tabs.findIndex((tab) => tab.id === value),
  )
  useEffect(() => {
    refs.current[value]?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [value])
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const last = tabs.length - 1
    const next =
      event.key === 'ArrowRight'
        ? (index + 1) % tabs.length
        : event.key === 'ArrowLeft'
          ? (index - 1 + tabs.length) % tabs.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : -1
    const tab = tabs[next]
    if (!tab) return
    event.preventDefault()
    onChange(tab.id)
    refs.current[tab.id]?.focus()
  }
  return (
    <>
      <div
        className={cx('iv-apptabs', fillWidth && 'iv-apptabs--fill')}
        role="tablist"
        aria-label={label}
        onKeyDown={move}
      >
        {tabs.map((tab) => {
          const selected = tab.id === value
          return (
            <button
              key={tab.id}
              ref={(element) => {
                refs.current[tab.id] = element
              }}
              type="button"
              role="tab"
              className="iv-apptab"
              id={`${base}-tab-${tab.id}`}
              aria-controls={`${base}-panel-${tab.id}`}
              aria-selected={selected}
              tabIndex={selected ? undefined : -1}
              onClick={() => onChange(tab.id)}
            >
              {tab.label}
              <TabCount
                count={tab.count}
                todo={tab.todo}
                points={tab.points}
                space={space}
                locale={locale}
              />
              <TabPoint dot={tab.dot} locale={locale} />
            </button>
          )
        })}
      </div>
      {tabs.map((tab) => (
        <div
          key={tab.id}
          className="iv-tabpanel"
          role="tabpanel"
          id={`${base}-panel-${tab.id}`}
          aria-labelledby={`${base}-tab-${tab.id}`}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: a tab panel takes the focus (tabs pattern)
          tabIndex={0}
          hidden={tab.id !== value}
        >
          {tab.id === value && tab.panel}
        </div>
      ))}
    </>
  )
}
