'use client'

import { sendToCore, type Uploaded } from '@1vest/portal/upload'
import { Icon } from '@1vest/ui'
import { useRef, useState } from 'react'
import { fileNotice, prepareNotice } from './actions'

export type Notice = { id: string; title: string }

/**
 * BO-82 « Déposer un document » (D3 v145 `BO-82-annonce`, `-confirmation`): a PDF chosen here
 * goes from the browser to `core`'s signed URL, then `core` files it among the fund's documents;
 * the form carries its id (`notice`). The browser sends the bytes, never the portal's function.
 */
export function NoticeDrop({
  fundId,
  shareClassId,
  title,
  notice,
  onNotice,
  labelledBy,
  words,
}: {
  fundId: string
  shareClassId: string
  /** The title the notice is filed under: « Avis de distribution du 15/12/2026 ». */
  title: string
  notice: Notice | null
  onNotice: (notice: Notice | null) => void
  labelledBy: string
  words: {
    deposit: string
    depositOther: string
    later?: string
    see: string
    sending: string
    failed: string
    cap: string
  }
}) {
  const input = useRef<HTMLInputElement>(null)
  const sent = useRef<{ file: File; uploaded: Uploaded } | null>(null)
  const [state, setState] = useState<'idle' | 'sending' | 'failed' | 'cap'>('idle')
  const choose = async (file: File | undefined) => {
    if (!file || !fundId) return
    setState('sending')
    const uploaded = await sendToCore(file, fundId, prepareNotice, sent)
    if ('error' in uploaded) {
      setState(uploaded.error === 'daily_cap' ? 'cap' : 'failed')
      return
    }
    const filed = await fileNotice(fundId, shareClassId, uploaded.key, title).catch(() => null)
    sent.current = null
    if (!filed || 'error' in filed) {
      setState('failed')
      return
    }
    setState('idle')
    onNotice(filed)
  }
  return (
    <>
      {/* biome-ignore lint/a11y/useSemanticElements: the canvas's row of a field is a div, named by the field's label */}
      <div className="bo-row" role="group" aria-labelledby={labelledBy}>
        <input type="hidden" name="notice" value={notice?.id ?? ''} />
        {notice && (
          <>
            <span>{notice.title}</span>
            <a
              aria-haspopup="dialog"
              className="iv-link"
              href={`/piece/${encodeURIComponent(notice.id)}`}
              rel="noreferrer"
            >
              {words.see}
            </a>
          </>
        )}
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
        <button
          type="button"
          className={`iv-button iv-button--sm ${notice ? 'iv-button--tertiary' : 'iv-button--secondary'}`}
          aria-busy={state === 'sending' || undefined}
          disabled={!fundId}
          onClick={() => {
            if (state !== 'sending') input.current?.click()
          }}
        >
          {!notice && <Icon name="upload" size="sm" />}
          {notice ? words.depositOther : words.deposit}
        </button>
        {!notice && words.later && <span className="iv-muted">{words.later}</span>}
      </div>
      {state !== 'idle' && (
        <p className="iv-field__help" role={state === 'sending' ? 'status' : 'alert'}>
          {state === 'sending' ? words.sending : state === 'cap' ? words.cap : words.failed}
        </p>
      )}
    </>
  )
}
