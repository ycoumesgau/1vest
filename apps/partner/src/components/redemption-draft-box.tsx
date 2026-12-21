'use client'

import { type Locale, t } from '@1vest/i18n'
import { failedText } from '@1vest/portal/refusal'
import { Button, ButtonLink, Dialog, Toast, Toasts } from '@1vest/ui'
import NextLink from 'next/link'
import { type ReactNode, useState } from 'react'

/**
 * The firm's draft on the client's « Synthèse » (D2 v166 `PAR-21-rachat-suite` 8): its card
 * with « Reprendre » and « Retirer le brouillon », the confirmation, then « Brouillon de rachat
 * retiré. ». The card leaves at once; `core` gives back the units it held.
 */
export function RedemptionDraftBox({
  id,
  children,
  resumeHref,
  body,
  withdraw,
  locale,
}: {
  id: string
  /** The card's head, rows and note, written on the server. */
  children: ReactNode
  resumeHref: string
  /** « Il n'a pas été envoyé à Camille Vasseur. … » */
  body: string
  withdraw: (id: string) => Promise<{ ok: boolean; status?: number }>
  locale: Locale
}) {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<number | false>(false)
  const [gone, setGone] = useState(false)
  const [told, setTold] = useState(false)
  const confirm = async () => {
    setBusy(true)
    setFailed(false)
    const done = await withdraw(id).catch(() => ({ ok: false, status: 0 }))
    setBusy(false)
    setAsking(false)
    if (done.ok) {
      setGone(true)
      setTold(true)
    } else setFailed(done.status ?? 0)
  }
  return (
    <>
      {!gone && (
        <section className="iv-box" aria-labelledby={`rachat-${id}`}>
          {children}
          <div className="iv-hstack par-rach-draft-actions">
            <ButtonLink as={NextLink} href={resumeHref} variant="secondary" size="sm">
              {t('partner.rach.box.resume', locale)}
            </ButtonLink>
            <Button variant="tertiary" size="sm" onClick={() => setAsking(true)}>
              {t('partner.rach.box.withdraw', locale)}
            </Button>
          </div>
          {failed !== false && (
            <p className="iv-field__error par-rach-refused" role="alert">
              {failedText(failed, t('partner.rach.withdraw.error', locale), locale)}
            </p>
          )}
        </section>
      )}
      <Dialog
        open={asking}
        onClose={() => !busy && setAsking(false)}
        role="alertdialog"
        title={t('partner.rach.withdraw.title', locale)}
        actions={
          <>
            <Button variant="secondary" disabled={busy} onClick={() => setAsking(false)}>
              {t('partner.rach.withdraw.cancel', locale)}
            </Button>
            <Button variant="primary" busy={busy} onClick={() => void confirm()}>
              {t('partner.rach.box.withdraw', locale)}
            </Button>
          </>
        }
        locale={locale}
      >
        <p>{body}</p>
      </Dialog>
      <Toasts>
        {told && (
          <Toast icon="check-circle" onClose={() => setTold(false)} locale={locale}>
            {t('partner.rach.withdraw.done', locale)}
          </Toast>
        )}
      </Toasts>
    </>
  )
}
