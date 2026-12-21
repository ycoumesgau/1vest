'use client'

import type { Locale } from '@1vest/i18n'
import { isRefusal, type Refusal, saidFor } from '@1vest/portal/refusal'
import { Button, Dialog, FieldsNote, StatusBanner, TextArea } from '@1vest/ui'
import { useState } from 'react'
import type { CorrectAnswer } from '../app/(parcours)/attestation/actions'
import { say } from '../lib/format'

const REASON_MAX = 300

/**
 * « Corriger l'attestation 2026 » (D2 v148 `PAR-62-suite`, states 4 and 5): the reason first,
 * required, dictated, 300 characters at most. The same Dialog changes it (« Modifier la raison »,
 * state 7).
 */
export function CorrectionReason({
  open,
  onClose,
  year,
  title,
  submit,
  text,
  initial = '',
  onDone,
  send,
  locale,
}: {
  open: boolean
  onClose: () => void
  year: number
  title: string
  /** « Préparer la version 2 », « Enregistrer la raison ». */
  submit: string
  /** What a correction does (« Corriger », D2 v148 `PAR-62-suite` state 4); none to change the reason. */
  text?: string
  initial?: string
  onDone: (answer: Extract<CorrectAnswer, { ok: true }>) => void
  send: (year: number, reason: string) => Promise<CorrectAnswer>
  locale: Locale
}) {
  const [reason, setReason] = useState(initial)
  const [error, setError] = useState<Refusal | 'reason' | 'too_long' | 'failed' | null>(null)
  const [busy, setBusy] = useState(false)
  const go = async () => {
    if (!reason.trim()) {
      setError('reason')
      return
    }
    setBusy(true)
    const answer = await send(year, reason.trim()).catch(() => null)
    setBusy(false)
    if (answer?.ok) {
      setError(null)
      onDone(answer)
    } else setError(answer && !answer.ok ? answer.error : 'failed')
  }
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      locale={locale}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {say('partner.firm.attest.correct.cancel', locale)}
          </Button>
          <Button variant="primary" onClick={go} busy={busy}>
            {submit}
          </Button>
        </>
      }
    >
      <div className="par-correct">
        {text && <p className="iv-t-body">{text}</p>}
        <FieldsNote locale={locale} />
        <TextArea
          placeholder={say('partner.firm.attest.correct.placeholder', locale)}
          label={say('partner.firm.attest.correct.reason', locale)}
          value={reason}
          onChange={(v) => {
            setReason(v)
            if (error === 'reason' && v.trim()) setError(null)
          }}
          maxLength={REASON_MAX}
          help={say('partner.firm.attest.correct.help', locale)}
          keepHelp
          error={
            error === 'reason'
              ? say('partner.firm.attest.correct.required', locale)
              : error === 'too_long'
                ? say('partner.firm.attest.correct.too_long', locale)
                : undefined
          }
          rows={3}
          locale={locale}
        />
        {(error === 'failed' || isRefusal(error ?? undefined)) && (
          <StatusBanner tone="error" locale={locale}>
            {saidFor(error ?? undefined, say('partner.firm.attest.correct.failed', locale), locale)}
          </StatusBanner>
        )}
      </div>
    </Dialog>
  )
}
