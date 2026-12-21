'use client'

import type { Locale } from '@1vest/i18n'
import { PerformanceFigure, type PerfRate } from '@1vest/ui'
import { usePathname, useRouter } from 'next/navigation'

/**
 * « Les chiffres de la cliente » (PAR-25): the kit's figures, the view in the address
 * (`?vue=detaillee`), so the « Détail par fonds » under the positions follows it.
 */
export function ClientFigures({
  title,
  view,
  navDate,
  figures,
  received,
  spread,
  locale,
}: {
  title: string
  view: 'simple' | 'detailed'
  navDate: string
  figures: {
    value: number
    paid: number
    distributed: number
    gain: number
    dpi: number
    rvpi: number
    multiple: number
    rate: PerfRate
  }
  /** Once a redemption is paid (D2 v180 6): « Distributions et rachats reçus », « dont … ». */
  received?: { label: string; sub: string }
  /** Positions valued at NAVs of several days: the value's sub-line and the note name them all. */
  spread?: { sub: string; note: string }
  locale: Locale
}) {
  const router = useRouter()
  const path = usePathname()
  return (
    <PerformanceFigure
      title={title}
      level={2}
      columns={3}
      // D2 `PAR-25-etats` state 1: the simple six, « Multiple (TVPI) », then DPI and RVPI.
      detailedAs="simple"
      view={view}
      onView={(next) =>
        router.replace(next === 'detailed' ? `${path}?vue=detaillee` : path, { scroll: false })
      }
      navDate={navDate}
      figures={figures}
      labels={received ? { distributed: received.label } : undefined}
      subs={{ value: spread?.sub, distributed: received?.sub }}
      notes={spread ? { nav: spread.note } : undefined}
      help={false}
      locale={locale}
    />
  )
}
