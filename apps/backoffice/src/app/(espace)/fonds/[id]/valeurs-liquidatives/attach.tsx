'use client'

import { sendToCore, type Uploaded } from '@1vest/portal/upload'
import { FileRow, Icon } from '@1vest/ui'
import { useEffect, useRef, useState } from 'react'
import { type FiledDocument, fileFundDocument, prepareFundDocument } from '../actions'

type Piece =
  | { phase: 'sending'; name: string; pct: number }
  | { phase: 'filed'; name: string; doc: FiledDocument }

/**
 * BO-62 « Joindre un document » (D3 v145 `BO-62-vl`, « Un texte, ou un document joint »): a PDF
 * chosen here goes from the browser to `core`'s signed URL, then `core` files it among the fund's
 * staff documents as a NAV's publication (#583); the form carries its id (`sourceDocumentId`).
 * One document: joined, it is the kit's file row (`FileRow`, as BO-61's KID), its name, its pages,
 * « Voir » and « Retirer », which brings the button back.
 */
export function NavAttach({
  fundId,
  words,
  locale,
}: {
  fundId: string
  words: {
    attach: string
    see: string
    failed: string
    cap: string
    meta: { one: string; many: string; none: string }
  }
  locale: 'fr' | 'en'
}) {
  const input = useRef<HTMLInputElement>(null)
  const sent = useRef<{ file: File; uploaded: Uploaded } | null>(null)
  const [piece, setPiece] = useState<Piece | null>(null)
  const [error, setError] = useState<string | null>(null)
  const docId = piece?.phase === 'filed' ? piece.doc.id : ''
  const field = useRef<HTMLInputElement>(null)
  // Joined or withdrawn, the form hears it as a field typed (« Enregistrer » waits for a change).
  useEffect(() => {
    const own = field.current
    if (own?.value === docId) own.dispatchEvent(new Event('change', { bubbles: true }))
  }, [docId])
  const choose = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    setPiece({ phase: 'sending', name: file.name, pct: 0 })
    const uploaded = await sendToCore(file, fundId, prepareFundDocument, sent, {
      progress: (pct) => setPiece((p) => (p?.phase === 'sending' ? { ...p, pct } : p)),
    })
    if ('error' in uploaded) {
      setPiece(null)
      setError(uploaded.error === 'daily_cap' ? words.cap : words.failed)
      return
    }
    const filed = await fileFundDocument(fundId, uploaded, 'nav_statement').catch(() => null)
    sent.current = null
    if (!filed || 'error' in filed) {
      setPiece(null)
      setError(words.failed)
      return
    }
    setPiece({ phase: 'filed', name: file.name, doc: filed })
  }
  const pages = piece?.phase === 'filed' ? piece.doc.pageCount : null
  const meta =
    pages === null
      ? words.meta.none
      : (pages === 1 ? words.meta.one : words.meta.many).replace(
          '{{n}}',
          new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR').format(pages),
        )
  return (
    <>
      <input ref={field} type="hidden" name="sourceDocumentId" value={docId} />
      <input
        ref={input}
        type="file"
        accept="application/pdf"
        hidden
        onChange={(event) => {
          void choose(event.target.files?.[0])
          event.target.value = ''
        }}
      />
      {piece?.phase === 'sending' ? (
        <FileRow name={piece.name} state="sending" progress={piece.pct} locale={locale} />
      ) : piece?.phase === 'filed' ? (
        <FileRow
          name={piece.name}
          state="filed"
          message={meta}
          view={{ href: `/piece/${encodeURIComponent(piece.doc.id)}`, label: words.see }}
          onRemove={() => setPiece(null)}
          locale={locale}
        />
      ) : (
        <button
          type="button"
          className="iv-button iv-button--secondary iv-button--sm bo-start"
          onClick={() => input.current?.click()}
        >
          <Icon name="attach" size="sm" />
          {words.attach}
        </button>
      )}
      {error && (
        <p className="iv-field__help" role="alert">
          {error}
        </p>
      )}
    </>
  )
}
