'use client'

import { type ElementType, useId } from 'react'
import { Button, IconButton } from '../app/actions'
import { fill, Icon, ofName, tx, type WithLocale } from '../core'
import { monthDay, monthShift, monthWeeks, parisDay } from '../helpers'
import { EventList, EventRow, type EventRowProps } from './calendar'

// The dates of a month in a calendar grid, with the same dates in rows under it (D0 v50, the
// « Mois » view of the « Calendrier » page, INV-27; centred heads and one-line cells of v51).

export type MonthEvent = EventRowProps & {
  id: string
  /** In the cell, one or two words: « Rachat » for « Rachat : centralisation ». The kind by default. */
  short?: string
  /** In the cell, one line: « 12,5 parts ». The amount by default, « À confirmer » without one. */
  shortAmount?: string
  /**
   * D0 v107, the adviser's side: the number of clients the entry gathers, shown after a `group`
   * icon from one client on (`span.iv-month__count`, decorative).
   */
  count?: number
  /** Read with the entry, before its date: « 2 clients : Camille Vasseur 3 700,00 €, … ». */
  clients?: string
  /**
   * The clients' ids behind `count`, so that the day's number counts each client once: one client
   * with a distribution and a call on the same day is « 2 échéances, 1 client ».
   */
  holders?: string[]
}

