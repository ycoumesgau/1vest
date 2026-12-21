'use client'

import type { Locale } from '@1vest/i18n'
import { t } from '@1vest/i18n'
import { Badge, Button, StatusBanner, Toast, Toasts } from '@1vest/ui'
import { useId, useRef, useState } from 'react'
import { sendToCore } from '../../../../components/send-to-core'
import { day, say } from '../../../../lib/format'
import type { Uploaded } from '../../../../lib/upload'
import { prepareReviewDocument, recordHouseholdReview } from '../../clients/foyers/actions'

/** The day in Paris, as `core` reads a review's date. */
const parisDay = (at: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(at)

/** The PDF's name, as `core` sends it to download. */
export function fileName(disposition: string | null): string | null {
  const star = disposition?.match(/filename\*=UTF-8''([^;]+)/i)?.[1]
  if (star) {
    try {
      return decodeURIComponent(star)
    } catch {
      // A name `core` did not encode falls back to the plain one.
    }
  }
  return disposition?.match(/filename="([^"]+)"/i)?.[1] ?? null
}

/**
 * « Point annuel » shared (PRD PAR-71 rule 6; D2 v148 `PAR-62-etats` state 4): the meeting may
 * count as the client's annual review. « Enregistrer comme revue annuelle » records it as PAR-21
 * would, outcome « Revue faite », channel « Rendez-vous », at « Date du rendez-vous » (D2 v182
 * 14 d: changed in « Le rendez-vous » only, the offer follows it), the pack's PDF attached as the
 * report, and from the pack, so that the review follows a later change of that date (14 e);
 * « Pas maintenant » puts the offer away.
 */
export function ReviewOffer({
  packId,
  review,
  name,
  meetingOn,
  validatedAt,
  locale,
}: {
  packId: string
  review: { householdId: string; personIds: string[] }
  name: string
  /** « Date du rendez-vous »; before `core` gave it, the day the pack was read. */
  meetingOn: string | null
  validatedAt: string | null
  locale: Locale
}) {
  const titleId = useId()
  const [state, setState] = useState<'offered' | 'busy' | 'failed' | 'recorded' | 'away'>('offered')
  const sent = useRef<{ file: File; uploaded: Uploaded } | null>(null)
  /** The report already sent: a retry after a refused record files it, not another export. */
  const report = useRef<Uploaded | null>(null)
  const on = meetingOn ?? parisDay(validatedAt ? new Date(validatedAt) : new Date())

  const record = async () => {
    setState('busy')
    const uploaded = await packReport().catch(() => null)
    const answer = uploaded
      ? await recordHouseholdReview({
          householdId: review.householdId,
          personIds: review.personIds,
          reviewedOn: on,
          outcome: 'done',
          channel: 'meeting',
          report: uploaded,
          meetingPackId: packId,
          paths: [],
        }).catch(() => null)
      : null
    setState(answer?.ok ? 'recorded' : 'failed')
  }

  /** The pack's PDF, sent under the firm's key as the review's report. */
  const packReport = async (): Promise<Uploaded | null> => {
    if (report.current) return report.current
    const pdf = await fetch(`/rendez-vous/${packId}/pdf`).catch(() => null)
    if (!pdf?.ok || pdf.headers.get('content-type') !== 'application/pdf') return null
    const file = new File(
      [await pdf.blob()],
      fileName(pdf.headers.get('content-disposition')) ?? t('partner.par71.review.file', locale),
      { type: 'application/pdf' },
    )
    const uploaded = await sendToCore(file, review.householdId, prepareReviewDocument, sent)
    if ('error' in uploaded) return null
    report.current = uploaded
    return uploaded
  }

  if (state === 'away') return null
  if (state === 'recorded') {
    return (
      <Toasts>
        <Toast onClose={() => setState('away')} locale={locale}>
          {say('partner.household.dialog.saved', locale)}
        </Toast>
      </Toasts>
    )
  }
  return (
    <section className="iv-box iv-vstack par-pack__review" aria-labelledby={titleId}>
      <div className="iv-box__head">
        <h2 id={titleId} className="iv-box__title">
          {t('partner.par71.review.title', locale)}
        </h2>
        <Badge tone="success">{say('partner.par71.review.badge', locale, { name })}</Badge>
      </div>
      <p className="iv-t-body">
        {say('partner.par71.review.text', locale, { date: day(on, locale), name })}
      </p>
      {state === 'failed' && (
        <StatusBanner tone="error" locale={locale}>
          {t('partner.par71.review.failed', locale)}
        </StatusBanner>
      )}
      <div className="iv-hstack par-pack__actions">
        <Button variant="primary" onClick={record} disabled={state === 'busy'}>
          {t('partner.par71.review.record', locale)}
        </Button>
        <Button variant="tertiary" onClick={() => setState('away')} disabled={state === 'busy'}>
          {t('partner.par71.review.later', locale)}
        </Button>
      </div>
      <p className="iv-t-footnote iv-muted">{t('partner.par71.review.foot.date', locale)}</p>
    </section>
  )
}
