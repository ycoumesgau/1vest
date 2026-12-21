'use client'

import type { Locale } from '@1vest/i18n'
import { failedText } from '@1vest/portal/refusal'
import { Button } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { useId, useState } from 'react'
import { type ResendAnswer, resendInvitation } from '../app/(espace)/clients/[id]/contact-actions'

export type ResendTexts = {
  label: string
  /** « Possible à partir du 08/12/2026, 10:12 », while PAR-26's 48 hours run. */
  held: string | null
  sent: string
  failed: string
}

/**
 * « Renvoyer l'invitation » in PAR-21's « Contact » block (D2 v178 `PAR-26-suite` state 15 a):
 * disabled, with when it may go, during the 48 hours after the last invitation or reminder.
 */
export function ResendInvitation({
  holderId,
  texts,
  locale,
}: {
  holderId: string
  texts: ResendTexts
  locale: Locale
}) {
  const router = useRouter()
  const note = useId()
  const [busy, setBusy] = useState(false)
  const [answer, setAnswer] = useState<ResendAnswer | null>(null)
  return (
    <div className="par-contact__resend">
      <Button
        variant="secondary"
        size="sm"
        busy={busy}
        disabled={!!texts.held}
        aria-describedby={texts.held ? note : undefined}
        onClick={async () => {
          setBusy(true)
          const result = await resendInvitation(holderId).catch(
            (): ResendAnswer => ({ ok: false, error: 'failed' }),
          )
          setBusy(false)
          setAnswer(result)
          router.refresh()
        }}
      >
        {texts.label}
      </Button>
      {texts.held && <small id={note}>{texts.held}</small>}
      {answer?.ok && (
        <span className="iv-t-footnote" role="status">
          {texts.sent}
        </span>
      )}
      {answer && !answer.ok && answer.error === 'failed' && (
        <span className="iv-field__error" role="alert">
          {failedText(answer.status, texts.failed, locale)}
        </span>
      )}
    </div>
  )
}
