'use client'

import type { Locale } from '@1vest/i18n'
import { failedText } from '@1vest/portal/refusal'
import { Button, ChartLine, formatAmount, StatusBanner } from '@1vest/ui'
import { useActionState, useState } from 'react'
import type { Done } from '@/lib/done'

export type HistoryPoint = { date: string; value: number }
/** A period of the curve, with the sentence read in its place (« La valeur de la part passe de … »). */
export type HistoryPeriod = {
  value: string
  label: string
  points: HistoryPoint[]
  summary: string
}

/**
 * « Historique de la valeur de la part » (D1 `Fonds`): the published unit values of the class,
 * one period at a time (1 an, 3 ans, depuis l'origine), « 3 ans » first.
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
  const period = periods.find((p) => p.value === value) ?? periods[0]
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

/** The « Souscrire » of the side box: opens the draft, or says on the page why it did not. */
export function StartButton({
  action,
  label,
  failed,
  locale,
}: {
  action: (before: Done | null) => Promise<Done>
  label: string
  failed: string
  locale: Locale
}) {
  const [state, submit, pending] = useActionState(action, null)
  return (
    <form action={submit} className="inv-stack inv-gap12">
      {state && !state.ok && (
        <StatusBanner tone="error" wide locale={locale}>
          {failedText(state.status, failed, locale)}
        </StatusBanner>
      )}
      <Button type="submit" variant="primary" block busy={pending}>
        {label}
      </Button>
    </form>
  )
}
