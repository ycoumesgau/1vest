'use client'

import type { Locale } from '@1vest/i18n'
import { ChartLine, formatAmount } from '@1vest/ui'
import { useState } from 'react'
import type { HistoryPeriod } from '../lib/fund'

/**
 * PAR-41 « Historique de la valeur de la part A »: the published unit values of the class, one
 * period at a time (1 an, 3 ans, depuis l'origine), « 3 ans » first, as D2 draws it.
 */
export function FundHistory({
  title,
  note,
  periods,
  first,
  currency,
  asOf,
  locale,
}: {
  title: string
  note: string
  periods: HistoryPeriod[]
  first: string
  currency: string
  asOf: string
  locale: Locale
}) {
  const [value, setValue] = useState(first)
  const period = periods.find((p) => p.value === value) ?? periods.at(-1)
  if (!period) return null
  return (
    <ChartLine
      title={title}
      note={note}
      series={[{ points: period.points, format: (v) => formatAmount(v, { locale, currency }) }]}
      summary={period.summary}
      asOf={asOf}
      periods={
        periods.length > 1
          ? {
              options: periods.map((p) => ({ value: p.value, label: p.label })),
              value: period.value,
              onChange: setValue,
            }
          : undefined
      }
      locale={locale}
    />
  )
}
