'use client'

import type { Locale } from '@1vest/i18n'
import { Dialog } from '@1vest/ui'
import { useMemo, useState, useSyncExternalStore } from 'react'
import { formatsOf } from '../../../../lib/formats'
import { cancelDeposit } from './actions'

/** Whether the page is at a phone's width (below 600 px, as the canvas's 390 frames). */
export function usePhone(): boolean {
  return useSyncExternalStore(
    (change) => {
      const query = window.matchMedia('(max-width: 599.98px)')
      query.addEventListener('change', change)
      return () => query.removeEventListener('change', change)
    },
    () => window.matchMedia('(max-width: 599.98px)').matches,
    () => false,
  )
}

/**
 * « Annuler le dépôt » and its confirmation (D3 v202 `BO-71-etats` 7): the files sent are
 * deleted, then the page goes back to « Documents » with its toast. From step 1 and from BO-70's
 * banner of an open deposit (state 8).
 */
export function CancelDeposit({
  depositId,
  files,
  className,
  disabled = false,
  locale,
}: {
  depositId: string | null
  files: number
  className: string
  /** Inactive while « Publier » runs, as « Retour » is (D3 v204, state 9). */
  disabled?: boolean
  locale: Locale
}) {
  const say = useMemo(() => formatsOf(locale).say, [locale])
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const go = async () => {
    if (!depositId) return
    setBusy(true)
    setFailed(false)
    const answer = await cancelDeposit(depositId).catch(() => ({ error: 'failed' }))
    if (answer && 'error' in answer) {
      setFailed(true)
      setBusy(false)
    }
  }
  return (
    <>
      <button
        type="button"
        className={className}
        aria-haspopup={depositId ? 'dialog' : undefined}
        aria-disabled={disabled || undefined}
        onClick={() => {
          if (disabled) return
          if (depositId) setOpen(true)
          else window.location.assign('/documents')
        }}
      >
        {say('bo.dep.cancel')}
      </button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        role="alertdialog"
        title={say('bo.dep.cancel.title')}
        locale={locale}
        actions={
          <>
            <button
              type="button"
              className="iv-button iv-button--tertiary"
              onClick={() => setOpen(false)}
            >
              {say('bo.dep.cancel.keep')}
            </button>
            <button
              type="button"
              className="iv-button iv-button--danger"
              disabled={busy || undefined}
              aria-busy={busy || undefined}
              onClick={() => void go()}
            >
              {say('bo.dep.cancel')}
            </button>
          </>
        }
      >
        <p>
          {say(files === 1 ? 'bo.dep.cancel.text.one' : 'bo.dep.cancel.text.many', { n: files })}
        </p>
        <p className="bo-sub">{say('bo.dep.cancel.note')}</p>
        {failed && (
          <p className="iv-field__error" role="alert">
            {say('bo.dep.error.failed')}
          </p>
        )}
      </Dialog>
    </>
  )
}
