'use client'

import { type Locale, type MessageKey, t } from '@1vest/i18n'
import {
  Button,
  Dialog,
  FieldsNote,
  Icon,
  RadioCard,
  RadioCards,
  StatusBanner,
  TextArea,
  Toast,
  Toasts,
} from '@1vest/ui'
import { useEffect, useId, useRef, useState } from 'react'
import { REPORT_DETAILS_MAX, type ReportReason } from './report'

/** How long « Merci. La réponse est signalée. » stays (a toast without an action). */
export const REPORTED_TOAST_MS = 5_000

const REASONS: { value: ReportReason; desc?: MessageKey }[] = [
  { value: 'offensive', desc: 'assistant.report.offensive.desc' },
  { value: 'wrong', desc: 'assistant.report.wrong.desc' },
  { value: 'other' },
]

/**
 * « Signaler cette réponse » (#1106, D1 suite v40 `SignalerReponse`), the foot of one of Claire's
 * finished written answers, in the three portals and the app: « Signaler » opens the dialog (three
 * reasons, « Précisez » with dictation, the note), « Envoyer » with no reason says so on the
 * group; once `core` holds the report, the foot says « Réponse signalée » and a toast thanks.
 * A failure keeps the dialog, the choices and the text, and « Envoyer » tries again.
 */
export function ReportAnswer({
  reported,
  excerpt,
  onReport,
  locale,
}: {
  reported: boolean
  /** The start of the answer, under « La réponse de Claire ». */
  excerpt: string
  onReport: (reason: ReportReason, details: string) => Promise<boolean>
  locale: Locale
}) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState<ReportReason | null>(null)
  const [details, setDetails] = useState('')
  const [missing, setMissing] = useState(false)
  const [failed, setFailed] = useState(false)
  const [sending, setSending] = useState(false)
  const [thanked, setThanked] = useState(false)
  const group = useRef<HTMLDivElement>(null)
  const name = useId()

  useEffect(() => {
    if (!thanked) return
    const timer = setTimeout(() => setThanked(false), REPORTED_TOAST_MS)
    return () => clearTimeout(timer)
  }, [thanked])

  const toast = (
    <Toasts>
      {thanked && (
        <Toast icon="check-circle" onClose={() => setThanked(false)} locale={locale}>
          {t('assistant.report.sent', locale)}
        </Toast>
      )}
    </Toasts>
  )

  if (reported) {
    return (
      <>
        <p className="iv-t-caption iv-muted">
          <Icon name="flag" size="sm" />
          {t('assistant.report.done', locale)}
        </p>
        {toast}
      </>
    )
  }

  const tooLong = details.trim().length > REPORT_DETAILS_MAX
  const send = async () => {
    if (sending) return
    if (!reason) {
      setMissing(true)
      // The group in error takes the focus (D1 v40 state 3): its first radio.
      group.current?.querySelector<HTMLInputElement>('input[type="radio"]')?.focus()
      return
    }
    if (tooLong) return
    setSending(true)
    setFailed(false)
    const done = await onReport(reason, details).catch(() => false)
    setSending(false)
    if (!done) {
      setFailed(true)
      return
    }
    setOpen(false)
    setThanked(true)
  }

  return (
    <>
      <Button variant="tertiary" size="sm" icon="flag" onClick={() => setOpen(true)}>
        {t('assistant.report.button', locale)}
        <span className="iv-sr">{t('assistant.report.button.rest', locale)}</span>
      </Button>
      <Dialog
        open={open}
        onClose={() => {
          if (!sending) setOpen(false)
        }}
        title={t('assistant.report.title', locale)}
        phoneSheet
        locale={locale}
        actions={
          <>
            <Button variant="secondary" disabled={sending} onClick={() => setOpen(false)}>
              {t('assistant.report.cancel', locale)}
            </Button>
            <Button busy={sending} onClick={send}>
              {t('assistant.report.send', locale)}
            </Button>
          </>
        }
      >
        {failed && (
          <StatusBanner
            tone="error"
            title={t('assistant.report.failed.title', locale)}
            full
            locale={locale}
          >
            {t('assistant.report.failed', locale)}
          </StatusBanner>
        )}
        <div className="iv-report__answer">
          <p className="iv-t-caption iv-muted">{t('assistant.report.answer', locale)}</p>
          <p className="iv-t-footnote iv-report__quote">{excerpt}</p>
        </div>
        <FieldsNote locale={locale} />
        <div ref={group}>
          <RadioCards
            legend={t('assistant.report.legend', locale)}
            error={missing && !reason ? t('assistant.report.reason.missing', locale) : undefined}
          >
            {REASONS.map((r) => (
              <RadioCard
                key={r.value}
                name={name}
                value={r.value}
                checked={reason === r.value}
                aria-invalid={missing && !reason ? true : undefined}
                onChange={() => {
                  setReason(r.value)
                  setMissing(false)
                }}
                label={t(`assistant.report.${r.value}`, locale)}
                description={r.desc ? t(r.desc, locale) : undefined}
              />
            ))}
          </RadioCards>
        </div>
        <TextArea
          label={t('assistant.report.details', locale)}
          optional
          rows={2}
          value={details}
          onChange={setDetails}
          help={t('assistant.report.details.help', locale)}
          error={tooLong ? t('assistant.report.details.help', locale) : undefined}
          locale={locale}
        />
        <p className="iv-note">
          <Icon name="info" />
          <span>{t('assistant.report.note', locale)}</span>
        </p>
      </Dialog>
      {toast}
    </>
  )
}
