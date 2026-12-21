'use client'

import { type Locale, t } from '@1vest/i18n'
import { useStoredFile } from '@1vest/portal/documents'
import { PdfPage, usePdf } from '@1vest/portal/pdf'
import { EmptyState, IconButton } from '@1vest/ui'
import { type CSSProperties, type ReactNode, useCallback, useState } from 'react'

/**
 * A piece drawn in the page (D3 `BO-41-piece`: the piece in `.iv-review__page`, with « Réduire »,
 * « Agrandir », « Pivoter » for an image, and the full-screen button; BO-21's « Regarder » panel:
 * the piece under its head). It is read as the viewer reads it (#1259): the back office's own
 * `/piece/{id}?voir`, a PDF drawn page by page by pdf.js, an image as it is. A file it cannot draw
 * keeps the sentence that sends to the full-screen button. Each piece is read by its own reader
 * (`key`): leaving it destroys its pdf.js document and frees its file, and the next opens at
 * 100 %, unturned.
 */

/** The address of a piece's file, from the back office's origin, as its button gives it. */
export const pieceHref = (documentId: string) => `/piece/${encodeURIComponent(documentId)}`

/** The zoom's steps, as the viewer's (D0 `DocumentPanel`). */
export const ZOOMS = [50, 75, 100, 125, 150, 200] as const

export type PieceTexts = {
  /** « Aperçu de la pièce », over the sentence that sends to the button. */
  preview: string
  /** « La pièce s'ouvre avec le bouton en haut à droite. » */
  previewText: string
}

type Drawn =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'pages'; node: ReactNode }
  | { kind: 'image'; url: string }

/** The piece's file, read once, and what can be drawn of it; an image the browser refused fails. */
function usePiece(documentId: string, locale: Locale): [Drawn, () => void] {
  const read = useStoredFile(pieceHref(documentId), documentId)
  const ready = read.state === 'ready' ? read : null
  const pdf = usePdf(ready?.kind === 'pages' ? ready.url : null)
  const onFail = useCallback(() => pdf.fail(), [pdf.fail])
  const [broken, setBroken] = useState(false)
  const failImage = useCallback(() => setBroken(true), [])
  const drawn: Drawn = (() => {
    if (read.state === 'failed' || broken) return { kind: 'failed' }
    if (!ready) return { kind: 'loading' }
    if (ready.kind === 'image' && ready.url) return { kind: 'image', url: ready.url }
    if (ready.kind !== 'pages') return { kind: 'failed' }
    if (pdf.state === 'loading') return { kind: 'loading' }
    if (pdf.state === 'failed') return { kind: 'failed' }
    const pages = ready.pages ?? pdf.pdf?.numPages ?? 0
    if (pages < 1) return { kind: 'failed' }
    return {
      kind: 'pages',
      node: Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
        <PdfPage key={n} pdf={pdf.pdf} n={n} locale={locale} onFail={onFail} />
      )),
    }
  })()
  return [drawn, failImage]
}

/** The sheets at a zoom (100 by default) and a turn (an image only); the empty state on failure. */
function Sheets({
  drawn,
  zoom = 100,
  turn = 0,
  title,
  texts,
  locale,
  onImageFailed,
}: {
  drawn: Drawn
  zoom?: number
  turn?: number
  title: string
  texts: PieceTexts
  locale: Locale
  onImageFailed: () => void
}) {
  // An image's height for its width, read once loaded: a quarter turn keeps it in the column.
  const [ratio, setRatio] = useState<number | null>(null)
  if (drawn.kind === 'loading')
    // The viewer's loading state (D0 `DocumentPanel`).
    return (
      <div className="iv-docviewer__state" role="status">
        <span className="iv-spinner" aria-hidden="true" />
        <span>{t('ui.viewer.loading', locale)}</span>
      </div>
    )
  if (drawn.kind === 'failed')
    return (
      <EmptyState icon="document" title={texts.preview}>
        {texts.previewText}
      </EmptyState>
    )
  const scale = { '--bo-piece-zoom': String(zoom / 100) } as CSSProperties
  if (drawn.kind === 'pages')
    return (
      <div className="bo-piece" style={scale}>
        {drawn.node}
      </div>
    )
  const quarter = turn % 180 !== 0 && ratio
  // Turned a quarter, the image's width is its height on screen: it takes the column's width at
  // most, and the block's margins give back the difference.
  const turned: CSSProperties | undefined = turn
    ? quarter
      ? {
          rotate: `${turn}deg`,
          width: `min(100%, ${100 / ratio}%)`,
          marginBlock: `calc(min(100%, ${100 / ratio}%) * ${(1 - ratio) / 2})`,
        }
      : { rotate: `${turn}deg` }
    : undefined
  return (
    <div className="bo-piece" style={scale}>
      {/* biome-ignore lint/performance/noImgElement: a stored image read in the browser, a blob address */}
      <img
        className="bo-piece__image"
        src={drawn.url}
        alt={title}
        style={turned}
        onLoad={(event) => {
          const { naturalWidth: w, naturalHeight: h } = event.currentTarget
          if (w > 0 && h > 0) setRatio(h / w)
        }}
        onError={onImageFailed}
      />
    </div>
  )
}

