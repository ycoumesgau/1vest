'use client'

import type { Locale } from '@1vest/i18n'
import { sendToCore, type Uploaded } from '@1vest/portal/upload'
import { FileDrop, FileRow, TextArea } from '@1vest/ui'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { attachEmailed, prepareEmailed } from '../emailed-actions'

const MAX_BYTES = 20 * 1024 * 1024
const ACCEPT = 'application/pdf,image/jpeg,image/png'

type Piece =
  | { phase: 'sending'; name: string; pct: number }
  | { phase: 'ready'; name: string; uploaded: Uploaded }
  | { phase: 'failed'; name: string; message: string }

/**
 * « Joindre la pièce reçue » (D3 v209 `BO-21-email-etats`, state 3): the drop zone opens under
 * the thread; once sent, the file's row says its origin, fixed by the system (« Reçu par e-mail
 * et saisi par 1vest, le … »). One file per answer; the message is optional. « Joindre et clore
 * la demande » waits for the file, saying why (« Déposez la pièce reçue. »).
 */
export function EmailedAttach({
  requestId,
  back,
  cancel,
  words,
  locale,
}: {
  requestId: string
  /** The tab, with the gesture open: where a refusal comes back to. */
  back: string
  /** The tab, the gesture closed. */
  cancel: string
  words: {
    dropTitle: string
    dropOver: string
    dropHint: string
    origin: string
    sending: string
    failed: string
    content: string
    message: string
    help: string
    submit: string
    missing: string
    cancel: string
    errors: Record<string, string>
  }
  locale: Locale
}) {
  const router = useRouter()
  const [piece, setPiece] = useState<Piece | null>(null)
  const [body, setBody] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const sent = useRef<{ file: File; uploaded: Uploaded } | null>(null)
  const why = useRef<HTMLParagraphElement>(null)

  const take = async (files: File[]) => {
    const file = files[0]
    if (!file) return
    setError('')
    if (file.size > MAX_BYTES) {
      return setPiece({ phase: 'failed', name: file.name, message: words.content })
    }
    setPiece({ phase: 'sending', name: file.name, pct: 0 })
    const done = await sendToCore(file, requestId, prepareEmailed, sent, {
      progress: (pct) =>
        setPiece((p) => (p?.phase === 'sending' && p.name === file.name ? { ...p, pct } : p)),
    })
    if ('error' in done) {
      return setPiece({
        phase: 'failed',
        name: file.name,
        message: done.error === 'content' ? words.content : words.failed,
      })
    }
    setPiece({ phase: 'ready', name: file.name, uploaded: done })
  }

  // The reason takes the focus once it is drawn: before, on the first press, there is none yet.
  useEffect(() => {
    if (error) why.current?.focus()
  }, [error])

  const submit = async () => {
    if (busy) return
    if (piece?.phase !== 'ready') {
      setError(words.missing)
      return
    }
    setBusy(true)
    const answer = await attachEmailed(requestId, piece.uploaded, body, back).catch(() => ({
      error: 'failed',
    }))
    if ('to' in answer) return router.push(answer.to)
    setBusy(false)
    setError(words.errors[answer.error] ?? words.errors.failed ?? words.failed)
  }

  return (
    <div className="bo-stack">
      {piece?.phase === 'ready' ? (
        <FileRow
          name={piece.name}
          state="ok"
          message={words.origin}
          onReplace={() => setPiece(null)}
          locale={locale}
        />
      ) : piece?.phase === 'sending' ? (
        <FileRow
          name={piece.name}
          state="sending"
          progress={piece.pct}
          message={words.sending}
          locale={locale}
        />
      ) : (
        <>
          <FileDrop
            title={words.dropTitle}
            overTitle={words.dropOver}
            hint={words.dropHint}
            accept={ACCEPT}
            maxBytes={MAX_BYTES}
            onFiles={(files) => void take(files)}
            locale={locale}
          />
          {piece?.phase === 'failed' && (
            <FileRow name={piece.name} state="error" message={piece.message} locale={locale} />
          )}
        </>
      )}
      <TextArea
        label={words.message}
        optional
        rows={3}
        value={body}
        onChange={setBody}
        help={words.help}
        locale={locale}
      />
      {error && (
        <p className="iv-field__error" role="alert" ref={why} tabIndex={-1}>
          {error}
        </p>
      )}
      <div className="bo-actions">
        <button
          type="button"
          className="iv-button iv-button--primary"
          aria-disabled={piece?.phase !== 'ready' || busy || undefined}
          aria-busy={busy || undefined}
          onClick={() => void submit()}
        >
          {words.submit}
        </button>
        <Link className="iv-button iv-button--tertiary" href={cancel}>
          {words.cancel}
        </Link>
      </div>
    </div>
  )
}
