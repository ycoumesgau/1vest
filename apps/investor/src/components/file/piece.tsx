'use client'

import { type Locale, t } from '@1vest/i18n'
import { scanPiece, useInShell } from '@1vest/portal/native'
import { Button, EmptyState, FileDrop, FileRow, jpegOf, StatusBanner } from '@1vest/ui'
import { useContext, useEffect, useRef, useState } from 'react'
import { OpenHandover } from '../journey'
import { PhoneCode, type PieceCapture } from './phone-code'
import { PiecePeek } from './piece-peek'

/**
 * What a piece of the file may be, as `core` takes every piece (D1 since v205, frames.md 6.99);
 * a HEIC photo is taken too, converted to JPEG before it goes (#887, `withHeic`).
 */
const ACCEPT = 'application/pdf,image/jpeg,image/png'
const MAX_BYTES = 20 * 1024 * 1024

/**
 * The daily cap of uploads (#227; D0 v95, DemoLimits): an information banner, never red, over the
 * drop zone, closable, that says what the demonstration limits, that the file did not go, and
 * when it comes back; its verb on one line, as D0 does (the partner portal's `UploadCap`).
 */
export function UploadCap({ onDismiss, locale }: { onDismiss: () => void; locale: Locale }) {
  const [before, after] = t('inv.upload.cap.body', locale).split('{{verb}}')
  return (
    <StatusBanner
      className="iv-demolimit"
      title={t('inv.upload.cap.title', locale)}
      onDismiss={onDismiss}
      locale={locale}
    >
      {' '}
      <span>
        {before}
        <span className="iv-nowrap">{t('inv.upload.cap.verb', locale)}</span>
        {after}
      </span>
    </StatusBanner>
  )
}

/** A piece filed in the holder's file: its id in the block, its name on the row. */
/** A piece filed; `scanned` when the app's scanner took it (MOB-03, D1 (suite) v56 2 b). */
export type Piece = { id: string; name: string; scanned?: true }

export type PieceTexts = {
  /** « Glissez ici votre RIB ». */
  drop: string
  over: string
  hint: string
  /** « Photo avec mon téléphone », at the desk: the code to carry on with the phone. */
  phone: string
  /** « Prendre une photo », on a phone (D1 `MIdentite`): its camera. */
  camera: string
  /** « Bien reçu ». */
  received: string
  /** « Ce document est conservé dans votre dossier d'investisseur… ». */
  kept: string
  failed: string
  type: string
  size: string
}

export type PieceSend = {
  prepare: (file: {
    mimeType: string
    sizeBytes: number
  }) => Promise<{ ok: boolean; key?: string; url?: string; error?: string }>
  file: (piece: {
    key: string
    mimeType: string
    name: string
  }) => Promise<{ ok: boolean; id?: string; title?: string }>
  /**
   * MOB-06: « Photo avec mon téléphone » shows the QR code of a capture link for this piece,
   * under the zone, and each photo the phone sends is filed here. Without it, the journey's
   * handover as before.
   */
  capture?: PieceCapture
}

/**
 * Puts the bytes in the bucket at the URL `core` signed, with their progress; `signal` stops the
 * send (« Annuler l'envoi », D1 (suite) v29 point 1), which then resolves false.
 */
export function putBytes(
  url: string,
  file: File,
  progress: (pct: number) => void,
  signal?: AbortSignal,
) {
  return new Promise<boolean>((resolve) => {
    const xhr = new XMLHttpRequest()
    signal?.addEventListener('abort', () => xhr.abort())
    xhr.onabort = () => resolve(false)
    xhr.open('PUT', url)
    xhr.setRequestHeader('content-type', file.type)
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) progress((event.loaded / event.total) * 100)
    }
    xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300)
    xhr.onerror = () => resolve(false)
    xhr.send(file)
  })
}

