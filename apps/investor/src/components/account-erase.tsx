'use client'

import type { Locale } from '@1vest/i18n'
import { Button, Dialog, StatusBanner } from '@1vest/ui'
import { useState } from 'react'
import { eraseAccount } from './account-erase-action'
import './account-erase.css'

/**
 * INV-103 « Supprimer mon compte » (#1105, Google Play; D1 suite v39 `SupprimerCompte`, v42
 * `SupprimerCompteSuite`): the last box of the side column. An account of its own gets the
 * button and the dialog; a demo profile or a linked account gets the reason, no button, so no
 * control ends in an error. Once `core` has erased the account, this browser forgets it and the
 * page goes to the sign-in page with its banner.
 */
export type EraseTexts = {
  title: string
  lead: string
  button: string
  /** The reason in place of the button, for `demo` and `linked`. */
  reason?: string
  /** The `mailto:` of the reason for a linked account, written after it. */
  contact?: string
  /** What closes the sentence after the address. */
  contactEnd?: string
  dialog: string
  erased: string
  erasedLines: string[]
  kept: string
  keptLabel: string
  final: string
  cancel: string
  confirm: string
  ordersOne: string
  ordersMany: string
  /** One line per order in progress, already dated. */
  orders: string[]
  failedTitle: string
  failed: string
}

export function AccountErase({
  texts,
  locale,
  erasable = false,
  erase = eraseAccount,
}: {
  texts: EraseTexts
  locale: Locale
  /** Whether `core` lets this account erase itself (`open`): the button and the dialog. */
  erasable?: boolean
  /** Calls the portal's route; answers where to go once erased (a test gives its own). */
  erase?: () => Promise<{ ok: true; next: string } | { ok: false }>
}) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const confirm = async () => {
    if (!erasable) return
    setPending(true)
    setFailed(false)
    const answer = await erase().catch(() => ({ ok: false as const }))
    if (answer.ok) {
      window.location.assign(answer.next)
      return
    }
    setPending(false)
    setFailed(true)
  }
  return (
    <section className="iv-box inv-stack inv-gap12" aria-labelledby="h-erase">
      <h2 className="iv-t-headline" id="h-erase">
        {texts.title}
      </h2>
      {erasable ? (
        <>
          <p className="iv-t-footnote">{texts.lead}</p>
          <div>
            <Button
              variant="secondary"
              size="sm"
              icon="delete"
              className="inv-erase__button"
              onClick={() => setOpen(true)}
            >
              {texts.button}
            </Button>
          </div>
        </>
      ) : (
        <p className="iv-t-footnote">
          {texts.reason}
          {texts.contact && (
            <>
              {' '}
              <a className="iv-link" href={`mailto:${texts.contact}`}>
                {texts.contact}
              </a>
              {texts.contactEnd}
            </>
          )}
        </p>
      )}
      {erasable && (
        <Dialog
          open={open}
          onClose={() => {
            if (pending) return
            setOpen(false)
            setFailed(false)
          }}
          title={texts.dialog}
          role="alertdialog"
          stack
          locale={locale}
          actions={
            <>
              <Button
                variant="secondary"
                disabled={pending}
                onClick={() => {
                  setOpen(false)
                  setFailed(false)
                }}
              >
                {texts.cancel}
              </Button>
              <Button variant="danger" busy={pending} onClick={confirm}>
                {texts.confirm}
              </Button>
            </>
          }
        >
          {failed && (
            <StatusBanner tone="error" title={texts.failedTitle} full locale={locale}>
              {texts.failed}
            </StatusBanner>
          )}
          {texts.orders.length > 0 && (
            <StatusBanner
              tone="warning"
              title={texts.orders.length === 1 ? texts.ordersOne : texts.ordersMany}
              full
              locale={locale}
            >
              {texts.orders.length === 1 ? (
                texts.orders[0]
              ) : (
                <ul className="inv-erase__orders">
                  {texts.orders.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              )}
            </StatusBanner>
          )}
          <p>
            <b>{texts.erased}</b>
          </p>
          <ul className="inv-erase__list">
            {texts.erasedLines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p>
            <b>{texts.keptLabel}</b> {texts.kept}
          </p>
          <p>{texts.final}</p>
        </Dialog>
      )}
    </section>
  )
}
