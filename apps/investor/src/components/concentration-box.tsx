'use client'

import type { Locale } from '@1vest/i18n'
import { failedText } from '@1vest/portal/refusal'
import { ConcentrationGauge, StatusBanner } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type ReactNode, useContext, useRef, useState, useTransition } from 'react'
import { ACK_ID } from '@/lib/concentration'
import type { Done } from '@/lib/done'
import { HoldNext } from './journey'

/**
 * INV-52, rule 7 (D1 v177 `MontantConseilleSeuil`, `Montant`): the gauge of the order's amount
 * against the declared band, and over the threshold the box « J'ai compris cet avertissement et
 * je souhaite continuer », saved in `core` once ticked. « Continuer » waits for it (`HoldNext`),
 * busy while it is saved, freed once `core` took the answer if the box is still ticked, held
 * again when the box is unticked (nothing is sent then: `core` keeps no withdrawal, and the
 * signature only asks that the alert was accepted for this amount). A refusal is said, and the
 * box goes back. The box shows where `core` reckons the amount over the threshold (`over`).
 */
export function ConcentrationBox({
  gauge,
  accept,
  advice,
  failed: failedSaid,
  locale,
}: {
  gauge: {
    order: boolean
    amount: number
    base: { amount: number; date: string; low?: number }
    threshold: number
    accepted: boolean
    over: boolean
  }
  accept: () => Promise<Done>
  advice?: ReactNode
  failed: string
  locale: Locale
}) {
  const router = useRouter()
  const hold = useContext(HoldNext)
  const [ticked, setTicked] = useState(gauge.accepted)
  // What the box shows now, for an answer that comes back after it was unticked.
  const now = useRef(gauge.accepted)
  const [failed, setFailed] = useState<number | false>(false)
  const [, start] = useTransition()
  const answer = (yes: boolean) => {
    now.current = yes
    setTicked(yes)
    setFailed(false)
    hold({ held: true, busy: yes })
    if (!yes) return
    start(async () => {
      const result = await accept()
      if (!now.current) return
      if (result.ok) hold({ held: false })
      else {
        now.current = false
        setTicked(false)
        setFailed(result.status)
        hold({ held: true })
      }
      router.refresh()
    })
  }
  return (
    <>
      <ConcentrationGauge
        amount={gauge.amount}
        base={gauge.base}
        threshold={gauge.threshold}
        order={gauge.order}
        over={gauge.over}
        ackId={ACK_ID}
        advice={advice}
        accepted={ticked}
        onAccept={answer}
        locale={locale}
      />
      {failed !== false && (
        <StatusBanner tone="error" wide locale={locale}>
          {failedText(failed, failedSaid, locale)}
        </StatusBanner>
      )}
    </>
  )
}