const intl = (locale: WithLocale['locale'], options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', { timeZone: 'UTC', ...options })

/**
 * MonthCalendar (D0 v50 and v51): the dates of a month in a table to read, with links, not a grid
 * of arrows: Tab goes from link to link. The title (`h2.iv-month__title`, the month and the year,
 * `aria-live="polite"`) announces each new month; « Aujourd'hui » comes back to the current month
 * when another one is shown; the two month buttons name the month they lead to. Seven columns from
 * Monday, the short name shown and the whole one read. A day of a neighbouring month is greyed and
 * holds nothing; today is said in words. A day with dates is a link to its rows under the grid,
 * which says their count; each date in the cell is a link to its detail, drawn in one or two
 * words on one line and read in full (the whole nature, the whole amount or « Montant à
 * confirmer », the fund, the date); past three dates a cell shows two and
 * « 2 autres ». Under the grid, the month's dates as EventRow (each first row of a day holds the
 * id its cell leads to), or « Aucune échéance annoncée en … »; then the next date, with a way to
 * its month. The calendar takes the page's whole width; under 640 px of block, each cell keeps its
 * number and a dot. The demonstration's mention stays in the rows, never in the cell.
 */
export function MonthCalendar({
  month,
  today,
  events,
  onMonth,
  next,
  linkAs: As = 'a',
  level = 2,
  entries,
  summary,
  end,
  locale,
}: {
  /** The month shown, `YYYY-MM`. */
  month: string
  /** Today, `YYYY-MM-DD`: the day in Paris (`parisDay`), as the dates are placed. */
  today: string
  /** The month's dates, in the order of their days. A date of another month is left out. */
  events: MonthEvent[]
  /** Another month asked for: the month buttons, « Aujourd'hui », « Voir … ». */
  onMonth: (month: string) => void
  /** The first date after this month, `YYYY-MM-DD` or a date-time, read on its day in Paris. */
  next?: string
  linkAs?: ElementType
  /** The title's level; the rows' title is one below. */
  level?: 2 | 3
  /**
   * D0 v107, the adviser's side: the grid's entries when they differ from the rows (one per
   * day, kind and fund, with `count`); the rows by default. An entry without `href` leads to its
   * day's rows.
   */
  entries?: (Omit<MonthEvent, 'href'> & { href?: string })[]
  /** D0 v107: the line under the head (`p.iv-month__summary`), « En décembre 2026 : … ». */
  summary?: string
  /** D0 v107: said in place of the next date when there is none (`p.iv-month__end`). */
  end?: string
} & WithLocale) {
  const id = useId()
  const monthName = (value: string) => {
    const [yy, mm] = value.split('-').map(Number) as [number, number]
    return intl(locale, { month: 'long', year: 'numeric' }).format(monthDay(yy, mm, 1))
  }
  const name = monthName(month)
  const title = name.charAt(0).toUpperCase() + name.slice(1)
  const long = (date: string) =>
    intl(locale, { day: 'numeric', month: 'long', year: 'numeric' }).format(
      new Date(`${date}T12:00:00Z`),
    )
  const monthOf = (date: string) =>
    intl(locale, { month: 'long' }).format(new Date(`${date}T12:00:00Z`))
  // Only the month's own dates, in the grid and in the rows.
  const mine = events.filter((event) => parisDay(event.date).slice(0, 7) === month)
  const after = next ? parisDay(next) : undefined
  type Entry = Omit<MonthEvent, 'href'> & { href?: string }
  const byDay = new Map<string, Entry[]>()
  const cells: Entry[] = entries
    ? entries.filter((event) => parisDay(event.date).slice(0, 7) === month)
    : mine
  for (const event of cells) {
    // A date-time falls on its day in Paris, as EventRow reads it.
    const day = parisDay(event.date)
    byDay.set(day, [...(byDay.get(day) ?? []), event])
  }
  const anchor = (date: string) => `${id}-${date}`
  const weekdays = monthWeeks(month)[0] ?? []
  const Title = level === 3 ? 'h3' : 'h2'
  const ListTitle = level === 3 ? 'h4' : 'h3'
  const listTitle = fill(tx('ui.month.list', locale), { of: ofName(name, locale) })
  const tbc = tx('ui.month.tbc', locale)
  const tbcFull = tx('ui.event.tbc', locale)
  const firsts = new Set<string>()
  return (
    <section className="iv-month" aria-labelledby={id}>
      <div className="iv-month__head">
        <Title className="iv-month__title" id={id} aria-live="polite" tabIndex={-1}>
          {title}
        </Title>
        <div className="iv-month__nav">
          {today.slice(0, 7) !== month && (
            <Button
              variant="tertiary"
              size="sm"
              onClick={() => {
                // The button goes with the current month: the focus goes to the title first.
                document.getElementById(id)?.focus()
                onMonth(today.slice(0, 7))
              }}
            >
              {tx('ui.month.today', locale)}
            </Button>
          )}
          <IconButton
            icon="chevron-left"
            variant="outline"
            label={fill(tx('ui.month.prev', locale), { month: monthName(monthShift(month, -1)) })}
            onClick={() => onMonth(monthShift(month, -1))}
          />
          <IconButton
            icon="chevron-right"
            variant="outline"
            label={fill(tx('ui.month.next', locale), { month: monthName(monthShift(month, 1)) })}
            onClick={() => onMonth(monthShift(month, 1))}
          />
        </div>
      </div>
      {summary && <p className="iv-month__summary">{summary}</p>}
      <table className="iv-month__grid">
        <caption className="iv-sr">
          {fill(tx('ui.month.caption', locale), { of: ofName(name, locale) })}
        </caption>
        <thead>
          <tr>
            {weekdays.map(({ date }) => {
              const day = new Date(`${date}T12:00:00Z`)
              return (
                <th key={date} scope="col">
                  <span aria-hidden="true">{intl(locale, { weekday: 'short' }).format(day)}</span>
                  <span className="iv-sr">{intl(locale, { weekday: 'long' }).format(day)}</span>
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {monthWeeks(month).map((week) => (
            <tr key={week[0]?.date}>
              {week.map(({ date, day, out }) => {
                const list = out ? [] : (byDay.get(date) ?? [])
                // A neighbouring month's day is not today's cell, even on its date.
                const isToday = date === today && !out
                const shown = list.length > 3 ? list.slice(0, 2) : list
                const counted = list.some((event) => event.count !== undefined)
                // The day's clients, each once when the entries name them; else their counts.
                const clients = list.every((event) => event.holders)
                  ? new Set(list.flatMap((event) => event.holders ?? [])).size
                  : list.reduce((sum, event) => sum + (event.count ?? 0), 0)
                const number = (
                  <>
                    {isToday && <span className="iv-sr">{tx('ui.month.today.sr', locale)}</span>}
                    {day}
                  </>
                )
                return (
                  <td
                    key={date}
                    className={out ? 'is-out' : undefined}
                    aria-current={isToday ? 'date' : undefined}
                  >
                    {list.length > 0 ? (
                      <a className="iv-month__day" href={`#${anchor(date)}`}>
                        {number}
                        <span className="iv-sr">
                          {fill(
                            tx(list.length === 1 ? 'ui.month.day.one' : 'ui.month.day', locale),
                            { month: monthOf(date), n: list.length },
                          )}
                          {counted &&
                            fill(
                              tx(
                                clients === 1 ? 'ui.month.clients.one' : 'ui.month.clients',
                                locale,
                              ),
                              { n: clients },
                            )}
                        </span>
                      </a>
                    ) : (
                      <span className="iv-month__day">{number}</span>
                    )}
                    {shown.length > 0 && (
                      <ul className="iv-month__events">
                        {shown.map((event) => {
                          const amount =
                            event.shortAmount ?? event.amount ?? (event.toConfirm ? tbc : undefined)
                          // The cell's short words are drawn; the name read is the whole one.
                          const whole = [
                            event.kind,
                            event.amount ?? (event.toConfirm ? tbcFull : undefined),
                            event.subject,
                            event.clients,
                            long(date),
                          ].filter(Boolean)
                          const withCount = event.count !== undefined
                          const content = (
                            <>
                              <b aria-hidden="true">{event.short ?? event.kind}</b>
                              {amount && <span aria-hidden="true">{amount}</span>}
                              {withCount && (
                                <span className="iv-month__count" aria-hidden="true">
                                  <Icon name="group" />
                                  {event.count}
                                </span>
                              )}
                              <span className="iv-sr">{whole.join(', ')}</span>
                            </>
                          )
                          const className = withCount
                            ? 'iv-month__event iv-month__event--count'
                            : 'iv-month__event'
                          return (
                            <li key={event.id}>
                              {event.href ? (
                                <As className={className} href={event.href}>
                                  {content}
                                </As>
                              ) : (
                                // Several clients in one entry: it leads to their rows.
                                <a className={className} href={`#${anchor(date)}`}>
                                  {content}
                                </a>
                              )}
                            </li>
                          )
                        })}
                        {list.length > 3 && (
                          <li>
                            <a className="iv-month__more" href={`#${anchor(date)}`}>
                              {fill(tx('ui.month.more', locale), { n: list.length - 2 })}
                              <span className="iv-sr">
                                {fill(tx('ui.month.more.sr', locale), { date: long(date) })}
                              </span>
                            </a>
                          </li>
                        )}
                      </ul>
                    )}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="iv-month__list">
        <ListTitle className="iv-month__listtitle">{listTitle}</ListTitle>
        {mine.length > 0 ? (
          <EventList label={listTitle}>
            {mine.map(
              ({
                id: key,
                short: _short,
                shortAmount: _amount,
                count: _count,
                clients: _clients,
                holders: _holders,
                ...event
              }) => {
                const day = parisDay(event.date)
                const first = !firsts.has(day)
                firsts.add(day)
                return (
                  <EventRow
                    key={key}
                    {...event}
                    id={first ? anchor(day) : undefined}
                    linkAs={event.linkAs ?? As}
                    locale={locale}
                  />
                )
              },
            )}
          </EventList>
        ) : (
          <p className="iv-month__empty">{fill(tx('ui.month.empty', locale), { month: name })}</p>
        )}
        {!after && end && <p className="iv-month__next iv-month__end">{end}</p>}
        {after && (
          <p className="iv-month__next">
            {fill(tx('ui.month.after', locale), { date: long(after) })}{' '}
            {/* A link as D0 draws it: it leads to the calendar's title, which shows that month. */}
            <a
              className="iv-link iv-nowrap"
              href={`#${id}`}
              onClick={(event) => {
                // The link goes with the month it leads to: the focus goes to the title first.
                event.preventDefault()
                document.getElementById(id)?.focus()
                onMonth(after.slice(0, 7))
              }}
            >
              {fill(tx('ui.month.see', locale), { month: monthName(after.slice(0, 7)) })}
            </a>
          </p>
        )}
      </div>
    </section>
  )
}
