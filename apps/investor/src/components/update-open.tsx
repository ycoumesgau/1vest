'use client'

import type { Locale } from '@1vest/i18n'
import { failedText } from '@1vest/portal/refusal'
import { Badge, Button, Dialog, StatusBanner } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { useEffect, useState, useTransition } from 'react'
import { BLOCK_SAVED_EVENT } from './file/use-block'

/**
 * An update the holder opened herself from INV-101 (#974, D1 suite v16 `MiseAJourOuverte`): the
 * badge of the block she changes, the way out while nothing is sent, and « Annuler mes
 * changements » once the review date has come during it.
 */

type Done = { ok: boolean; status?: number }

/** INV-101, where « Annuler la modification » lands, with its Toast. */
export const CANCELLED = '/profil/dossier?modification=annulee'

/** « En modification », then « Modifiée » once she has saved it, during this visit or before. */
export function EditBadge({
  kind,
  changed,
  texts,
}: {
  /** The block's kind, whose save in place (`BLOCK_SAVED_EVENT`) makes it « Modifiée ». */
  kind: string
  changed: boolean
  texts: { editing: string; changed: string }
}) {
  const [saved, setSaved] = useState(changed)
  useEffect(() => {
    const on = (event: Event) => {
      if ((event as CustomEvent<{ kind?: unknown }>).detail?.kind === kind) setSaved(true)
    }
    window.addEventListener(BLOCK_SAVED_EVENT, on)
    return () => window.removeEventListener(BLOCK_SAVED_EVENT, on)
  }, [kind])
  return <Badge tone="info">{saved ? texts.changed : texts.editing}</Badge>
}

export type CancelTexts = {
  title: string
  body: string
  go: string
  dialog: string
  dialogBody: string
  keep: string
  failed: string
}

/**
 * « Rien à changer finalement ? » under the rest of the file, while `core` would take it: its
 * confirmation, then INV-101 with « Modification annulée. ». A refusal is said in the dialog.
 */
export function CancelUpdate({
  run,
  texts,
  locale,
}: {
  run: () => Promise<Done>
  texts: CancelTexts
  locale: Locale
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [failed, setFailed] = useState<number | undefined | false>(false)
  const [busy, start] = useTransition()
  const go = () =>
    start(async () => {
      const result = await run()
      if (result.ok) {
        setOpen(false)
        router.push(CANCELLED)
        return
      }
      setFailed(result.status)
      // Refused by the file as it stands now (its review date come meanwhile, another tab): the
      // page is read again and shows what is left to do.
      if (result.status === 409) router.refresh()
    })
  return (
    <>
      <div className="iv-confirmbar">
        <p>
          <b>{texts.title}</b>
          {texts.body}
        </p>
        <Button
          variant="secondary"
          onClick={() => {
            setFailed(false)
            setOpen(true)
          }}
        >
          {texts.go}
        </Button>
      </div>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={texts.dialog}
        phoneSheet
        role="alertdialog"
        actions={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              {texts.keep}
            </Button>
            <Button busy={busy} onClick={go}>
              {texts.go}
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
        <p>{texts.dialogBody}</p>
      </Dialog>
    </>
  )
}

/**
 * « Annuler mes changements » at the foot of the block she changes, once the review date has come
 * during her update: `core` puts back her former declaration, which is then to confirm as the
 * rest; the page is read again.
 */
export function DiscardChanges({
  run,
  texts,
  locale,
}: {
  run: () => Promise<Done>
  /** The button alone: the block's foot holds it, beside her save (D1 suite v19, #1003). */
  texts: { go: string; failed: string }
  locale: Locale
}) {
  const router = useRouter()
  const [failed, setFailed] = useState<number | undefined | false>(false)
  const [busy, start] = useTransition()
  const go = () =>
    start(async () => {
      const result = await run()
      if (result.ok) {
        setFailed(false)
        router.refresh()
        return
      }
      setFailed(result.status)
      // Refused by the file as it stands now (its review date come meanwhile, another tab): the
      // page is read again and shows what is left to do.
      if (result.status === 409) router.refresh()
    })
  return (
    <>
      {failed !== false && (
        <StatusBanner tone="error" wide locale={locale}>
          {failedText(failed, texts.failed, locale)}
        </StatusBanner>
      )}
      <Button variant="tertiary" size="sm" busy={busy} onClick={go}>
        {texts.go}
      </Button>
    </>
  )
}
