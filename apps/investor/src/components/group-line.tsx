'use client'

import type { Locale } from '@1vest/i18n'
import { ChartLine } from '@1vest/ui'
import { useState } from 'react'

/** A point of the group's line, in euros: the units' value and what was paid, net. */
export type GroupLinePoint = { date: string; value: number; paid: number }

/**
 * « Valeur des parts et montants payés » on an LP team's overview (D1 v286 `Engagements`,
 * `EngagementsUneEntite`, #573): the units' value at each quarter end against the amounts paid
 * net of the distributions received, in steps; « 1 an » or « Depuis l'origine ». The kit's
 * ChartLine, as retail INV-20 draws its own.
 */
export function GroupLine({
  points,
  texts,
  locale,
}: {
  points: GroupLinePoint[]
  texts: {
    title: string
    note: string
    value: string
    paid: string
    /** The sentence a screen reader reads: the last point's date and figures. */
    summary: string
    footnote: string
    /** « {{n}} k€ » (`inv.pf.k`), as retail INV-20 writes its thousands. */
    k: string
    /** The data table's heads (D1 v286: « Date », « Valeur », « Payé net »). */
    headers: string[]
    asOf: string
    periods: { y1: string; all: string }
  }
  locale: Locale
}) {
  const [period, setPeriod] = useState<'y1' | 'all'>('all')
  const last = points.at(-1)
  // A year back from the last point, that point's own quarter end included.
  const since =
    period === 'y1' && last ? points.filter((p) => p.date >= shift(last.date, -1)) : points
  // In thousands, as the axis of the frame reads (0, 500, 1 000).
  const k = (value: number) =>
    texts.k.replace(
      '{{n}}',
      value.toLocaleString(locale === 'en' ? 'en-GB' : 'fr-FR', {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      }),
    )
  return (
    <ChartLine
      // « T3 2026 » when every point ends a quarter, as v286 draws; months otherwise (#721 pt 24).
      ticks="quarter"
      title={texts.title}
      note={texts.note}
      series={[
        {
          name: texts.value,
          points: since.map((p) => ({ date: p.date, value: p.value / 1000 })),
          format: k,
        },
        {
          name: texts.paid,
          points: since.map((p) => ({ date: p.date, value: p.paid / 1000 })),
          format: k,
        },
      ]}
      summary={texts.summary}
      asOf={texts.asOf}
      periods={
        points.length > 2
          ? {
              options: [
                { value: 'y1', label: texts.periods.y1 },
                { value: 'all', label: texts.periods.all },
              ],
              value: period,
              onChange: (value) => setPeriod(value === 'y1' ? 'y1' : 'all'),
            }
          : undefined
      }
      zeroBased
      footnote={texts.footnote}
      table={{ headers: texts.headers }}
      locale={locale}
    />
  )
}

/** The same day `years` years away, as an ISO date. */
function shift(iso: string, years: number) {
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${Number(y) + years}-${m}-${d}`
}
