'use client'

import type { Locale } from '@1vest/i18n'
import { MonthCalendar, type MonthEvent, SegmentedControl } from '@1vest/ui'
import NextLink from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'

/** The address of the calendar with one parameter changed, the filters kept. */
function useGo() {
  const router = useRouter()
  const path = usePathname()
  const params = useSearchParams()
  return (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString())
    for (const [name, value] of Object.entries(changes)) {
      if (value === null) next.delete(name)
      else next.set(name, value)
    }
    const query = next.toString()
    router.push(query ? `${path}?${query}` : path, { scroll: false })
  }
}

/**
 * « Liste » or « Mois » (D1 `Calendrier`, `CalendrierMois`): the view is in the address
 * (`vue=mois`), so that the server draws it and a link keeps it.
 */
export function CalendarViewSwitch({
  view,
  texts,
}: {
  view: 'list' | 'month'
  texts: { label: string; list: string; month: string }
}) {
  const go = useGo()
  return (
    <SegmentedControl
      label={texts.label}
      value={view}
      options={[
        { value: 'list', label: texts.list },
        { value: 'month', label: texts.month },
      ]}
      onChange={(value) => go({ vue: value === 'month' ? 'mois' : null, mois: null })}
    />
  )
}

/**
 * The « Mois » view (D1 `CalendrierMois`, `CalendrierMoisVide`): the kit's MonthCalendar, its
 * links the router's, another month asked for through the address (`mois=YYYY-MM`).
 */
export function CalendarMonth({
  month,
  today,
  events,
  next,
  locale,
}: {
  month: string
  today: string
  events: MonthEvent[]
  next?: string
  locale: Locale
}) {
  const go = useGo()
  return (
    <MonthCalendar
      month={month}
      today={today}
      events={events}
      next={next}
      onMonth={(to) => go({ vue: 'mois', mois: to })}
      linkAs={NextLink}
      locale={locale}
    />
  )
}
