'use client'

import type { Locale } from '@1vest/i18n'
import {
  Button,
  Dialog,
  type DictationSettle,
  FieldsNote,
  Icon,
  StatusBanner,
  TextArea,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { useRef, useState, useTransition } from 'react'
import type { Done } from '@/lib/done'
import { REASON_MOST } from '@/lib/orders'

export type ReasonTexts = {
  ask: string
  title: string
  body: string
  message: string
  /** « {{n}} caractères sur 1 000 », filled with the count. */
  count: string
  /** « 1 000 caractères au plus », the field empty. */
  most: string
  missing: string
  /** « … Raccourcissez-le de {{n}} caractères. », filled with the characters over. */
  long: string
  note: string
  send: string
  retry: string
  cancel: string
  failedTitle: string
  failed: string
}

/**
 * A write with the client's own words, in a wide dialog that is a full-screen sheet under 600 px,
 * the text area with dictation, 1 000 characters at most. INV-52 « Demander une modification »
 * (D1 v171 `MontantModification`, `Vide`, `Long`, `Echec`, `MMontantModification`): the button
 * opens the message to the adviser; sent, the order goes back to the adviser and the client lands
 * on its tracking (`SuiviModification`). INV-34 « Annuler ma souscription » before the signature
 * (D1 v174 `SuiviAnnuler`, `Vide`, `Echec` and their sheets): a link opens it, the write is
 * `danger`; done, the tracking shows the order cancelled (`SuiviAnnulee`).
 */
export function ReasonDialog({
  send,
  next,
  texts,
  trigger = 'button',
  label,
  danger = false,
  rows = 6,
  locale,
}: {
  send: (reason: string) => Promise<Done>
  next: string
  texts: ReasonTexts
  /**
   * « Demander une modification » is a secondary button; « Annuler ma souscription » a link;
   * `inline`, a link within a sentence, named by `label` (« … demandez-lui une modification »,
   * D1 v177 `MontantConseilleSeuil`).
   */
  trigger?: 'button' | 'link' | 'inline'
  label?: string
  danger?: boolean
  rows?: number
  locale: Locale
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<'missing' | 'long' | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, start] = useTransition()
  const settle = useRef<DictationSettle | null>(null)

  const show = () => {
    setError(null)
    setFailed(false)
    setOpen(true)
  }

  const go = () =>
    start(async () => {
      // A dictation under way gives its last words first (D0 v90).
      const words = settle.current ? await settle.current() : reason
      if (words !== reason) setReason(words)
      // An empty or too long message never leaves the screen (`MontantModificationVide`, `Long`).
      const local = checkOf(words)
      if (local) {
        setError(local)
        return
      }
      const result = await sendOf(send, words)
      if (result === 'sent' || result === 'moved') {
        setOpen(false)
        router.push(next)
        return
      }
      setError(result === 'too_long' ? 'long' : result === 'required' ? 'missing' : null)
      // The words are kept: « Réessayer » sends them again (`MontantModificationEchec`, `SuiviAnnulerEchec`).
      setFailed(result === 'failed')
    })

  const length = reason.trim().length
  const message =
    error === 'missing'
      ? texts.missing
      : error === 'long'
        ? fill(texts.long, Math.max(length - REASON_MOST, 0), locale)
        : undefined

  return (
    <>
      {trigger === 'inline' ? (
        <button type="button" className="iv-link" onClick={show}>
          {label ?? texts.ask}
        </button>
      ) : trigger === 'link' ? (
        <button type="button" className="iv-link iv-t-footnote" onClick={show}>
          {texts.ask}
        </button>
      ) : (
        <Button variant="secondary" onClick={show}>
          {texts.ask}
        </Button>
      )}
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={texts.title}
        wide
        stack
        role={danger ? 'alertdialog' : 'dialog'}
        actions={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              {texts.cancel}
            </Button>
            <Button variant={danger ? 'danger' : 'primary'} busy={busy} onClick={go}>
              {failed ? texts.retry : texts.send}
            </Button>
          </>
        }
        locale={locale}
      >
        {failed && (
          <StatusBanner tone="error" title={texts.failedTitle} wide locale={locale}>
            {texts.failed}
          </StatusBanner>
        )}
        <p>{texts.body}</p>
        <FieldsNote locale={locale} />
        <TextArea
          label={texts.message}
          value={reason}
          rows={rows}
          onChange={(value) => {
            setReason(value)
            if (error === 'missing' && value.trim()) setError(null)
            if (error === 'long' && value.trim().length <= REASON_MOST) setError(null)
          }}
          help={length > 0 ? fill(texts.count, length, locale) : texts.most}
          error={message}
          // The rule or the count stays under the error (D0 v94, D1 `MontantModificationLong`).
          keepHelp
          settle={settle}
          locale={locale}
        />
        <p className="iv-note">
          <Icon name="info" />
          <span>{texts.note}</span>
        </p>
      </Dialog>
    </>
  )
}

/** A text with its number, written as the language writes it (« 1 028 », « 1,028 »). */
const fill = (text: string, n: number, locale: Locale) =>
  text.replace('{{n}}', n.toLocaleString(locale === 'en' ? 'en-GB' : 'fr-FR'))

/** What the screen refuses before sending: an empty message, or one over 1 000 characters. */
export function checkOf(reason: string): 'missing' | 'long' | null {
  const text = reason.trim()
  if (!text) return 'missing'
  return text.length > REASON_MOST ? 'long' : null
}

/**
 * What became of a message: sent; refused for its text (`core`'s `fields.reason`); or the order no
 * longer open to it (409, 403, 404: it moved, by the adviser or in another tab; 401: the session
 * ended), where trying again cannot work and the tracking shows where it is, or the sign-in; else
 * a failure worth a retry.
 */
export async function sendOf(
  send: (reason: string) => Promise<Done>,
  reason: string,
): Promise<'sent' | 'required' | 'too_long' | 'moved' | 'failed'> {
  const result = await send(reason)
  if (result.ok) return 'sent'
  const why = result.fields?.reason
  if (why === 'too_long') return 'too_long'
  if (why) return 'required'
  return [401, 403, 404, 409].includes(result.status) ? 'moved' : 'failed'
}