/**
 * The piece a step of the file asks first (D1 v203 `BanqueArrivee`, `CoordonneesArrivee`,
 * `IdentiteArrivee`; v201 `…NonLue`): the drop zone until a piece is received, its sending with
 * its progress, a refusal on its row, then « Bien reçu » with « Retirer le document ». The piece
 * is filed in the holder's file by `core`; the step names it in its block.
 */
export function PieceDrop({
  piece,
  send,
  onFiled,
  onMore,
  onRemove,
  texts,
  locale,
  kept = true,
  handover = true,
  read,
  replace,
  cue,
}: {
  piece: Piece | null
  send: PieceSend
  onFiled: (piece: Piece) => void
  /**
   * The next photos of one sitting on the phone (« Photographier l'autre face »): the identity
   * step files the second as the back. Without it, the zone keeps the latest (capture links ADR).
   */
  onMore?: (piece: Piece) => void
  onRemove: () => void
  texts: PieceTexts
  locale: Locale
  /** « Ce document est conservé… » under the piece; a list of pieces says it once, below. */
  kept?: boolean
  /**
   * « Photo avec mon téléphone » at the desk, which opens the journey's handover: a page outside
   * the journey has none, and leaves it out (the phone's own camera stays).
   */
  handover?: boolean
  /**
   * The automatic reading of the piece (D1 `Identite`, `IdentiteChamps`): its row reads « Lecture
   * du document… » while it runs, then « 8 informations lues, à accepter une par une ».
   */
  read?: { running: boolean; message?: string | null; texts: { running: string } }
  /**
   * « Remplacer » and « Retirer » named by the file on the piece's row (D1 (suite) v29 point
   * 11 c): another file is chosen and filed, `onFiled` given it; the row before stays the
   * consumer's to take back.
   */
  replace?: { label: (name: string) => string; removeLabel: (name: string) => string }
  /** While « Continuer » waits for this piece (D0 v150 ActionCue): the name its cue points at. */
  cue?: string
}) {
  const openHandover = useContext(OpenHandover)
  const [sending, setSending] = useState<{ name: string; progress: number } | null>(null)
  const [refused, setRefused] = useState<{ name: string; message: string } | null>(null)
  const [capped, setCapped] = useState(false)
  const zone = useRef<HTMLDivElement>(null)
  const camera = useRef<HTMLInputElement>(null)
  const chooser = useRef<HTMLInputElement>(null)
  const removed = useRef(false)
  const app = useInShell()
  const [phone, setPhone] = useState(false)
  const capture = send.capture

  // The row's « Retirer le document » goes with the piece: the focus goes to the drop zone's
  // « Choisir un fichier », not to the page's start.
  useEffect(() => {
    if (piece || !removed.current) return
    removed.current = false
    zone.current?.querySelector<HTMLButtonElement>('.iv-drop button')?.focus()
  }, [piece])

  const upload = async (file: File, scanned = false) => {
    setRefused(null)
    setCapped(false)
    if (!ACCEPT.split(',').includes(file.type))
      return setRefused({ name: file.name, message: texts.type })
    if (file.size > MAX_BYTES) return setRefused({ name: file.name, message: texts.size })
    setSending({ name: file.name, progress: 0 })
    const fail = () => {
      setSending(null)
      setRefused({ name: file.name, message: texts.failed })
    }
    const ready = await send
      .prepare({ mimeType: file.type, sizeBytes: file.size })
      .catch(() => null)
    // The day's uploads are spent (429 `daily_cap`): the banner says it, not the file's row.
    if (ready && !ready.ok && ready.error === 'daily_cap') {
      setSending(null)
      return setCapped(true)
    }
    if (!ready?.ok || !ready.key || !ready.url) return fail()
    const put = await putBytes(ready.url, file, (pct) =>
      setSending({ name: file.name, progress: pct }),
    )
    if (!put) return fail()
    const filed = await send
      .file({ key: ready.key, mimeType: file.type, name: file.name })
      .catch(() => null)
    if (!filed?.ok || !filed.id) return fail()
    setSending(null)
    // A piece dropped from the computer ends the code: a later photo would replace it unseen.
    setPhone(false)
    onFiled({
      id: filed.id,
      name: filed.title ?? file.name,
      ...(scanned ? { scanned: true as const } : {}),
    })
  }

  return (
    <div className="inv-stack inv-gap12" ref={zone}>
      {sending ? (
        <FileRow name={sending.name} state="sending" progress={sending.progress} locale={locale} />
      ) : piece ? (
        <FileRow
          name={piece.name}
          state={read?.running ? 'reading' : 'ok'}
          message={read?.running ? read.texts.running : (read?.message ?? texts.received)}
          {...(replace
            ? {
                onReplace: () => chooser.current?.click(),
                replaceLabel: replace.label(piece.name),
                removeLabel: replace.removeLabel(piece.name),
              }
            : {})}
          onRemove={() => {
            removed.current = true
            // The link stops filing here: another code is shown if she asks again.
            setPhone(false)
            onRemove()
          }}
          locale={locale}
        />
      ) : (
        <>
          {capped && <UploadCap onDismiss={() => setCapped(false)} locale={locale} />}
          {refused && (
            <FileRow name={refused.name} state="error" message={refused.message} locale={locale} />
          )}
          <FileDrop
            title={texts.drop}
            overTitle={texts.over}
            hint={texts.hint}
            accept={ACCEPT}
            maxBytes={MAX_BYTES}
            cue={cue}
            phone={
              <>
                {(capture ? !phone : handover) && (
                  <Button
                    variant="tertiary"
                    size="sm"
                    icon="smartphone"
                    className="inv-piece-desk"
                    onClick={capture ? () => setPhone(true) : openHandover}
                  >
                    {texts.phone}
                  </Button>
                )}
                <Button
                  variant="tertiary"
                  size="sm"
                  icon="camera"
                  className="inv-piece-phone"
                  // In the app, the phone's scanner (MOB-03); in a browser, its camera.
                  onClick={() =>
                    app
                      ? void scanPiece(texts.camera).then((file) => file && upload(file, true))
                      : camera.current?.click()
                  }
                >
                  {texts.camera}
                </Button>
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
                    if (file) void upload(file)
                  }}
                />
              </>
            }
            onFiles={(files) => {
              const [file] = files
              if (file) void upload(file)
            }}
            locale={locale}
          />
        </>
      )}
      {/* The piece read, beside the values to accept (owner's test of 16/12/2026). */}
      {piece && !sending && read && !read.running && (
        <PiecePeek key={piece.id} id={piece.id} name={piece.name} locale={locale} />
      )}
      {capture && phone && (
        <div className="inv-piece-desk">
          <PhoneCode
            capture={capture}
            onPhoto={(id, index) => {
              setRefused(null)
              const filed = index > 0 && onMore ? onMore : onFiled
              filed({ id, name: capture.texts.photo })
            }}
          />
        </div>
      )}
      {replace && (
        <input
          ref={chooser}
          type="file"
          className="iv-sr"
          tabIndex={-1}
          aria-hidden="true"
          accept={ACCEPT}
          onChange={(event) => {
            const [file] = Array.from(event.currentTarget.files ?? [])
            event.currentTarget.value = ''
            if (file) void jpegOf(file).then(upload)
          }}
        />
      )}
      {kept && <p className="iv-t-caption iv-muted inv-flat">{texts.kept}</p>}
    </div>
  )
}

/**
 * The fields' column before the piece (D1 v203 `BanqueArrivee`): no field, « Déposez d'abord
 * votre RIB » / « Les champs s'ouvrent dès qu'il est reçu. ».
 */
export function PieceWait({ title, body }: { title: string; body: string }) {
  return (
    <div className="inv-piece-wait">
      <EmptyState icon="upload" title={title} headingLevel="h3" box>
        {body}
      </EmptyState>
    </div>
  )
}
