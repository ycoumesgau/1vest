import { type ElementType, type ReactNode, useId } from 'react'
import type { BadgeTone } from '../app/feedback'
import { cx, formatDate, Icon, tx, type WithLocale } from '../core'
import { parisDay } from '../helpers'

// The dates 1vest announced: a row, its list by month, the home block (D0 v46).

/** The day of a date in Paris (`parisDay`): MonthCalendar groups its dates the same way. */
const ymd = parisDay

/** That day read at noon, so that no time zone moves it to the day before. */
const dayOf = (date: string) => new Date(`${ymd(date)}T12:00:00Z`)

const part = (date: Date, locale: WithLocale['locale'], options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    timeZone: 'Europe/Paris',
    ...options,
  }).format(date)

/**
 * DemoTag (D0 v46): « Exemple de démonstration », on a date the demonstration's data invents on
 * a published fund, wherever it shows (a row, the detail of the date, a back-office cell). A dashed
 * line, no dot, so that it never reads as a state. Only the data sets it: a past distribution the
 * fund published, a redemption the holder asked for, a file update and a date the middle office
 * entered during a demonstration do not carry it.
 */
export function DemoTag({ locale }: WithLocale) {
  return <span className="iv-demotag">{tx('ui.event.demo', locale)}</span>
}

export type EventRowProps = {
  /** The date, `YYYY-MM-DD`; a date-time with its offset is read as its day in Paris. */
  date: string
  /** The nature, the row's link: « Distribution », « Appel de fonds, tranche 3 », « Assemblée ». */
  kind: string
  /** The fund, or what the date is about (« Pièce d'identité à renouveler »): read in the link's name. */
  subject: string
  /** Before the subject: the client (the firm's side) or the entity (an LP team). */
  before?: string
  /** After the subject: why a date is cancelled, who cancelled a request and when. */
  reason?: string
  /** The state as a word (socle 7.5): « Annoncée » neutral, « À payer » warning, « Reçu » success… */
  status: { tone: BadgeTone; label: string }
  /** Formatted, without sign or colour (« 1 840,00 € », « 12,5 parts »); none on a file update. */
  amount?: string
  /** Under the amount: « Par virement ». */
  detail?: string
  /**
   * The amount is not fixed yet: alone, « Montant à confirmer » takes its place; under a number of
   * units (a redemption) or an amount, it is a line under it, after `detail`. Never counted in a
   * total.
   */
  toConfirm?: boolean
  /** An example the demonstration's data invents: DemoTag after the subject. */
  demo?: boolean
  /** Cancelled: the row stays in the list, muted, with its reason. */
  off?: boolean
  /** The screen it opens: the detail of the date (INV-25), the redemption request, the file. */
  href: string
  linkAs?: ElementType
  /**
   * On the row, above its link: an IconButton « Ajouter à mon agenda : distribution du 18 décembre
   * 2026 » (its file never holds an amount), or a secondary button on the firm's side.
   */
  action?: ReactNode
  /** The row's id: the first row of a day in MonthCalendar is where its cell leads (D0 v50). */
  id?: string
  /**
   * What the link's name says after the nature, where the design writes it (kit addition, asked
   * by D1 (suite) v57 `AssembleesVotesEtats`: « , SC Montclar Patrimoine, votée »); by default the
   * subject and the whole date.
   */
  sr?: string
}

/**
 * EventRow (D0 v46): one date 1vest announced (a capital call, a distribution, a meeting, the
 * centralisation of a redemption asked for, a file update), as an item of EventList. Its link
 * covers the row and is named by the nature, the subject and the whole date; the date is a
 * `time`; the state is a word, never a colour alone; the amount carries no sign. Under 480 px of
 * list the amount goes under the text and the chevron goes: the list's width decides.
 */
export function EventRow({
  date,
  kind,
  subject,
  before,
  reason,
  status,
  amount,
  detail,
  toConfirm,
  demo,
  off,
  href,
  linkAs: As = 'a',
  action,
  id,
  sr,
  locale,
}: EventRowProps & WithLocale) {
  const day = dayOf(date)
  const tbc = tx('ui.event.tbc', locale)
  // With a precision and an amount to confirm, both lines: the amount never reads as fixed.
  const under = [detail, toConfirm ? tbc : undefined].filter(Boolean)
  return (
    <li id={id}>
      <div className={cx('iv-event', off && 'iv-event--off')}>
        <time className="iv-event__date" dateTime={ymd(date)}>
          <b>{part(day, locale, { day: 'numeric' })}</b>
          <span>
            {part(day, locale, { month: 'short' })}
            <span className="iv-sr"> {part(day, locale, { year: 'numeric' })}</span>
          </span>
        </time>
        <div className="iv-event__main">
          <span className="iv-event__kind">
            <As className="iv-event__link" href={href}>
              {kind}
              <span className="iv-sr">
                {sr ?? `, ${subject}, ${formatDate(day, locale, 'long')}`}
              </span>
            </As>
            {/* Badge's markup: this module stays a server one, and feedback is a client module. */}
            <span
              className={cx('iv-badge', status.tone !== 'neutral' && `iv-badge--${status.tone}`)}
            >
              {status.label}
            </span>
          </span>
          <span className="iv-event__meta">
            <span>{[before, subject, reason].filter(Boolean).join(' · ')}</span>
            {demo && (
              <>
                {' '}
                <DemoTag locale={locale} />
              </>
            )}
          </span>
        </div>
        {amount !== undefined ? (
          <span className="iv-event__amount">
            {amount}
            {under.map((line) => (
              <small key={line}>{line}</small>
            ))}
          </span>
        ) : (
          toConfirm && <span className="iv-event__amount iv-event__amount--tbc">{tbc}</span>
        )}
        {action && <span className="iv-event__action">{action}</span>}
        <span className="iv-event__go">
          <Icon name="chevron-right" />
        </span>
      </div>
    </li>
  )
}

