'use client'

import type { Locale } from '@1vest/i18n'
import { scanPiece, useInShell } from '@1vest/portal/native'
import { Button, Icon, IllustrationSlot, Logo } from '@1vest/ui'
import { useRef, useState } from 'react'
import { putBytes } from '../file/piece'

/** What the phone sends (capture links ADR): a JPEG or a PNG, as a piece of the file at most. */
const PHOTO_TYPES = ['image/jpeg', 'image/png']
const MAX_BYTES = 20 * 1024 * 1024
/** The link's limit of photos in one sitting (`core`'s `MAX_PHOTOS`). */
export const MAX_PHOTOS = 6

export type CaptureTexts = {
  title: string
  shown: string
  lead: string
  connected: string
  note: string
  take: string
  tip: string
  sent: string
  /** « Page {{n}} ». */
  page: string
  pageSent: string
  retake: string
  /** « Photographier l'autre face », for a card only: any other piece is one page. */
  another?: string
  finish: string
  finishNote: string
  /** « Terminer » not heard by `core`: she tries again (#785, interim). */
  finishFailed: string
  done: string
  refused: string
  expiredTitle: string
  expiredText: string
}

type Step<T> = ({ ok: true } & T) | { ok: false; gone: boolean }

export type CaptureSend = {
  prepare: (photo: {
    mimeType: string
    sizeBytes: number
    replaces?: string
  }) => Promise<Step<{ url: string }>>
  send: (replaces?: string) => Promise<Step<{ documentId: string; photos: number }>>
  finish: () => Promise<Step<object>>
}

/** A photo of this sitting: its row, « Page n », its id once filed (for « Reprendre »). */
type Row = {
  n: number
  documentId?: string
  state: 'sending' | 'sent' | 'error'
  progress: number
}

/**
 * MOB-06 on the phone (D1 `MPhoto`): the arrival by the QR code, « Prendre une photo », each photo
 * sent as « Page n » with « Reprendre », « Photographier l'autre face » and « Terminer »; and the
 * link no longer valid. In the app, the phone's scanner takes the photo (MOB-03); in a browser,
 * its camera. The page opens no session: it only knows the kind of document asked (issue #785
 * lists the states MPhoto does not draw and their interim form).
 */
