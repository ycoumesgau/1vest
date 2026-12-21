import { EmptyState, EventGroup, EventList, EventRow, Link } from '@1vest/ui'
import NextLink from 'next/link'
import { type CalendarItem, COMMITMENTS_CALENDAR, rowOf, split } from '@/lib/calendar'
import type { Texts } from '@/lib/text'

/**
 * « Appels de fonds et distributions annoncés » (D1 v236 `Engagements`, v257 `PositionInstit`):
 * the dated calls and distributions, those to come then the past ones by year, newest first, and
 * the link to the calendar. Nothing with none, or the empty state given.
 */
export function GroupEvents({
  id,
  items,
  several,
  today,
  calendar,
  empty,
  x,
}: {
  id: string
  items: CalendarItem[]
  /** The session reads several entities: each row names its own. */
  several: boolean
  today: string
  /** « Voir le calendrier », « Voir le calendrier du groupe ». */
  calendar: string
  /** With none: the section stays with this empty state (D1 v260 `PositionInstitEtats`); else
   * it is left out. */
  empty?: { title: string; text: string }
  x: Texts
}) {
  if (items.length === 0 && !empty) return null
  const { coming, past } = split(items, today)
  const row = (item: CalendarItem) => {
    const { id: key, ...props } = rowOf(item, x, several, COMMITMENTS_CALENDAR, today)
    return <EventRow key={key} {...props} linkAs={NextLink} locale={x.l} />
  }
  return (
    <section className="inv-stack" aria-labelledby={id}>
      <div className="iv-hstack inv-between">
        <h2 className="iv-t-headline" id={id}>
          {x.say('inv.group.events.title')}
        </h2>
        <Link alone href={COMMITMENTS_CALENDAR} locale={x.l}>
          {calendar}
        </Link>
      </div>
      {items.length === 0 && empty ? (
        <EmptyState icon="calendar" title={empty.title} headingLevel="h3" box>
          {empty.text}
        </EmptyState>
      ) : (
        <EventList label={x.say('inv.group.flow.title')}>
          {[
            ...(coming.length > 0
              ? [<EventGroup key="coming" title={x.say('inv.cal.coming')} />]
              : []),
            ...coming.map(row),
            ...byYear(past).flatMap(([year, list]) => [
              <EventGroup key={year} title={x.say('inv.group.events.past', { year })} />,
              ...list.map(row),
            ]),
          ]}
        </EventList>
      )}
    </section>
  )
}

/** The past dates by year, newest first (« Passées en 2026 », « Passées en 2025 »). */
function byYear(items: CalendarItem[]): [string, CalendarItem[]][] {
  const years = new Map<string, CalendarItem[]>()
  for (const item of items) {
    const year = item.date.slice(0, 4)
    years.set(year, [...(years.get(year) ?? []), item])
  }
  return [...years.entries()]
}