/**
 * The totals of a week or a month on the firm's side (D0 v46): what the clients will receive
 * apart from what they will pay. A date whose amount is to confirm stays out of them, and the
 * group says so (« Hors totaux : 1 montant à confirmer »).
 */
export function EventTotals({ items }: { items: { label: string; value: string }[] }) {
  return (
    <dl className="iv-events__totals">
      {items.map((item) => (
        <div key={item.label}>
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  )
}

/**
 * The head of a group in EventList (D0 v46): the month (« Décembre 2026 »), « Passées », or a
 * week on the firm's side with its totals. `h4` under the title of a block. The past dates go
 * under the coming ones, the most recent first; over more than a year they are grouped by month
 * too, the title carrying the year the date block does not show.
 */
export function EventGroup({
  title,
  level = 3,
  totals,
}: {
  title: string
  level?: 3 | 4
  totals?: { label: string; value: string }[]
}) {
  const Heading = level === 4 ? 'h4' : 'h3'
  return (
    <li className="iv-events__group">
      <Heading>{title}</Heading>
      {totals && <EventTotals items={totals} />}
    </li>
  )
}

/**
 * EventList (D0 v46): the dates as a true list (`ul.iv-events`, a size container), named by
 * `label`, with EventGroup heads and EventRow items. The coming dates first, in the order of
 * their dates. Only what 1vest announced is listed: nothing is estimated. The filters above it
 * are the system's (a SegmentedControl, a Menu).
 */
export function EventList({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ul className="iv-events" aria-label={label}>
      {children}
    </ul>
  )
}

/**
 * NextEvents (D0 v46): the « Prochaines échéances » block of a home (INV-10, PAR-10): three rows
 * at most and « Voir le calendrier »; on the firm's dashboard, the week's totals under its head.
 * With no date announced, it says so, and that nothing is estimated. Under the rows, one `note` at
 * most: a short sentence or a link, such as « Voir les fonds ouverts » (D0 v106, #470).
 */
export function NextEvents({
  events,
  calendarHref,
  linkAs: As = 'a',
  totals,
  level = 3,
  note,
  calendarLabel,
  empty,
  listLabel,
  locale,
}: {
  events: (EventRowProps & { id: string })[]
  calendarHref: string
  linkAs?: ElementType
  totals?: { label: string; value: string }[]
  /** The title is an `h2` or an `h3`, by its place in the page (D0 v49); the same form. */
  level?: 2 | 3
  /** Under the rows (`p.iv-nextevents__note`); with no row, the empty state keeps its own note. */
  note?: ReactNode
  /** The link's text: « Voir le calendrier » by default, « Voir l'agenda » on PAR-10 and PAR-25 (D2). */
  calendarLabel?: string
  /** The empty sentence, when the page says more than the default (D2 `PAR-10-etats` 4). */
  empty?: string
  /** The list's accessible name, when the page names whose dates they are (D2 `PAR-25`). */
  listLabel?: string
} & WithLocale) {
  const id = useId()
  const title = tx('ui.event.next', locale)
  const shown = events.slice(0, 3)
  const Title = level === 2 ? 'h2' : 'h3'
  return (
    <section className="iv-nextevents" aria-labelledby={id}>
      <div className="iv-nextevents__head">
        <Title id={id}>{title}</Title>
        <As className="iv-link iv-link--alone" href={calendarHref}>
          {calendarLabel ?? tx('ui.event.calendar', locale)}
        </As>
        {totals && <EventTotals items={totals} />}
      </div>
      {shown.length > 0 ? (
        <>
          <EventList label={listLabel ?? title}>
            {shown.map(({ id: key, ...event }) => (
              <EventRow key={key} {...event} linkAs={event.linkAs ?? As} locale={locale} />
            ))}
          </EventList>
          {note && <p className="iv-nextevents__note">{note}</p>}
        </>
      ) : (
        <>
          <p className="iv-nextevents__empty">{empty ?? tx('ui.event.empty', locale)}</p>
          <p className="iv-nextevents__note">{tx('ui.event.note', locale)}</p>
        </>
      )}
    </section>
  )
}