export function CapturePhone({
  photos: already,
  send,
  texts,
  locale,
  gone: initiallyGone = false,
}: {
  /** Photos this link already filed, from a page opened again. */
  photos: number
  send: CaptureSend
  texts: CaptureTexts
  locale: Locale
  gone?: boolean
}) {
  const [rows, setRows] = useState<Row[]>(() =>
    Array.from({ length: already }, (_, i) => ({ n: i + 1, state: 'sent', progress: 100 })),
  )
  const [gone, setGone] = useState(initiallyGone)
  const [done, setDone] = useState(false)
  const [finishing, setFinishing] = useState(false)
  const [finishFailed, setFinishFailed] = useState(false)
  const camera = useRef<HTMLInputElement>(null)
  /** The row a picked photo goes to: a new page, or one taken again. */
  const target = useRef<Row | null>(null)
  const app = useInShell()

  const update = (n: number, patch: Partial<Row>) =>
    setRows((now) => now.map((r) => (r.n === n ? { ...r, ...patch } : r)))

  const upload = async (file: File, row: Row) => {
    // A photo taken again (« Reprendre », or after a refusal of it) replaces the one it took.
    const replaces = row.documentId
    setRows((now) =>
      now.some((r) => r.n === row.n)
        ? now.map((r) => (r.n === row.n ? { ...r, state: 'sending', progress: 0 } : r))
        : [...now, { n: row.n, state: 'sending', progress: 0 }],
    )
    // Refused, the row says so; a photo taken again keeps the one before it filed meanwhile.
    const fail = (outcome?: { gone: boolean }) =>
      outcome?.gone ? setGone(true) : update(row.n, { state: 'error' })
    if (!PHOTO_TYPES.includes(file.type) || file.size > MAX_BYTES) return fail()
    const ready = await send
      .prepare({ mimeType: file.type, sizeBytes: file.size, ...(replaces ? { replaces } : {}) })
      .catch(() => null)
    if (!ready?.ok) return fail(ready ?? undefined)
    const put = await putBytes(ready.url, file, (pct) => update(row.n, { progress: pct }))
    if (!put) return fail()
    const filed = await send.send(replaces).catch(() => null)
    if (!filed?.ok) return fail(filed ?? undefined)
    update(row.n, { state: 'sent', progress: 100, documentId: filed.documentId })
  }

  const take = (row: Row) => {
    target.current = row
    if (app)
      void scanPiece(texts.title).then((file) => {
        if (file) void upload(file, row)
      })
    else camera.current?.click()
  }

  const sent = rows.filter((r) => r.state === 'sent').length
  const sending = rows.some((r) => r.state === 'sending')
  const next = (): Row => {
    // A refused photo is taken again in its own row; else a new page.
    const failed = rows.find((r) => r.state === 'error')
    return failed ?? { n: rows.length + 1, state: 'sending', progress: 0 }
  }

  const finish = async () => {
    setFinishing(true)
    setFinishFailed(false)
    const answer = await send.finish().catch(() => null)
    setFinishing(false)
    if (answer?.ok) setDone(true)
    else if (answer?.gone) setGone(true)
    else setFinishFailed(true)
  }

  const head = (
    <header className="inv-capture__head">
      <Logo className="inv-capture__logo" locale={locale} />
    </header>
  )

  if (gone)
    return (
      <section className="inv-capture" aria-labelledby="capture-title">
        {head}
        <main id="contenu" tabIndex={-1} className="inv-capture__main inv-capture__main--center">
          <div className="iv-empty inv-capture__empty">
            <span className="iv-empty__icon">
              <Icon name="hourglass" size="lg" />
            </span>
            <h1 className="iv-t-title-2" id="capture-title">
              {texts.expiredTitle}
            </h1>
            <p>{texts.expiredText}</p>
          </div>
        </main>
      </section>
    )

  const arrival = rows.length === 0
  // « Photo envoyée » once one is: a first photo still sending, or refused, keeps the arrival's.
  const told = sent > 0
  return (
    <section className="inv-capture" aria-labelledby="capture-title">
      {head}
      <main id="contenu" tabIndex={-1} className="inv-capture__main">
        <div className="iv-illuhead">
          <IllustrationSlot state={told ? 'resolved' : 'idle'} />
          <h1 className="iv-t-title-2" id="capture-title">
            {told ? texts.sent : texts.title}
          </h1>
          {told ? <p role="status">{done ? texts.done : texts.shown}</p> : <p>{texts.lead}</p>}
        </div>
        {arrival ? (
          <>
            <p className="iv-handover__state" role="status">
              <Icon name="check-circle" />
              {texts.connected}
            </p>
            <div className="iv-note">
              <Icon name="lock" size="sm" />
              <span>{texts.note}</span>
            </div>
          </>
        ) : (
          <div className="inv-capture__rows">
            {rows.map((row) => (
              <PhotoRow
                key={row.n}
                row={row}
                texts={texts}
                retake={done || sending ? undefined : () => take(row)}
              />
            ))}
          </div>
        )}
        {!done && (
          <div className="inv-capture__foot">
            {arrival ? (
              <>
                <Button
                  variant="primary"
                  size="lg"
                  block
                  icon="camera"
                  onClick={() => take(next())}
                >
                  {texts.take}
                </Button>
                <p className="iv-t-caption iv-muted iv-center">{texts.tip}</p>
              </>
            ) : (
              <>
                {rows.some((r) => r.state === 'error') ||
                (texts.another && rows.length < MAX_PHOTOS) ? (
                  <Button
                    variant="primary"
                    size="lg"
                    block
                    icon="camera"
                    disabled={sending}
                    onClick={() => take(next())}
                  >
                    {rows.some((r) => r.state === 'error') ? texts.take : texts.another}
                  </Button>
                ) : null}
                <Button
                  variant="tertiary"
                  block
                  disabled={sending || sent === 0}
                  busy={finishing}
                  onClick={() => void finish()}
                >
                  {texts.finish}
                </Button>
                {finishFailed && (
                  <p className="iv-t-footnote iv-center" role="alert">
                    {texts.finishFailed}
                  </p>
                )}
                <p className="iv-t-caption iv-muted iv-center">{texts.finishNote}</p>
              </>
            )}
          </div>
        )}
        <input
          ref={camera}
          type="file"
          className="iv-sr"
          tabIndex={-1}
          aria-hidden="true"
          accept="image/jpeg,image/png"
          capture="environment"
          onChange={(event) => {
            const [file] = Array.from(event.currentTarget.files ?? [])
            event.currentTarget.value = ''
            const row = target.current
            if (file && row) void upload(file, row)
          }}
        />
      </main>
    </section>
  )
}

/** « Page n · Envoyée » with « Reprendre » (MPhoto); sending, its progress; refused, the reason. */
function PhotoRow({ row, texts, retake }: { row: Row; texts: CaptureTexts; retake?: () => void }) {
  const name = texts.page.replace('{{n}}', String(row.n))
  return (
    <div
      className={`iv-file${row.state === 'sent' ? ' iv-file--ok' : ''}${row.state === 'error' ? ' iv-file--error' : ''}`}
      role={row.state === 'error' ? 'alert' : undefined}
    >
      <span className="iv-file__thumb">
        <Icon name="id-card" />
      </span>
      <span className="iv-file__text">
        <span className="iv-file__name">{name}</span>
        <span className="iv-file__meta">
          {row.state === 'sent' && (
            <>
              <Icon name="check-circle" />
              {texts.pageSent}
            </>
          )}
          {row.state === 'error' && (
            <>
              <Icon name="error" />
              {texts.refused}
            </>
          )}
        </span>
        {row.state === 'sending' && (
          <span
            className="iv-progress"
            role="progressbar"
            aria-label={name}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(row.progress)}
          >
            <span style={{ width: `${row.progress}%` }} />
          </span>
        )}
      </span>
      {row.state === 'sent' && row.documentId && retake && (
        <Button variant="secondary" onClick={retake}>
          {texts.retake}
        </Button>
      )}
    </div>
  )
}
