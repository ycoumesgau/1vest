'use client'

import type { Locale } from '@1vest/i18n'
import { failedText } from '@1vest/portal/refusal'
import { ConfirmCard, type JourneyStep, type Provenance, StatusBanner } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type ReactNode, useState, useTransition } from 'react'
import { Journey, type JourneyTexts } from './journey'

/**
 * INV-50 (D1 `InfosAJour`): the client's information as known, « Tout est exact » or « Modifier
 * une information ». « Continuer » is free once confirmed. While 1vest reviews the file (`held`,
 * D1 suite v12 `DossierRevueAppels`), neither: one sentence and « Écrire à 1vest », and
 * « Continuer » is free, the information confirmed when the file was sent.
 */
export function InfoStep({
  steps,
  texts,
  title,
  by,
  card,
  entered,
  confirmed,
  confirm,
  held,
  next,
  editHref,
  editLabel,
  after,
  saved,
  locale,
}: {
  steps: JourneyStep[]
  texts: JourneyTexts & { failed: string }
  title: string
  by: ReactNode
  card: {
    title: string
    status: { tone: 'success' | 'warning' | 'info'; label: string }
    items: { label: string; value: ReactNode; from?: Provenance }[]
  }
  /** #345 (D1 v233 `InfosAJourCompteSaisi`): an account 1vest entered, awaiting her code. */
  entered?: ReactNode
  confirmed: boolean
  confirm: () => Promise<{ ok: boolean; status?: number }>
  /** The file in review: the foot's sentence and its link, in place of the card's buttons. */
  held?: { text: string; write: ReactNode } | null
  next: string
  /** « Modifier une information »; null where the file no longer changes. */
  editHref: string | null
  editLabel: string
  /** The notes under the card (the identity document, the check at each subscription). */
  after: ReactNode
  /** « Enregistré à … » in the step's head. */
  saved?: string
  locale: Locale
}) {
  const router = useRouter()
  const [now, setNow] = useState(false)
  const [failed, setFailed] = useState<number | false>(false)
  const [pending, start] = useTransition()
  const done = confirmed || now || Boolean(held)
  return (
    <Journey
      steps={steps}
      title={title}
      saved={saved}
      next={{ href: next, blocked: !done || pending }}
      texts={texts}
      locale={locale}
    >
      <div className="inv-journey-body inv-measure">
        {by}
        {failed !== false && (
          <StatusBanner tone="error" locale={locale}>
            {failedText(failed, texts.failed, locale)}
          </StatusBanner>
        )}
        <ConfirmCard
          id="c-infos"
          level={2}
          title={card.title}
          status={card.status}
          items={card.items}
          confirmedNow={now}
          {...(held
            ? { confirmedOn: held.text, doneText: held.text, doneIcon: 'hourglass' as const }
            : {})}
          footAction={held?.write}
          onConfirm={
            done
              ? undefined
              : () =>
                  start(async () => {
                    const result = await confirm()
                    setFailed(!result.ok && (result.status ?? 0))
                    if (result.ok) {
                      setNow(true)
                      router.refresh()
                    }
                  })
          }
          onEdit={held || editHref === null ? undefined : () => router.push(editHref)}
          editLabel={editLabel}
          aboveFoot={entered}
          locale={locale}
        />
        {after}
      </div>
    </Journey>
  )
}
