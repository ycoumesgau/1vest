'use client'

import {
  createContext,
  type KeyboardEvent,
  type ReactNode,
  type TouchEvent,
  type UIEvent,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { cx, fill, formatPercent, Icon, tx, vars, type WithLocale } from '../core'
import { onTop, useBackCloses, useLeaving, useModal, useModalLayer } from '../layer'
import { Button, IconButton } from './actions'
import { Keys } from './detail'

const zooms = [50, 75, 100, 125, 150, 200] as const
type Zoom = (typeof zooms)[number]
/** The nearest zoom step to a free zoom (a pinch). */
const nearest = (to: number): Zoom =>
  zooms.reduce<Zoom>((best, z) => (Math.abs(z - to) < Math.abs(best - to) ? z : best), 100)

/**
 * The documents a list around this place opens in the viewer (D2 v213: « Tout passera par la
 * visionneuse »): a link of the kit to one of them (a message's piece) opens it there rather than
 * following its address, which stays the way to save the file.
 */
export const DocumentOpener = createContext<{
  has: (href: string) => boolean
  open: (href: string) => void
} | null>(null)

/** What the panel shows: pages that scroll (a PDF), one image, or a file it cannot draw. */
export type DocumentPanelKind = 'pages' | 'image' | 'other'

/**
 * DocumentPanel (D2 v213 PAR-visionneuse, D3 BO-41-visionneuse): a stored document read over the
 * page it was opened from, never in a browser tab. D0's full viewer (`.iv-docviewer--full`) in
 * the wide panel of PAR-volets: the window less 240 px, from 720 to 960 px, the whole screen under
 * 768 px; « Plein écran » fills the window. The bar: the name and, under it, what it belongs to
 * and who made it; « 2 sur 3 » and its arrows through the list it was opened from (none for a
 * list of one); the pages (« 1 / 4 »); the zoom; « Télécharger » (an icon under a 720 px panel);
 * « Plein écran »; « Fermer ». The foot: the format, pages and weight, and the sentence that says
 * the document stays in the space. An image is shown in the piece stage with « Pivoter » (none
 * on a phone); a file it cannot draw says so, with « Télécharger le fichier », its arrows kept.
 * Escape, the scrim, « Fermer » and the browser's « Retour » close it, and the focus goes back to
 * the control that opened it. On a phone: a compact bar, a swipe to the next document (announced
 * « Document 2 sur 3 »), a pinch to zoom and a double tap back to 100 %.
 */
export function DocumentPanel({
  open,
  onClose,
  docKey,
  title,
  meta,
  position,
  kind,
  state,
  pages = 1,
  onDownload,
  onRetry,
  where,
  other,
  children,
  locale,
}: {
  open: boolean
  onClose: () => void
  /** The document shown: another one starts at its first page, at 100 %, upright. */
  docKey: string
  title: ReactNode
  /** « Souscription de Camille Vasseur, VCE 3 part A · Julien Abadie, 23/11/2026 ». */
  meta?: ReactNode
  /** Its place in the list it was opened from; left out (or a list of one), no arrows. */
  position?: { n: number; total: number; onPrevious?: () => void; onNext?: () => void }
  kind: DocumentPanelKind
  /** `preparing`: a document made on demand (a statement), « Préparation du document… ». */
  state: 'loading' | 'preparing' | 'ready' | 'failed'
  /** A PDF's page count, once read. */
  pages?: number
  /** Left out, no « Télécharger » (a file that could not be read is not offered to save). */
  onDownload?: () => void
  onRetry?: () => void
  /** « PDF · 4 pages · 212 Ko », the foot's first line. */
  where?: ReactNode
  /** For a file it cannot draw: « Un document Word se lit avec le logiciel de votre appareil… ». */
  other?: ReactNode
  /** The pages (ViewerPage), or the image. */
  children?: ReactNode
} & WithLocale) {
  const id = useId()
  const layer = useModalLayer(open)
  const modal = useModal(layer.ready, onClose, layer.scrim, '.iv-docviewer__stage')
  useBackCloses(layer.ready, onClose)
  const leave = useLeaving(open, modal as unknown as { current: HTMLElement | null })
  const stage = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState<Zoom>(100)
  const [turn, setTurn] = useState(0)
  const [page, setPage] = useState(1)
  const [full, setFull] = useState(false)
  // Another document starts at its top, at 100 %, upright; the move is said aloud.
  const [shown, setShown] = useState(docKey)
  const [moved, setMoved] = useState(false)
  if (shown !== docKey) {
    setShown(docKey)
    setMoved(open)
    setZoom(100)
    setTurn(0)
    setPage(1)
  }
  useLayoutEffect(() => {
    if (shown) stage.current?.scrollTo?.({ top: 0, left: 0 })
  }, [shown])
  // Closed, the panel opens again at its size, not full screen.
  useEffect(() => {
    if (!open) {
      setFull(false)
      setMoved(false)
    }
  }, [open])
  const ready = state === 'ready'
  const shows = ready && kind !== 'other'
  const total = Math.max(1, pages)
  const zoomBy = (step: 1 | -1 | 0) => {
    if (step === 0) return setZoom(100)
    const next = zooms[Math.min(zooms.length - 1, Math.max(0, zooms.indexOf(zoom) + step))]
    if (next) setZoom(next)
  }
  const sheets = () =>
    Array.from(stage.current?.querySelectorAll<HTMLElement>('.iv-docviewer__sheet') ?? [])
  const go = (to: number) => {
    const target = Math.max(1, Math.min(total, to))
    const node = stage.current
    const sheet = sheets()[target - 1]
    setPage(target)
    if (!node || !sheet) return
    const pad = Number.parseFloat(getComputedStyle(node).paddingTop) || 0
    node.scrollTo({
      top:
        node.scrollTop + sheet.getBoundingClientRect().top - node.getBoundingClientRect().top - pad,
    })
  }
  const onScroll = (event: UIEvent<HTMLElement>) => {
    if (kind !== 'pages') return
    const node = event.currentTarget
    const line = node.getBoundingClientRect().top + node.clientHeight / 3
    let current = 1
    sheets().forEach((sheet, i) => {
      if (sheet.getBoundingClientRect().top <= line) current = i + 1
    })
    setPage(current)
  }
  // A quarter turn does not change the image's box: the box takes the turned image's size, so
  // that nothing of it lies out of the stage's reach (PieceViewer's rule).
  const turned = useRef<HTMLDivElement>(null)
  const [edge, setEdge] = useState(0)
  useLayoutEffect(() => {
    const node = turned.current
    if (!node || turn % 180 === 0) return setEdge(0)
    const fit = () => {
      const box = node.getBoundingClientRect()
      setEdge((box.height - box.width) / 2 / (zoom / 100))
    }
    fit()
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(fit)
    watch.observe(node)
    return () => watch.disconnect()
  }, [turn, zoom])
  // The keys: + and − zoom, 0 back to 100 %, Page up and Page down through the pages; a key
  // with a modifier is the browser's, a key typed in a field is the field's.
  const onKeys = (event: KeyboardEvent<HTMLElement>) => {
    if (!onTop(layer.scrim.current) || !shows) return
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const target = event.target as HTMLElement
    if (target.isContentEditable || target.closest('input, textarea, select')) return
    const action =
      event.key === '+' || event.key === '='
        ? () => zoomBy(1)
        : event.key === '-' || event.key === '−'
          ? () => zoomBy(-1)
          : event.key === '0'
            ? () => zoomBy(0)
            : event.key === 'PageDown' && kind === 'pages'
              ? () => go(page + 1)
              : event.key === 'PageUp' && kind === 'pages'
                ? () => go(page - 1)
                : undefined
    if (!action) return
    event.preventDefault()
    action()
  }
  // On a phone (D2 v213, 3 and 4 b): a side swipe at 100 % goes to the next or the previous
  // document, two fingers zoom, a double tap comes back to 100 %.
  const touch = useRef<{
    x: number
    y: number
    at: number
    pinch?: { d: number; zoom: Zoom; to: number }
  } | null>(null)
  const lastTap = useRef(0)
  const gap = (event: TouchEvent) => {
    const [a, b] = [event.touches[0], event.touches[1]]
    return a && b ? Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) : 0
  }
  const onTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    const one = event.touches[0]
    if (!one) return
    if (event.touches.length === 2 && shows) {
      touch.current = {
        x: one.clientX,
        y: one.clientY,
        at: Date.now(),
        pinch: { d: gap(event), zoom, to: zoom },
      }
      return
    }
    touch.current = { x: one.clientX, y: one.clientY, at: Date.now() }
  }
  const onTouchMove = (event: TouchEvent<HTMLDivElement>) => {
    const pinch = touch.current?.pinch
    if (!pinch || event.touches.length !== 2 || pinch.d <= 0) return
    pinch.to = (pinch.zoom * gap(event)) / pinch.d
  }
  const onTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    const start = touch.current
    const end = event.changedTouches[0]
    if (!start || !end || event.touches.length > 0) return
    touch.current = null
    if (start.pinch) {
      setZoom(nearest(start.pinch.to))
      return
    }
    const dx = end.clientX - start.x
    const dy = end.clientY - start.y
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10 && Date.now() - start.at < 300) {
      const now = Date.now()
      if (now - lastTap.current < 320 && shows) {
        lastTap.current = 0
        setZoom(100)
        return
      }
      lastTap.current = now
      return
    }
    if (zoom !== 100 || Math.abs(dx) < 64 || Math.abs(dy) > Math.abs(dx) / 2) return
    if (dx < 0) position?.onNext?.()
    else position?.onPrevious?.()
  }
  if (!leave.shown) return layer.place(null)
  const percent = formatPercent(zoom, { locale, decimals: 0 })
  const many = position !== undefined && position.total > 1
  const download = tx('ui.viewer.download.short', locale)
  return layer.place(
    // biome-ignore lint/a11y/noStaticElementInteractions: a click on the scrim closes, beside Escape and the close button
    <div
      ref={layer.scrim}
      className={cx(
        'iv-scrim iv-scrim--modal iv-scrim--side iv-docpanel-scrim',
        leave.leaving ? 'is-leaving' : 'is-entering',
      )}
      inert={leave.leaving || undefined}
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <section
        ref={modal as unknown as { current: HTMLElement | null }}
        className={cx(
          'iv-docviewer iv-docviewer--full iv-docpanel',
          full && 'is-full',
          leave.leaving ? 'is-leaving' : 'is-entering',
        )}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-t`}
        onKeyDown={onKeys}
      >
        <div className="iv-docviewer__bar">
          <div className="iv-docviewer__title">
            <b id={`${id}-t`}>{title}</b>
            {meta && <small>{meta}</small>}
            <span className="iv-sr" aria-live="polite">
              {moved && many
                ? fill(tx('ui.docpanel.position.say', locale), {
                    n: position.n,
                    total: position.total,
                  })
                : ''}
            </span>
          </div>
          <div
            className="iv-docviewer__tools"
            role="toolbar"
            aria-label={tx('ui.viewer.tools', locale)}
          >
            {many && (
              <div className="iv-docviewer__group iv-docpanel__wide">
                <IconButton
                  icon="chevron-left"
                  label={tx('ui.docpanel.previous', locale)}
                  aria-disabled={position.onPrevious ? undefined : true}
                  onClick={position.onPrevious}
                />
                <span className="iv-docviewer__page">
                  {fill(tx('ui.docpanel.position', locale), {
                    n: position.n,
                    total: position.total,
                  })}
                </span>
                <IconButton
                  icon="chevron-right"
                  label={tx('ui.docpanel.next', locale)}
                  aria-disabled={position.onNext ? undefined : true}
                  onClick={position.onNext}
                />
              </div>
            )}
            {kind === 'pages' && shows && (
              <div className="iv-docviewer__group">
                <span className="iv-docviewer__page" aria-live="polite">
                  {fill(tx('ui.viewer.page.short', locale), { n: page, total })}
                </span>
              </div>
            )}
            {kind !== 'other' && (
              <div className="iv-docviewer__group iv-docpanel__wide">
                {kind === 'image' && (
                  <IconButton
                    icon="rotate"
                    label={tx('ui.piece.rotate', locale)}
                    aria-disabled={!shows || undefined}
                    onClick={shows ? () => setTurn((was) => (was + 90) % 360) : undefined}
                  />
                )}
                <IconButton
                  icon="zoom-out"
                  label={tx('ui.viewer.zoomout', locale)}
                  aria-disabled={!shows || zoom === zooms[0] || undefined}
                  onClick={shows ? () => zoomBy(-1) : undefined}
                />
                <span className="iv-docviewer__zoom" aria-live="polite">
                  {percent}
                </span>
                <IconButton
                  icon="zoom-in"
                  label={tx('ui.viewer.zoomin', locale)}
                  aria-disabled={!shows || zoom === zooms[zooms.length - 1] || undefined}
                  onClick={shows ? () => zoomBy(1) : undefined}
                />
              </div>
            )}
            <div className="iv-docviewer__group">
              {onDownload && (
                <Button
                  variant="secondary"
                  size="sm"
                  icon="download"
                  className="iv-docpanel__download"
                  onClick={onDownload}
                >
                  <span className="iv-docpanel__label">{download}</span>
                </Button>
              )}
              {onDownload && (
                // On a phone (D2 v213, 3): the plain icon of the compact bar.
                <IconButton
                  icon="download"
                  className="iv-docpanel__narrow"
                  label={download}
                  onClick={onDownload}
                />
              )}
              <IconButton
                icon={full ? 'fullscreen-exit' : 'fullscreen'}
                className="iv-docpanel__wide"
                label={tx(full ? 'ui.viewer.fullscreen.exit' : 'ui.viewer.fullscreen', locale)}
                onClick={() => setFull((was) => !was)}
              />
              <IconButton
                icon="close"
                label={tx('ui.close', locale)}
                aria-keyshortcuts="Escape"
                onClick={onClose}
              />
            </div>
          </div>
        </div>
        {/* biome-ignore lint/a11y/useSemanticElements: the design system's stage is a named div */}
        <div
          ref={stage}
          className={cx(
            'iv-docviewer__stage',
            kind === 'image' && shows && 'iv-docviewer__stage--piece',
          )}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: D0 makes the pages a focusable region, scrolled by the keyboard
          tabIndex={0}
          role="region"
          aria-label={tx(kind === 'image' ? 'ui.docpanel.image' : 'ui.viewer.pages', locale)}
          style={vars({ '--zoom': zoom / 100 })}
          onScroll={shows ? onScroll : undefined}
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
        >
          {(state === 'loading' || state === 'preparing') && (
            <div className="iv-docviewer__state" role="status">
              <span className="iv-spinner" aria-hidden="true" />
              <span>
                {tx(state === 'preparing' ? 'ui.docpanel.preparing' : 'ui.viewer.loading', locale)}
              </span>
            </div>
          )}
          {state === 'failed' && (
            <div className="iv-docviewer__state" role="alert">
              <Icon name="error" />
              <b>{tx('ui.viewer.failed', locale)}</b>
              <span>{tx('ui.viewer.failed.text', locale)}</span>
              <div className="iv-hstack">
                {onRetry && (
                  <Button
                    size="sm"
                    onClick={() => {
                      // The button goes with the alert: the focus stays in the panel.
                      stage.current?.focus()
                      onRetry()
                    }}
                  >
                    {tx('ui.retry', locale)}
                  </Button>
                )}
                {onDownload && (
                  <Button variant="secondary" size="sm" icon="download" onClick={onDownload}>
                    {download}
                  </Button>
                )}
              </div>
            </div>
          )}
          {ready && kind === 'other' && (
            <div className="iv-docviewer__state iv-docpanel__other">
              <Icon name="document" />
              <b>{tx('ui.docpanel.other', locale)}</b>
              {other && <p>{other}</p>}
              <div className="iv-hstack">
                <Button icon="download" onClick={onDownload}>
                  {tx('ui.docpanel.other.download', locale)}
                </Button>
              </div>
            </div>
          )}
          {shows && kind === 'pages' && children}
          {shows && kind === 'image' && (
            <div
              ref={turned}
              className="iv-docviewer__piece iv-docpanel__image"
              style={{
                ...vars({ '--piece-zoom': zoom / 100 }),
                rotate: turn ? `${turn}deg` : undefined,
                margin: edge ? `${edge}px ${-edge}px` : undefined,
              }}
            >
              {children}
            </div>
          )}
        </div>
        <div className="iv-docviewer__foot">
          <p className="iv-docviewer__where">
            {where && <b>{where}</b>}
            <span>{tx('ui.docpanel.where', locale)}</span>
          </p>
          {kind !== 'other' && (
            // No keyboard on a phone: no keys said (D2 v213, 3 and 4 b).
            <div className="iv-docpanel__wide">
              <Keys
                locale={locale}
                keys={[
                  { keys: ['+', '−'], label: tx('ui.piece.keys.zoom', locale) },
                  { keys: [tx('ui.keys.escape', locale)], label: tx('ui.keys.close', locale) },
                ]}
              />
            </div>
          )}
        </div>
      </section>
    </div>,
  )
}
