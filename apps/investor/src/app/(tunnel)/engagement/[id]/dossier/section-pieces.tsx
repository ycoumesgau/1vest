'use client'

import type { Locale } from '@1vest/i18n'
import { scanPiece, useInShell } from '@1vest/portal/native'
import { Button, FileDrop, FileRow, RequirementItem, Requirements } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { useEffect, useId, useRef, useState, useTransition } from 'react'
import { PhoneCode, type PieceCapture } from '@/components/file/phone-code'
import { putBytes } from '@/components/file/piece'
import type { ItemView } from '@/lib/entity-file'
import {
  fileItemPiece,
  prepareItemPiece,
  type Refusal,
  readItemAccounts,
  readItemOwnership,
} from './piece-actions'

/** What `core` takes for a piece (frames.md 6.99: « PDF, JPEG, PNG ou HEIC, 20 Mo au plus »). */
const ACCEPT = 'application/pdf,image/jpeg,image/png'
const MAX_BYTES = 20 * 1024 * 1024

/** One line of a section's pieces, with the gesture its reader may make on it. */
export type SectionPiece = ItemView & {
  /** « Fournir » (to provide), « Remplacer » (refused, received, or in review until accepted), or none. */
  gesture: 'provide' | 'replace' | null
  /** « Glissez ici les statuts à jour ». */
  drop: string
  /** « Signés et datés. PDF, JPEG, PNG ou HEIC, 20 Mo au plus ». */
  hint: string
  /** « Prendre la photo avec mon téléphone »: a piece of a page or two, of the file (MOB-06). */
  capture?: PieceCapture
  /** The annual accounts: read once filed, « Lecture du document… » on the line (frame 1f). */
  reads?: boolean
  /** The ownership chart, the capitalisation table: read once filed, links proposed (v30 2). */
  readsOwnership?: boolean
  /** Its drop zone drawn open while the piece is owed, with no « Fournir » (v30 1). */
  openZone?: boolean
}

export type SectionPiecesTexts = {
  provide: string
  replace: string
  over: string
  phone: string
  camera: string
  /** « {{n}} Mo »: a size in megabytes, in the refusal. */
  mb: string
  chooseAnother: string
  /** « {{name}} n'a pas été accepté : … », with the file's name. */
  refused: Record<Refusal, string>
}

type Sending = {
  item: string
  name: string
  progress: number
  stop: AbortController
  /** The bytes are sent and `core` files the piece: too late to cancel. */
  filing?: boolean
  /** Filed, the accounts are read (frame 1f). */
  reading?: boolean
}

/**
 * A section's pieces (D1 (suite) v29 `SectionEntiteEtats`, point 1): each line its badge, who
 * provides it, its reason when refused, and « Fournir » or « Remplacer », which opens the kit's
 * drop zone under the line (a second click closes it). The file goes with its progress and
 * « Annuler l'envoi »; the badge changes only once `core` received it. A file refused (type, size,
 * a send cut short) keeps the zone open in error, « Choisir un autre fichier », never « Réessayer ».
 * A link to `#piece-{id}` opens its zone and puts the focus on « Choisir un fichier ».
 */
