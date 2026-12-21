'use client'

import type { Locale } from '@1vest/i18n'
import { failedText } from '@1vest/portal/refusal'
import { Button, Dialog, StatusBanner } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import type { Done } from '@/lib/done'

/**
 * INV-34 « Supprimer ce brouillon » (D1 v236 `SuiviBrouillon`, `SuiviBrouillonSupprimer`): a link
 * in the side column opens the confirmation; deleted, she lands on « Mes souscriptions », which
 * says so (`SouscriptionsBrouillonSupprime`, from `next`). A refusal is said in the dialog.
 */
export function DeleteDraft({
  remove,
  next,
  texts,
  locale,
}: {
  remove: () => Promise<Done>
  next: string
  texts: {
    go: string
    title: string
    body: string
    note: string
    keep: string
    confirm: string
    failed: string
  }
  locale: Locale
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [failed, setFailed] = useState<number | false>(false)
  const [busy, start] = useTransition()
  const go = () =>
    start(async () => {
      const result = await remove()
      // Already gone (deleted in another tab): nothing to retry.
      if (result.ok || result.status === 404) {
        setOpen(false)
        router.push(next)
        return
      }
      setFailed(result.status)
    })
  return (
    <>
      <button
        type="button"
        className="iv-link iv-t-footnote"
        onClick={() => {
          setFailed(false)
          setOpen(true)
        }}
      >
        {texts.go}
      </button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={texts.title}
        phoneSheet
        role="alertdialog"
        actions={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              {texts.keep}
            </Button>
            <Button variant="danger" busy={busy} onClick={go}>
              {texts.confirm}
            </Button>
          </>
        }
        locale={locale}
      >
        {failed !== false && (
          <StatusBanner tone="error" wide locale={locale}>
            {failedText(failed, texts.failed, locale)}
          </StatusBanner>
        )}
        <p>{texts.body}</p>
        <p className="iv-t-footnote iv-muted">{texts.note}</p>
      </Dialog>
    </>
  )
}