type DocProps = {
  /** The name over the piece, in the tools' row. */
  name: ReactNode
  /** The piece's kind, its image's text alternative. */
  title: string
  documentId?: string
  /** The full-screen button, drawn by the page. */
  open?: ReactNode
  /** « Pièce affichée ». */
  region: string
  /** « Pièce pas encore déposée », when the requirement has none. */
  none: string
  texts: PieceTexts
  locale: Locale
  /** What takes the region's place, a piece being not read then (a waiver asked). */
  children?: ReactNode
}

/** A tool's row and region, the piece read in them. */
function ReadDoc({
  name,
  title,
  documentId,
  open,
  region,
  texts,
  locale,
}: DocProps & { documentId: string }) {
  const [drawn, onImageFailed] = usePiece(documentId, locale)
  const [zoom, setZoom] = useState<number>(100)
  const [turn, setTurn] = useState(0)
  const at = ZOOMS.indexOf(zoom as (typeof ZOOMS)[number])
  const ready = drawn.kind === 'pages' || drawn.kind === 'image'
  const least = at <= 0
  const most = at >= ZOOMS.length - 1
  return (
    <>
      <div className="iv-review__tools">
        <b>{name}</b>
        {ready && (
          <>
            {/* A limit keeps the button and its focus (`aria-disabled`), as the viewer's. */}
            <IconButton
              icon="zoom-out"
              label={t('ui.viewer.zoomout', locale)}
              aria-disabled={least || undefined}
              onClick={least ? undefined : () => setZoom(ZOOMS[at - 1] ?? 100)}
            />
            <IconButton
              icon="zoom-in"
              label={t('ui.viewer.zoomin', locale)}
              aria-disabled={most || undefined}
              onClick={most ? undefined : () => setZoom(ZOOMS[at + 1] ?? 100)}
            />
            <span className="iv-sr" aria-live="polite">{`${zoom} %`}</span>
            {drawn.kind === 'image' && (
              <IconButton
                icon="rotate"
                label={t('ui.piece.rotate', locale)}
                onClick={() => setTurn((was) => (was + 90) % 360)}
              />
            )}
          </>
        )}
        {open}
      </div>
      {/* biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div */}
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a region that scrolls takes the focus */}
      <div className="iv-review__page" tabIndex={0} role="region" aria-label={region}>
        <Sheets
          drawn={drawn}
          zoom={zoom}
          turn={turn}
          title={title}
          texts={texts}
          locale={locale}
          onImageFailed={onImageFailed}
        />
      </div>
    </>
  )
}

/**
 * BO-41's document column (D3 `BO-41-piece`): the piece's name, « Réduire », « Agrandir »,
 * « Pivoter » (an image only) and the full-screen button, over the piece in the region the
 * keyboard scrolls. `children`, when given, take the region's place (a waiver asked).
 */
export function PieceDoc(props: DocProps) {
  const { name, documentId, open, region, none, children } = props
  return (
    <div className="iv-review__doc">
      {documentId && !children ? (
        <ReadDoc key={documentId} {...props} documentId={documentId} />
      ) : (
        <>
          <div className="iv-review__tools">
            <b>{name}</b>
            {open}
          </div>
          {/* biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div */}
          {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a region that scrolls takes the focus */}
          <div className="iv-review__page" tabIndex={0} role="region" aria-label={region}>
            {children ?? <EmptyState icon="document" title={none} />}
          </div>
        </>
      )}
    </div>
  )
}

/** The glance's reader, one per piece. */
function Glance({
  documentId,
  title,
  texts,
  locale,
}: {
  documentId: string
  title: string
  texts: PieceTexts
  locale: Locale
}) {
  const [drawn, onImageFailed] = usePiece(documentId, locale)
  return (
    <Sheets
      drawn={drawn}
      title={title}
      texts={texts}
      locale={locale}
      onImageFailed={onImageFailed}
    />
  )
}

/** BO-21's « Regarder » panel: the piece small under its head (no tools: « Plein écran »). */
export function PieceGlance({
  documentId,
  title,
  region,
  texts,
  locale,
}: {
  documentId: string
  title: string
  region: string
  texts: PieceTexts
  locale: Locale
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a scrolling region is a div, as the review's
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a region that scrolls takes the focus
    <div className="bo-piece-glance" tabIndex={0} role="region" aria-label={region}>
      <Glance
        key={documentId}
        documentId={documentId}
        title={title}
        texts={texts}
        locale={locale}
      />
    </div>
  )
}