export function SectionPieces({
  id,
  pieces,
  texts,
  locale,
  bare,
  openFor,
  reading,
  onReading,
  onClose,
}: {
  /** The order (subscription) the file serves. */
  id: string
  pieces: SectionPiece[]
  texts: SectionPiecesTexts
  locale: Locale
  /**
   * The drop zone alone, with no line: opened by its caller (`openFor`), as « Fournir » in a
   * link's box after 1vest asks a piece (D1 (suite) v62 21 d). `onClose` once filed.
   */
  bare?: boolean
  openFor?: string | null
  /** A piece the page reads (v30 2 a): « Lecture du document… » under its line. */
  reading?: { item: string; name: string } | null
  /** A piece read once filed, or done: the page says « Lecture des documents » meanwhile. */
  onReading?: (item: string | null) => void
  onClose?: () => void
}) {
  const router = useRouter()
  const base = useId()
  const [open, setOpen] = useState<string | null>(null)
  const [sending, setSending] = useState<Sending | null>(null)
  const [refused, setRefused] = useState<{ item: string; message: string } | null>(null)
  const [phone, setPhone] = useState<string | null>(null)
  const [refreshing, refresh] = useTransition()
  const app = useInShell()
  const camera = useRef<HTMLInputElement>(null)
  /** The zone to focus once open: a link's piece, or the zone a refusal kept open. */
  const focus = useRef<string | null>(null)
  const [, setTick] = useState(0)

  // `#piece-{id}` (from INV-61, or « Voir la première » here): the line scrolled into view, its
  // zone open, the focus on its « Choisir un fichier ».
  useEffect(() => {
    if (!bare) return
    setRefused(null)
    focus.current = openFor ?? null
    setOpen(openFor ?? null)
  }, [bare, openFor])
  // biome-ignore lint/correctness/useExhaustiveDependencies: as the page opens, then on each link
  useEffect(() => {
    if (bare) return
    const fromHash = () => {
      const hash = decodeURIComponent(window.location.hash.slice(1))
      const piece = pieces.find((p) => `piece-${p.id}` === hash)
      if (!piece?.gesture) return
      focus.current = piece.id
      setRefused(null)
      setOpen(piece.id)
      // Already open: the focus goes back to it all the same.
      setTick((n) => n + 1)
    }
    fromHash()
    window.addEventListener('hashchange', fromHash)
    return () => window.removeEventListener('hashchange', fromHash)
  }, [])
  useEffect(() => {
    if (!open || focus.current !== open) return
    focus.current = null
    const zone = document.getElementById(zoneId(open))
    ;(bare ? zone : zone?.closest('li'))?.scrollIntoView({ block: 'start' })
    zone?.querySelector<HTMLButtonElement>('.iv-drop__actions button')?.focus()
  })

  const zoneId = (item: string) => `${base}-dz-${item}`
  const errorId = (item: string) => `${base}-err-${item}`
  const name = (file: File) => file.name || ''
  const size = (bytes: number) =>
    texts.mb.replace(
      '{{n}}',
      new Intl.NumberFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
        maximumFractionDigits: 1,
      }).format(bytes / 1024 / 1024),
    )
  const refuse = (item: string, file: File, why: Refusal) => {
    setSending(null)
    setRefused({
      item,
      message: texts.refused[why]
        .replace('{{name}}', name(file))
        .replace('{{size}}', size(file.size)),
    })
  }
  const toggle = (item: string) => {
    setRefused(null)
    setPhone(null)
    setOpen(open === item ? null : item)
  }
  const done = () => {
    setPhone(null)
    // The badge changes once `core` holds the piece: the line is read again.
    refresh(() => {
      router.refresh()
      setSending(null)
      setOpen(null)
      onClose?.()
    })
  }

  const upload = async (item: string, file: File) => {
    setRefused(null)
    if (file.size > MAX_BYTES) return refuse(item, file, 'size')
    const stop = new AbortController()
    setSending({ item, name: name(file), progress: 0, stop })
    const ready = await prepareItemPiece(id, item, {
      mimeType: file.type,
      sizeBytes: file.size,
    }).catch(() => ({ ok: false as const, refused: 'cut' as const }))
    if (stop.signal.aborted) return
    if (!ready.ok) return refuse(item, file, ready.refused)
    const put = await putBytes(
      ready.url,
      file,
      (pct) => setSending({ item, name: name(file), progress: pct, stop }),
      stop.signal,
    )
    // « Annuler l'envoi »: back to the open zone, nothing said.
    if (stop.signal.aborted) return
    if (!put) return refuse(item, file, 'cut')
    setSending({ item, name: name(file), progress: 100, stop, filing: true })
    const filed = await fileItemPiece(id, item, {
      key: ready.key,
      mimeType: file.type,
      name: name(file),
    }).catch(() => ({ ok: false as const, refused: 'cut' as const }))
    if (!filed.ok) return refuse(item, file, filed.refused)
    if (pieces.find((p) => p.id === item)?.readsOwnership) {
      setSending({ item, name: name(file), progress: 100, stop, filing: true, reading: true })
      onReading?.(item)
      await readItemOwnership(id, item).catch(() => ({ ok: false }))
      onReading?.(null)
    } else if (pieces.find((p) => p.id === item)?.reads) {
      setSending({ item, name: name(file), progress: 100, stop, filing: true, reading: true })
      // « Reçu » on the line while it reads (frame 1f): the page is read once the piece is filed,
      // this line's state kept; whatever it reads, it is read again after, the thresholds
      // proposed or left to answer.
      router.refresh()
      await readItemAccounts(id, item).catch(() => ({ ok: false }))
    }
    done()
  }

  const lines = pieces.map((p) => {
    // One piece at a time: while one goes, no other zone opens (a link's included).
    // An owed chart or table shows its zone open, with no « Fournir » (v30 1).
    const zoneOpen = Boolean(p.openZone) && p.gesture === 'provide'
    const isOpen =
      (open === p.id || zoneOpen) && p.gesture !== null && (!sending || sending.item === p.id)
    const isSending = sending?.item === p.id
    const error = refused?.item === p.id ? refused.message : null
    const zone = (
      <FileDrop
        title={p.drop}
        overTitle={texts.over}
        hint={p.hint}
        accept={ACCEPT}
        plain
        {...(error ? { chooseLabel: texts.chooseAnother, describedBy: errorId(p.id) } : {})}
        phone={
          p.capture ? (
            <>
              {phone !== p.id && (
                <Button
                  variant="tertiary"
                  size="sm"
                  icon="smartphone"
                  className="inv-piece-desk"
                  onClick={() => setPhone(p.id)}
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
                    ? void scanPiece(texts.camera).then((file) => file && upload(p.id, file))
                    : camera.current?.click()
                }
              >
                {texts.camera}
              </Button>
            </>
          ) : undefined
        }
        onFiles={(files) => {
          const [file] = files
          if (file) void upload(p.id, file)
        }}
        locale={locale}
      />
    )
    const below = isSending ? (
      <FileRow
        name={sending.name}
        state={sending.reading ? 'reading' : 'sending'}
        progress={refreshing ? 100 : sending.progress}
        onCancel={
          refreshing || sending.filing
            ? undefined
            : () => {
                sending.stop.abort()
                setSending(null)
              }
        }
        locale={locale}
      />
    ) : reading?.item === p.id ? (
      <FileRow name={reading.name} state="reading" locale={locale} />
    ) : isOpen ? (
      <>
        {error ? (
          <div className="iv-field iv-field--error" id={zoneId(p.id)}>
            {zone}
            <p className="iv-field__error" id={errorId(p.id)} role="alert">
              {error}
            </p>
          </div>
        ) : (
          <div id={zoneId(p.id)}>{zone}</div>
        )}
        {p.capture && phone === p.id && (
          <div className="inv-piece-desk">
            <PhoneCode capture={p.capture} onPhoto={() => done()} />
          </div>
        )}
      </>
    ) : undefined
    if (bare) return below ? <div key={p.id}>{below}</div> : null
    return (
      <RequirementItem
        key={p.id}
        id={`piece-${p.id}`}
        icon={p.icon}
        title={p.title}
        state={p.state}
        stateLabel={p.stateLabel}
        assignee={p.assignee ?? undefined}
        // « · 1 message », as INV-61 counts it ((suite) v29 point 1); read on INV-61.
        meta={p.messages ? `${p.meta}${p.meta ? ' · ' : ''}${p.messages}` : p.meta}
        detail={p.detail}
        reason={p.reason ? { title: p.reason.title, text: p.reason.text } : undefined}
        action={
          p.gesture && !isSending && !zoneOpen ? (
            <Button
              variant={p.gesture === 'provide' ? 'primary' : 'secondary'}
              size="sm"
              aria-expanded={isOpen}
              // Only to a zone that is drawn (frame 1a: a closed line names none).
              aria-controls={isOpen ? zoneId(p.id) : undefined}
              disabled={sending !== null}
              onClick={() => toggle(p.id)}
            >
              {p.gesture === 'provide' ? texts.provide : texts.replace}
            </Button>
          ) : undefined
        }
        below={below}
        locale={locale}
      />
    )
  })
  return (
    <>
      {bare ? lines : <Requirements>{lines}</Requirements>}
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
          if (file && open) void upload(open, file)
        }}
      />
    </>
  )
}
