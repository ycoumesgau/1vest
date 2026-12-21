'use client'

import {
  type KeyboardEvent,
  type ReactNode,
  type UIEvent,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { cx, fill, formatNumber, formatPercent, Icon, tx, vars, type WithLocale } from '../core'
import { freeKey } from '../helpers'
import { InDialog, onTop, useBackCloses, useLeaving, useModal, useModalLayer } from '../layer'
import { Button, IconButton } from './actions'
import { Keys } from './detail'
import { Skeleton } from './feedback'
import { SegmentedControl } from './inputs'

const zooms = [50, 75, 100, 125, 150, 200] as const

/** The zoom steps of a DocumentViewer, in percent. */
export type ViewerZoom = (typeof zooms)[number]
const lines = [92, 96, 88, 70, 0, 94, 90, 97, 60, 0, 91, 95, 84, 93, 40]

/**
 * ViewerPage: one page of a DocumentViewer, white in the three themes (it is the document, not
 * the interface). With no content, the sheet's drawing of a page of text, for a demonstration
 * document.
 */
export function ViewerPage({
  n,
  children,
  text,
  pending,
  locale,
}: {
  n: number
  children?: ReactNode
  /**
   * A page not drawn yet (D0 v115): its place, white, with a small spinner and « Page 3 sur 12 »
   * a quarter down; hidden from assistive technologies, the stage is busy. `pending` is the
   * document's page count. `children` stay in it, unseen.
   */
  pending?: number
  /**
   * The page's own text, where the document gives one (a PDF's text layer): read in place of the
   * drawing, which is then only its picture (RGAA 1.1); the sheet is a group named « Page n ».
   */
  text?: string | null
} & WithLocale) {
  const read = text?.trim()
  const name = fill(tx('ui.viewer.sheet', locale), { n })
  if (pending !== undefined)
    return (
      <div className="iv-docviewer__sheet iv-docviewer__sheet--pending" aria-hidden="true">
        <span className="iv-docviewer__pending">
          <span className="iv-spinner iv-spinner--sm" />
          {fill(tx('ui.viewer.page', locale), { n, total: pending })}
        </span>
        {children}
      </div>
    )
  const drawing = children ?? (
    <>
      <span className="is-title" />
      {lines.map((width, i) =>
        width === 0 ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed drawing
          <span key={i} className="is-gap" />
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed drawing
          <span key={i} style={{ width: `${width}%` }} />
        ),
      )}
    </>
  )
  return read ? (
    // biome-ignore lint/a11y/useSemanticElements: a page of the document, named, not a fieldset
    <div className="iv-docviewer__sheet" role="group" aria-label={name}>
      <p className="iv-sr">{read}</p>
      {drawing}
    </div>
  ) : (
    <div className="iv-docviewer__sheet" role="img" aria-label={name}>
      {drawing}
    </div>
  )
}

/** Megabytes with one decimal (« 6,2 Mo »), as D0 v115 writes a document's size. */
const megabytes = (bytes: number, locale: WithLocale['locale']) =>
  fill(tx('ui.viewer.megabytes', locale), {
    n: formatNumber(Math.round(bytes / 100_000) / 10, locale, 1),
  })

/** A large document's bar (D0 v115): what came of it, and the line « 6,2 Mo sur 13,9 Mo ». */
function Loaded({ loaded, total, locale }: { loaded: number; total: number } & WithLocale) {
  const size = {
    loaded: megabytes(Math.min(loaded, total), locale),
    total: megabytes(total, locale),
  }
  const share = Math.round((100 * Math.min(loaded, total)) / total)
  return (
    <div className="iv-docviewer__load">
      <span
        className="iv-progress"
        role="progressbar"
        aria-label={tx('ui.viewer.loading', locale)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={share}
        aria-valuetext={fill(tx('ui.viewer.size', locale), size)}
      >
        <span style={{ width: `${share}%` }} />
      </span>
      {/* Said once by the bar's value, not at each step of the download. */}
      <small aria-hidden="true">{fill(tx('ui.viewer.large', locale), size)}</small>
    </div>
  )
}

/** DocumentOpened: the foot's record of the opening (INV-51): the date, the time and the version. */
export function DocumentOpened({
  date,
  time,
  version,
  locale,
}: { date: string; time: string; version: string } & WithLocale) {
  return (
    <p className="iv-docviewer__opened">
      <Icon name="check-circle" />
      <span>
        <b>{fill(tx('ui.viewer.opened', locale), { date, time })}</b>{' '}
        {fill(tx('ui.viewer.opened.version', locale), { version })}
      </span>
    </p>
  )
}

/**
 * DocumentViewer (D0 v23, INV-51, INV-81): a PDF read in the page. The bar names the document and
 * holds a named toolbar: the page (« Page 1 sur 3 », previous and next), the zoom, « Télécharger »
 * (always there: the alternative when the viewer is not enough) and « Fermer » in a page's viewer
 * or a wide Dialog (left out in a journey's step). The pages scroll in a named, focusable region;
 * `+` and `-` zoom, Page up and Page down change the page. Under 520 px of its own width the page
 * and zoom groups give way to « 1 / 3 » (the phone's gestures zoom). `loading` and `failed` keep
 * « Télécharger »; `foot` holds DocumentOpened and « Continuer », or « Poser une question ».
 *
 * Full screen (D0 v34): once the document is shown, « Plein écran » (between « Télécharger » and
 * « Fermer ») opens the same viewer in a modal over the page, the demonstration banner included: the
 * pages take the whole height, at most 880 px wide at 100 %, and the zoom still acts. The page in
 * view is kept going in and out. « Quitter le plein écran », Escape or the browser's « Retour »
 * leave it, and the focus goes back to « Plein écran »; the modal holds neither the foot nor the
 * screen's actions. Under 600 px the viewer already fills the screen: the sheet hides the button.
 * Leaving, the modal fades (D0 v35, `.is-leaving`). `fullscreen={false}` leaves the button out.
 *
 * In a Dialog (D0 v35) the viewer never opens a second modal: in a wide Dialog above 600 px
 * « Plein écran » grows the Dialog, and becomes « Quitter le plein écran », which brings it back
 * to its size; the focus stays on the button, and the page in view stays in view. In a Dialog that
 * cannot grow (a narrow one, a sheet), no button.
 *
 * Reading required before a signature (D0 v38): with `read`, the viewer is the full-screen modal
 * alone, opened from a signature block's « Lire » and closed by « Fermer le document » (`onClose`,
 * also Escape and « Retour »). Its foot follows the reading: a 3 px line filled to the share
 * scrolled, « Page 2 sur 3 » and « Lisez jusqu'à la dernière page pour continuer. », and the next
 * step locked (`.is-locked`, described by that line; a click moves on one page). The document is
 * read once the bottom of its last page has been shown, by scrolling, the keyboard (Page down,
 * End) or « Page suivante »; one that fits whole is read as soon as it is shown. Then `onRead`,
 * once: the page stores the date, the time and the version, and passes `read.done`; the foot says
 * « Document lu le … à … » and what is left, a hidden status announces it, and the step is freed
 * (`.is-unlocked`, once): « Document suivant », or « Revenir à la signature » after the last.
 * A document read stays read: read again, it has no locked step. Closed before the end, it keeps
 * the page reached (`page`, `onPage`); downloading it is not reading it. Mount one per document
 * (a `key` per document): its reading starts afresh with it; `read` is fixed for the mount. A page
 * restored is shown from its top, and only a move to the last page goes to its bottom. A last page
 * restored that is shorter than the window shows its bottom: the document is then read, by D0's
 * rule (the bottom of the last page displayed), the reader having reached that page. `onRead` is called once per
 * mount: a record that fails is tried again by mounting the viewer again (a new `key`).
 */
export type ViewerRead = {
  /** Read already, by the page's record. */
  done: boolean
  /** When it was read, once it is. */
  at?: { date: string; time: string }
  /** The documents left to read, counting this one until it is read, and how many in all. */
  left: number
  total: number
  /** The bottom of the last page has just been shown. */
  onRead: () => void
  /** The freed step: the next document left, or back to the signature after the last. */
  onNext: () => void
}

export function DocumentViewer({
  title,
  meta,
  loadingMeta,
  pages,
  state = 'ready',
  height,
  page: pageProp,
  onPage,
  zoom: zoomProp,
  onZoom,
  onDownload,
  onClose,
  onRetry,
  failures = 0,
  progress,
  busy,
  drawn = true,
  foot,
  fullscreen: fullscreenProp,
  read,
  children,
  locale,
}: {
  title: ReactNode
  /** « Version du 01/07/2026 · PDF · 3 pages ». */
  meta: ReactNode
  /** The line while no page is shown, its size in place of its pages (« PDF · 1,8 Mo », D0 v115). */
  loadingMeta?: ReactNode
  pages: number
  state?: 'loading' | 'ready' | 'failed'
  /** The height of the pages' region, in px (560 by default). */
  height?: number
  /**
   * The page in view, when the consumer holds it (to restore a page, or follow it); with
   * `onPage`, told each time it changes. Left out, the viewer holds it, from page 1.
   */
  page?: number
  onPage?: (page: number) => void
  /** The zoom, when the consumer holds it (a PDF renderer that draws at the zoom), with `onZoom`. */
  zoom?: ViewerZoom
  onZoom?: (zoom: ViewerZoom) => void
  /** « Télécharger » is always there: the alternative when the viewer is not enough. */
  onDownload: () => void
  onClose?: () => void
  onRetry?: () => void
  /**
   * The failures in a row (D0 v115): loading again after one is a new try, its message kept and
   * « Réessayer » busy (« Nouvel essai… »); from the second, « Le document ne s'affiche toujours
   * pas » and « Télécharger » first.
   */
  failures?: number
  /** The bytes received and the file's size, when known: a large document shows its bar. */
  progress?: { loaded: number; total: number | null }
  /** Pages still to draw: the stage is busy until the last one (nothing is said page by page). */
  busy?: boolean
  /**
   * A page is drawn (D0 v115): until then, the document read stays « Chargement du document… »,
   * its tools inactive, and its pages are kept in the stage, unseen, to be drawn.
   */
  drawn?: boolean
  foot?: ReactNode
  /** « Plein écran » in the bar (by default, and in a Dialog that can grow); false leaves it out. */
  fullscreen?: boolean
  /** The ViewerPages; by default, `pages` drawn pages. */
  children?: ReactNode
} & WithLocale &
  // Reading required before a signature (D0 v38): the viewer opens as a full-screen modal, which
  // only `onClose` closes.
  ({ read?: undefined } | { read: ViewerRead; onClose: () => void })) {
  const id = useId()
  // In a Dialog, « Plein écran » grows the Dialog, when it can grow, rather than open a second
  // modal over it.
  const dialog = useContext(InDialog)
  const fullscreen = fullscreenProp !== false && (!dialog || Boolean(dialog.setFull))
  const grown = Boolean(dialog?.full)
  const stage = useRef<HTMLElement>(null)
  const fullStage = useRef<HTMLElement>(null)
  const inline = useRef<HTMLElement>(null)
  const reading = read !== undefined
  const [full, setFull] = useState(reading)
  const layer = useModalLayer(full, reading)
  const exit = reading ? () => onClose?.() : () => setFull(false)
  // Full screen is for a document shown: one that loads again or fails leaves it. A document to
  // read is the modal itself, loading or failed included.
  if (full && !(state === 'ready' && drawn) && !reading) setFull(false)
  // The reading: the share scrolled, and the end reached once (the page records it).
  const [scrolled, setScrolled] = useState(0)
  const reached = useRef(false)
  const done = Boolean(read?.done)
  // Read here, now: the status says it once, and the step carries its halo once.
  const [justRead, setJustRead] = useState(false)
  const [wasDone, setWasDone] = useState(done)
  if (done !== wasDone) {
    setWasDone(done)
    setJustRead(done)
  }
  const modal = useModal(layer.ready, exit, layer.scrim, '.iv-docviewer__stage')
  useBackCloses(layer.ready, exit)
  const leave = useLeaving(full, modal)
  /** The pages' region in view: the modal's while the viewer is full screen. */
  const active = () => (full && layer.ready ? fullStage.current : stage.current)
  const bound = (to: number) => Math.max(1, Math.min(pages, to))
  const [ownPage, setOwnPage] = useState(1)
  const [ownZoom, setOwnZoom] = useState<ViewerZoom>(100)
  const page = bound(pageProp ?? ownPage)
  const zoom = zoomProp ?? ownZoom
  // The page the viewer last showed: a `page` from the consumer that differs is a page to scroll
  // to (a restored page, on mount too), one that matches is only the consumer following.
  const moved = useRef<number | undefined>(undefined)
  // The pages said to a consumer that follows (`page` given) and not yet answered, in order: an
  // answer that comes late (a scroll on to page 3 before the page that says 2 has run its effect)
  // is the consumer following, never a page to scroll back to. Each answer takes its page and the
  // ones before it off the list.
  const said = useRef<number[]>([])
  const setPage = (to: number) => {
    // The last page said, answered or not: a scroll back to the page shown while an answer is
    // still on its way is a page to say again.
    const last = said.current.at(-1) ?? page
    moved.current = to
    if (to === last) return
    if (pageProp !== undefined) said.current.push(to)
    setOwnPage(to)
    onPage?.(to)
  }
  const setZoom = (to: ViewerZoom) => {
    setOwnZoom(to)
    onZoom?.(to)
  }
  const measureRef = useRef<(node: HTMLElement) => void>(() => undefined)
  const sheets = () =>
    Array.from(active()?.querySelectorAll<HTMLElement>('.iv-docviewer__sheet') ?? [])
  const scrollTo = (target: number, toEnd = false) => {
    const node = active()
    const sheet = sheets()[target - 1]
    if (!node || !sheet) return
    // To read, the reader's move to the last page goes to its bottom: that is what makes the
    // document read. A page restored goes to its top.
    if (toEnd) {
      node.scrollTo({ top: node.scrollHeight })
      return
    }
    const pad = Number.parseFloat(getComputedStyle(node).paddingTop) || 0
    node.scrollTo({
      top:
        node.scrollTop + sheet.getBoundingClientRect().top - node.getBoundingClientRect().top - pad,
    })
  }
  const go = (to: number) => {
    const target = bound(to)
    setPage(target)
    scrollTo(target, reading && target === pages)
    // A move that scrolls nothing (already there, or the document fits) still counts.
    const node = active()
    if (reading && node) measureRef.current(node)
  }
  const scrollRef = useRef(scrollTo)
  scrollRef.current = scrollTo
  // Scrolled once the pages are there: a page passed while the document loads waits for it.
  // The document read (`loaded`), and shown: a page of it drawn (D0 v115).
  const loaded = state === 'ready'
  const ready = loaded && drawn
  const waiting = !ready && state !== 'failed'
  const retrying = waiting && failures > 0
  const again = failures >= 2
  // A large document (D0 v115): after 2 s with no page, its bar, when its size is known.
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    setSlow(false)
    if (!waiting) return
    const late = setTimeout(() => setSlow(true), 2000)
    return () => clearTimeout(late)
  }, [waiting])
  // A failure in a row moves the focus to the first action (« Télécharger » from the second); a
  // new try that succeeds gives it to the pages, at the page the person was on.
  const acts = useRef<HTMLDivElement>(null)
  const tried = useRef(false)
  useEffect(() => {
    if (state === 'failed' && again) acts.current?.querySelector<HTMLElement>('.iv-button')?.focus()
  }, [state, again])
  if (retrying) tried.current = true
  useLayoutEffect(() => {
    if (!ready || !tried.current) return
    tried.current = false
    scrollRef.current(pageNow.current)
    active()?.focus()
  })
  useEffect(() => {
    if (pageProp === undefined || !ready) return
    const target = Math.max(1, Math.min(pages, pageProp))
    const answer = said.current.indexOf(target)
    if (answer >= 0) {
      said.current = said.current.slice(answer + 1)
      return
    }
    if (target === moved.current) return
    // The consumer's own page: what was said before it is no longer answered.
    said.current = []
    moved.current = target
    scrollRef.current(target)
  }, [pageProp, pages, ready])
  const pageNow = useRef(page)
  pageNow.current = page
  // A grown Dialog is for a document shown too: it comes back to its size, and the focus, lost
  // with the button, goes to the pages.
  const shrink = dialog?.setFull
  // Gone from a grown Dialog (its body replaced by the next step), the viewer takes its button
  // away: the Dialog comes back to its size.
  useEffect(() => () => shrink?.(false), [shrink])
  useEffect(() => {
    if (!grown || ready) return
    shrink?.(false)
    const active = document.activeElement
    if (!active || active === document.body || !active.isConnected)
      inline.current?.querySelector<HTMLElement>('.iv-docviewer__stage')?.focus()
  }, [grown, ready, shrink])
  // Grown or brought back, the Dialog changes the pages' width: the page in view stays in view.
  const wasGrown = useRef(grown)
  useLayoutEffect(() => {
    if (wasGrown.current === grown) return
    wasGrown.current = grown
    scrollRef.current(pageNow.current)
  }, [grown])
  // In and out of full screen, the page in view is the one the reader was on; leaving gives the
  // focus back to « Plein écran ».
  const wasFull = useRef(false)
  useLayoutEffect(() => {
    if (full) {
      if (layer.ready) scrollRef.current(pageNow.current)
      wasFull.current = true
      return
    }
    if (!wasFull.current) return
    wasFull.current = false
    scrollRef.current(pageNow.current)
    // The document gone while in full screen (loading again, failed): its stage takes the focus.
    const back =
      inline.current?.querySelector<HTMLElement>('.iv-docviewer__fullbtn') ??
      inline.current?.querySelector<HTMLElement>('.iv-docviewer__stage')
    back?.focus()
  }, [full, layer.ready])
  const zoomBy = (step: 1 | -1) => {
    const at = zooms.indexOf(zoom) + step
    const next = zooms[Math.min(zooms.length - 1, Math.max(0, at))]
    if (next && next !== zoom) setZoom(next)
  }
  /** Where the reading stands: the share scrolled, and the bottom of the last page shown. */
  const measure = (node: HTMLElement) => {
    if (!read || !ready || node.clientHeight <= 0) return
    const max = node.scrollHeight - node.clientHeight
    setScrolled(max <= 0 ? 100 : Math.round((100 * node.scrollTop) / max))
    const last = sheets().at(-1)
    // A page still to draw is not read: the bottom of the last page drawn makes it read.
    if (!last || done || reached.current || last.classList.contains('iv-docviewer__sheet--pending'))
      return
    if (last.getBoundingClientRect().bottom <= node.getBoundingClientRect().bottom + 4) {
      reached.current = true
      read.onRead()
    }
  }
  measureRef.current = measure
  // A document that fits whole is read as soon as it is shown, or once a zoom or a narrower window
  // makes it fit; the share scrolled follows them too.
  // biome-ignore lint/correctness/useExhaustiveDependencies: each zoom changes the pages' height
  useLayoutEffect(() => {
    if (!reading || !layer.ready || !ready) return
    const node = fullStage.current
    if (node) measureRef.current(node)
  }, [reading, layer.ready, ready, zoom])
  useEffect(() => {
    const node = fullStage.current
    if (!reading || !layer.ready || !node || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => measureRef.current(node))
    observer.observe(node)
    return () => observer.disconnect()
  }, [reading, layer.ready])
  const onScroll = (event: UIEvent<HTMLElement>) => {
    const node = event.currentTarget
    // Only the stage in view counts: the page's own, scrolled under the full screen (its zoom
    // shared), does not move the page.
    if (node !== active()) return
    measure(node)
    const line = node.getBoundingClientRect().top + node.clientHeight / 3
    const list = sheets()
    let current = 1
    list.forEach((sheet, i) => {
      if (sheet.getBoundingClientRect().top <= line) current = i + 1
    })
    setPage(current)
  }
  const download = (
    <IconButton icon="download" label={tx('ui.viewer.download', locale)} onClick={onDownload} />
  )
  const onKeys = (event: KeyboardEvent<HTMLElement>) => {
    // A shortcut with a modifier is the browser's (Ctrl + « - » zooms the page), and a key typed
    // in a field is the field's.
    if (!ready || event.ctrlKey || event.metaKey || event.altKey) return
    const target = event.target as HTMLElement
    if (target.isContentEditable || target.closest('input, textarea, select')) return
    const action =
      event.key === '+' || event.key === '='
        ? () => zoomBy(1)
        : event.key === '-'
          ? () => zoomBy(-1)
          : event.key === 'PageDown'
            ? () => go(page + 1)
            : event.key === 'PageUp'
              ? () => go(page - 1)
              : event.key === 'End' && reading
                ? () => go(pages)
                : undefined
    if (!action) return
    event.preventDefault()
    action()
  }
  const bar = (inFull: boolean) => (
    <div className="iv-docviewer__bar">
      <div className="iv-docviewer__title">
        <b id={inFull ? `${id}-f` : id}>{title}</b>
        <small>{ready ? meta : (loadingMeta ?? meta)}</small>
      </div>
      <div
        className="iv-docviewer__tools"
        role="toolbar"
        aria-label={tx('ui.viewer.tools', locale)}
      >
        <div className="iv-docviewer__group iv-docviewer__desk">
          <IconButton
            icon="chevron-up"
            label={tx('ui.viewer.previous', locale)}
            aria-disabled={!ready || page <= 1 || undefined}
            onClick={ready && page > 1 ? () => go(page - 1) : undefined}
          />
          <span className="iv-docviewer__page">
            {ready
              ? fill(tx('ui.viewer.page', locale), { n: page, total: pages })
              : tx('ui.viewer.page.none', locale)}
          </span>
          <IconButton
            icon="chevron-down"
            label={tx('ui.viewer.next', locale)}
            aria-disabled={!ready || page >= pages || undefined}
            onClick={ready && page < pages ? () => go(page + 1) : undefined}
          />
        </div>
        <div className="iv-docviewer__group iv-docviewer__desk">
          <IconButton
            icon="zoom-out"
            label={tx('ui.viewer.zoomout', locale)}
            aria-disabled={!ready || zoom === zooms[0] || undefined}
            onClick={ready ? () => zoomBy(-1) : undefined}
          />
          <span className="iv-docviewer__zoom">{formatPercent(zoom, { locale, decimals: 0 })}</span>
          <IconButton
            icon="zoom-in"
            label={tx('ui.viewer.zoomin', locale)}
            aria-disabled={!ready || zoom === zooms[zooms.length - 1] || undefined}
            onClick={ready ? () => zoomBy(1) : undefined}
          />
        </div>
        <div className="iv-docviewer__group">
          {ready && (
            <span className="iv-docviewer__page iv-docviewer__phone">
              {fill(tx('ui.viewer.page.short', locale), { n: page, total: pages })}
            </span>
          )}
          {download}
          {reading ? (
            <IconButton icon="close" label={tx('ui.viewer.close', locale)} onClick={exit} />
          ) : inFull ? (
            <IconButton
              icon="fullscreen-exit"
              label={tx('ui.viewer.fullscreen.exit', locale)}
              onClick={exit}
            />
          ) : (
            <>
              {fullscreen && ready && (
                // One button, the same element grown or not: the focus stays on it.
                <IconButton
                  icon={grown ? 'fullscreen-exit' : 'fullscreen'}
                  className="iv-docviewer__fullbtn"
                  label={tx(grown ? 'ui.viewer.fullscreen.exit' : 'ui.viewer.fullscreen', locale)}
                  onClick={() => (shrink ? shrink(!grown) : setFull(true))}
                />
              )}
              {onClose && (
                <IconButton icon="close" label={tx('ui.viewer.close', locale)} onClick={onClose} />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
  const stageOf = (inFull: boolean) => (
    <section
      className={cx('iv-docviewer__stage', loaded && !drawn && 'is-drawing')}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: D0 makes the pages a focusable region, scrolled by the keyboard
      tabIndex={0}
      aria-label={tx('ui.viewer.pages', locale)}
      ref={inFull ? fullStage : stage}
      style={vars({ '--zoom': zoom / 100 })}
      aria-busy={!ready || busy || undefined}
      onScroll={ready ? onScroll : undefined}
    >
      {waiting && !retrying && (
        <div className="iv-docviewer__state" role="status">
          <span className="iv-spinner" aria-hidden="true" />
          <span>{tx('ui.viewer.loading', locale)}</span>
          {slow && progress?.total ? (
            <Loaded loaded={progress.loaded} total={progress.total} locale={locale} />
          ) : null}
        </div>
      )}
      {(state === 'failed' || retrying) && (
        <div
          className="iv-docviewer__state iv-docviewer__fail"
          role={retrying ? 'status' : 'alert'}
        >
          <Icon name="error" />
          <b>{tx(again ? 'ui.viewer.failed.again' : 'ui.viewer.failed', locale)}</b>
          <span>{tx(again ? 'ui.viewer.failed.again.text' : 'ui.viewer.failed.text', locale)}</span>
          <div className="iv-docviewer__acts" ref={acts}>
            {again && (
              <Button
                key="download"
                size="sm"
                icon="download"
                variant="primary"
                onClick={onDownload}
              >
                {tx('ui.viewer.download.short', locale)}
              </Button>
            )}
            {onRetry &&
              (retrying ? (
                // The same button, busy: it keeps the focus.
                <Button
                  key="retry"
                  size="sm"
                  variant={again ? 'secondary' : 'primary'}
                  className={again ? undefined : 'iv-docviewer__busy'}
                  aria-disabled
                >
                  <span className="iv-spinner iv-spinner--sm" aria-hidden="true" />
                  {tx('ui.viewer.retrying', locale)}
                </Button>
              ) : (
                <Button
                  key="retry"
                  size="sm"
                  icon="refresh"
                  variant={again ? 'secondary' : 'primary'}
                  onClick={onRetry}
                >
                  {tx('ui.retry', locale)}
                </Button>
              ))}
            {!again && (
              <Button
                key="download"
                variant="secondary"
                size="sm"
                icon="download"
                onClick={onDownload}
              >
                {tx('ui.viewer.download.short', locale)}
              </Button>
            )}
          </div>
        </div>
      )}
      {loaded &&
        (children ??
          Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
            <ViewerPage key={n} n={n} locale={locale} />
          )))}
    </section>
  )
  const left = read ? Math.max(0, read.left - (done ? 0 : 1)) : 0
  const leftText = read
    ? left > 0
      ? fill(tx(left === 1 ? 'ui.viewer.read.left.one' : 'ui.viewer.read.left.many', locale), {
          n: left,
        })
      : fill(tx(read.total === 1 ? 'ui.viewer.read.all.one' : 'ui.viewer.read.all.many', locale), {
          n: read.total,
        })
    : ''
  const readFoot = read && (
    <div
      className="iv-docviewer__foot iv-docviewer__foot--read"
      style={vars({
        // Not shown, the document keeps the share already read: the page it stopped at.
        '--read': `${done ? 100 : ready ? scrolled : Math.round((100 * (page - 1)) / pages)}%`,
      })}
    >
      <span className="iv-docviewer__progress" aria-hidden="true">
        <span />
      </span>
      <p className="iv-docviewer__where" id={`${id}-w`} hidden={done}>
        {state === 'failed' || retrying ? (
          // A document that does not show is not read (D0 v115): the foot says so.
          <>
            <b>{tx('ui.viewer.read.unread', locale)}</b>
            <span>{tx('ui.viewer.read.unread.text', locale)}</span>
          </>
        ) : waiting && page > 1 ? (
          // A resumed document, loading: where its reading stopped, and that it resumes there.
          <>
            <b>{fill(tx('ui.doc.toread.stopped', locale), { page, pages })}</b>
            <span>{tx('ui.viewer.read.resume', locale)}</span>
          </>
        ) : (
          <>
            <b>{fill(tx('ui.viewer.page', locale), { n: page, total: pages })}</b>
            <span>{tx('ui.viewer.read.where', locale)}</span>
          </>
        )}
      </p>
      <p className="iv-docviewer__opened" hidden={!done}>
        <Icon name="check-circle" />
        <span>
          {read.at && <b>{fill(tx('ui.viewer.read.done', locale), read.at)}</b>} {leftText}
        </span>
      </p>
      <p className="iv-sr" role="status">
        {justRead ? fill(tx('ui.viewer.read.say', locale), { left: leftText }) : ''}
      </p>
      {done ? (
        <Button className={justRead ? 'is-unlocked' : undefined} onClick={read.onNext}>
          {tx(left > 0 ? 'ui.viewer.read.next' : 'ui.viewer.read.back', locale)}
        </Button>
      ) : (
        <Button
          icon="lock"
          className="is-locked"
          aria-disabled
          aria-describedby={`${id}-w`}
          // A document not shown (loading, failed) has no page to move to.
          onClick={() => {
            if (ready) go(page + 1)
          }}
        >
          {tx('ui.viewer.read.next', locale)}
        </Button>
      )}
    </div>
  )
  return (
    <>
      {!reading && (
        <section
          className="iv-docviewer"
          aria-labelledby={id}
          ref={inline}
          style={height ? vars({ '--docviewer-height': `${height}px` }) : undefined}
          onKeyDown={onKeys}
        >
          {bar(false)}
          {stageOf(false)}
          {foot && <div className="iv-docviewer__foot">{foot}</div>}
        </section>
      )}
      {leave.shown &&
        layer.place(
          <div
            ref={layer.scrim}
            className="iv-scrim iv-scrim--modal iv-scrim--viewer"
            inert={leave.leaving || undefined}
          >
            <div
              ref={modal}
              className={cx(
                'iv-docviewer iv-docviewer--full',
                leave.leaving ? 'is-leaving' : 'is-entering',
              )}
              role="dialog"
              aria-modal="true"
              aria-labelledby={`${id}-f`}
              onKeyDown={onKeys}
            >
              {bar(true)}
              {stageOf(true)}
              {readFoot}
            </div>
          </div>,
        )}
    </>
  )
}

/**
 * PieceViewer (D0 v58, v62 to v64, BO-41): an identity document or a photo full screen, in a
 * scrim, never in a browser tab. `.iv-docviewer--full`: the title (the file's name, then who
 * dropped it, when, « Pièce 1 sur 4 »), a toolbar in three groups (« Recto / Verso » when the
 * piece has two sides; the zoom with its value and « Pivoter »; the previous and the next piece,
 * « Quitter le plein écran »), the stage that centres the piece, zoomed by `--piece-zoom`, and the
 * keys: R (front or back), + and − (zoom), 0 (100 %), ← and → (the piece, at 100 %), Escape
 * (exit). The toolbar is one tab stop: in it, ← and → go from tool to tool (in « Recto / Verso »
 * they change the side first). Enlarged, the arrows in the stage move the piece; the pieces
 * change with the buttons, or at 100 % again. The zoom and the rotation are the viewer's, back to
 * 100 % on another piece. `state`: the piece loading or failed, drawn in the stage.
 */
export function PieceViewer({
  open,
  onClose,
  name,
  sub,
  n,
  total,
  onPrevious,
  onNext,
  side,
  onSide,
  state = 'ready',
  onRetry,
  size = { width: 340, height: 215 },
  children,
  locale,
}: {
  open: boolean
  onClose: () => void
  /** The file's name: « carte-identite-recto.jpg ». */
  name: string
  /** Whose piece, who dropped it and when, ending with a full stop. */
  sub?: ReactNode
  /** The piece's place among the file's pieces, from 1. */
  n: number
  total: number
  /** Left out at the first and the last piece. */
  onPrevious?: () => void
  onNext?: () => void
  /** The side shown, with `onSide`, for a piece that has two. */
  side?: 'front' | 'back'
  onSide?: (side: 'front' | 'back') => void
  /**
   * The piece loading (a Skeleton at the piece's size) or failed (« Cette pièce ne s'affiche
   * pas. », « Réessayer »), D0 v64: the zoom and « Pivoter » wait for it; the pieces and the exit
   * stay.
   */
  state?: 'loading' | 'ready' | 'failed'
  /** Left out: no « Réessayer » (a piece the screen cannot load again), as in the PDF reader. */
  onRetry?: () => void
  /** The piece's size while it loads, in px: an identity card's (340 × 215) when left out. */
  size?: { width: number; height: number }
  /** The piece: an image, or an IdCardSpecimen. */
  children: ReactNode
} & WithLocale) {
  const id = useId()
  const layer = useModalLayer(open)
  // The stage takes the focus: on it at 100 %, ← and → are the pieces'.
  const ref = useModal(layer.ready, onClose, layer.scrim, '.iv-docviewer__stage')
  // « Retour » in the browser exits too, as from the full-screen viewer (D0, DocumentViewer).
  useBackCloses(layer.ready, onClose)
  const leave = useLeaving(open, ref as unknown as { current: HTMLElement | null })
  const [zoom, setZoom] = useState<ViewerZoom>(100)
  const [turn, setTurn] = useState(0)
  // Another piece, or the viewer opened again, starts at 100 %, upright. A move while open is
  // said aloud: the focus stays on the stage.
  const piece = open ? `${name}\n${n}` : null
  const [shown, setShown] = useState<string | null>(null)
  const [moved, setMoved] = useState(false)
  if (shown !== piece) {
    setShown(piece)
    setMoved(shown !== null && piece !== null)
    if (piece !== null) {
      setZoom(100)
      setTurn(0)
    }
  }
  // The piece loading again, or failed: it is shown again at 100 %, upright (key 0 waits for it).
  const [was, setWas] = useState(state)
  if (was !== state) {
    setWas(state)
    if (state !== 'ready') {
      setZoom(100)
      setTurn(0)
    }
  }
  // A quarter turn does not change the piece's box: the box takes the turned piece's size, so
  // that nothing of it lies out of the stage's reach (the margins, in the piece's own zoom).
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
  /** One step in or out; 0 back to 100 %. */
  const zoomBy = (step: 1 | -1 | 0) => {
    if (step === 0) return setZoom(100)
    const next = zooms[Math.min(zooms.length - 1, Math.max(0, zooms.indexOf(zoom) + step))]
    if (next) setZoom(next)
  }
  const ready = state === 'ready'
  // Enlarged, the arrows move the piece in the stage (the browser's scroll); the pieces change
  // with the buttons, or at 100 % again (key 0), D0 v63.
  const large = zoom > 100
  const keys = useRef({ zoomBy, side, onSide, onPrevious, onNext, ready, large })
  keys.current = { zoomBy, side, onSide, onPrevious, onNext, ready, large }
  // The toolbar is one tab stop; ← and → move between its tools (in « Recto / Verso », they
  // change the side), D0 v64. The stop is a tool's name, so that it stays on its tool when the
  // next piece has one side fewer.
  const sides = side !== undefined && onSide !== undefined
  const [tool, setTool] = useState<string>('side')
  const at = tool === 'side' && !sides ? 'out' : tool
  const tools = useRef<HTMLDivElement>(null)
  const name_ = (button: HTMLButtonElement) => button.dataset.tool ?? 'side'
  // « Recto / Verso » counts once, by its checked side.
  const items = () =>
    Array.from(tools.current?.querySelectorAll<HTMLButtonElement>('button') ?? []).filter(
      (button) =>
        button.getAttribute('role') !== 'radio' || button.getAttribute('aria-checked') === 'true',
    )
  // R with the focus on « Recto / Verso »: the focus follows the side, as an arrow does.
  useLayoutEffect(() => {
    const focused = document.activeElement
    if (side === undefined || !(focused instanceof HTMLElement)) return
    if (focused.getAttribute('role') !== 'radio' || !tools.current?.contains(focused)) return
    if (focused.getAttribute('aria-checked') === 'true') return
    tools.current.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')?.focus()
  }, [side])
  const stage = useRef<HTMLDivElement>(null)
  const onTools = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return
    const list = items()
    const from = list.indexOf(event.target as HTMLButtonElement)
    if (from === -1) return
    event.preventDefault()
    const to =
      list[Math.max(0, Math.min(list.length - 1, from + (event.key === 'ArrowLeft' ? -1 : 1)))]
    if (!to) return
    setTool(name_(to))
    to.focus()
  }
  const stop = (k: string) => (at === k ? 0 : -1)
  useEffect(() => {
    if (!layer.ready) return
    const onKey = (event: globalThis.KeyboardEvent) => {
      // A key a control owns stays its own (`freeKey`): a key typed in a field, an arrow in a
      // choice, Ctrl, ⌘ or Alt (the browser's zoom and reload).
      if (!onTop(layer.scrim.current) || !freeKey(event)) return
      const now = keys.current
      const act = (run?: () => void) => {
        if (!run) return
        event.preventDefault()
        run()
      }
      if (!now.ready && ['+', '=', '-', '−', '0'].includes(event.key)) return
      if (event.key === '+' || event.key === '=') act(() => now.zoomBy(1))
      else if (event.key === '-' || event.key === '−') act(() => now.zoomBy(-1))
      else if (event.key === '0') act(() => now.zoomBy(0))
      else if (event.key === 'r' || event.key === 'R')
        act(now.onSide && (() => now.onSide?.(now.side === 'back' ? 'front' : 'back')))
      else if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
      // Enlarged, an arrow in the stage moves the piece (D0 v63); elsewhere it changes the piece.
      else if (now.large && (event.target as Element).closest?.('.iv-docviewer__stage')) return
      else if (event.key === 'ArrowLeft') act(now.onPrevious)
      else act(now.onNext)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [layer.ready, layer.scrim])
  if (!leave.shown) return null
  const percent = formatPercent(zoom, { locale, decimals: 0 })
  return layer.place(
    // biome-ignore lint/a11y/noStaticElementInteractions: a click on the scrim closes, beside Escape and the close button
    <div
      ref={layer.scrim}
      className="iv-scrim iv-scrim--modal iv-scrim--viewer"
      inert={leave.leaving || undefined}
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <section
        ref={ref as unknown as { current: HTMLElement | null }}
        className={cx(
          'iv-docviewer iv-docviewer--full',
          leave.leaving ? 'is-leaving' : 'is-entering',
        )}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-t`}
      >
        <div className="iv-docviewer__bar">
          <div className="iv-docviewer__title">
            <b id={`${id}-t`}>{name}</b>
            <small>
              {sub}
              {sub ? ' ' : ''}
              {fill(tx('ui.piece.position', locale), { n, total })}
            </small>
            <span className="iv-sr" aria-live="polite">
              {moved ? `${name}, ${fill(tx('ui.piece.position', locale), { n, total })}` : ''}
            </span>
          </div>
          <div
            className="iv-docviewer__tools"
            role="toolbar"
            aria-label={tx('ui.piece.tools', locale)}
            ref={tools}
            onKeyDown={onTools}
            onFocus={(event) => {
              const target = event.target as unknown as HTMLButtonElement
              if (items().includes(target)) setTool(name_(target))
            }}
          >
            {sides && (
              <div className="iv-docviewer__group">
                <SegmentedControl
                  label={tx('ui.piece.side', locale)}
                  tabbable={at === 'side'}
                  wrap={false}
                  value={side}
                  onChange={onSide}
                  options={[
                    { value: 'front', label: tx('ui.piece.front', locale) },
                    { value: 'back', label: tx('ui.piece.back', locale) },
                  ]}
                />
              </div>
            )}
            <div className="iv-docviewer__group">
              <IconButton
                icon="zoom-out"
                label={tx('ui.viewer.zoomout', locale)}
                data-tool="out"
                tabIndex={stop('out')}
                aria-disabled={!ready || zoom === zooms[0] || undefined}
                onClick={ready ? () => zoomBy(-1) : undefined}
              />
              <span className="iv-docviewer__zoom" aria-live="polite">
                {percent}
              </span>
              <IconButton
                icon="zoom-in"
                label={tx('ui.viewer.zoomin', locale)}
                data-tool="in"
                tabIndex={stop('in')}
                aria-disabled={!ready || zoom === zooms[zooms.length - 1] || undefined}
                onClick={ready ? () => zoomBy(1) : undefined}
              />
              <IconButton
                icon="rotate"
                label={tx('ui.piece.rotate', locale)}
                data-tool="rotate"
                tabIndex={stop('rotate')}
                aria-disabled={!ready || undefined}
                onClick={ready ? () => setTurn((was) => (was + 90) % 360) : undefined}
              />
            </div>
            <div className="iv-docviewer__group">
              <IconButton
                icon="chevron-left"
                label={tx('ui.piece.previous', locale)}
                data-tool="previous"
                tabIndex={stop('previous')}
                aria-disabled={onPrevious ? undefined : true}
                onClick={onPrevious}
              />
              <IconButton
                icon="chevron-right"
                label={tx('ui.piece.next', locale)}
                data-tool="next"
                tabIndex={stop('next')}
                aria-disabled={onNext ? undefined : true}
                onClick={onNext}
              />
              <IconButton
                icon="close"
                label={tx('ui.viewer.fullscreen.exit', locale)}
                data-tool="exit"
                tabIndex={stop('exit')}
                aria-keyshortcuts="Escape"
                onClick={onClose}
              />
            </div>
          </div>
        </div>
        {/* biome-ignore lint/a11y/useSemanticElements: the design system's stage is a named div */}
        <div
          ref={stage}
          className="iv-docviewer__stage iv-docviewer__stage--piece"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: the stage scrolls when zoomed, by the keyboard too
          tabIndex={0}
          role="region"
          aria-label={
            state !== 'ready'
              ? tx(state === 'loading' ? 'ui.piece.stage.loading' : 'ui.piece.stage.failed', locale)
              : sides
                ? fill(tx('ui.piece.stage', locale), {
                    side: tx(
                      side === 'back' ? 'ui.piece.back' : 'ui.piece.front',
                      locale,
                    ).toLowerCase(),
                    zoom: percent,
                  })
                : fill(tx('ui.piece.stage.one', locale), { zoom: percent })
          }
        >
          {state === 'loading' && (
            <div role="status">
              {/* The piece's size: an identity card's when the screen gives none. */}
              <Skeleton width={size.width} height={size.height} />
              <span className="iv-sr">{tx('ui.piece.loading', locale)}</span>
            </div>
          )}
          {state === 'failed' && (
            <div className="iv-docviewer__state" role="alert">
              <Icon name="error" />
              <b>{tx('ui.piece.failed', locale)}</b>
              {onRetry && (
                <Button
                  size="sm"
                  onClick={() => {
                    // The button goes with the alert: the focus stays in the viewer, on the stage.
                    stage.current?.focus()
                    onRetry()
                  }}
                >
                  {tx('ui.retry', locale)}
                </Button>
              )}
            </div>
          )}
          {ready && (
            <div
              ref={turned}
              className="iv-docviewer__piece"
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
          <Keys
            locale={locale}
            keys={[
              ...(sides ? [{ keys: ['R'], label: tx('ui.piece.keys.side', locale) }] : []),
              { keys: ['+', '−'], label: tx('ui.piece.keys.zoom', locale) },
              { keys: ['←', '→'], label: tx('ui.piece.keys.move', locale) },
              { keys: ['0'], label: tx('ui.piece.keys.reset', locale) },
              { keys: [tx('ui.keys.escape', locale)], label: tx('ui.keys.quit', locale) },
            ]}
          />
        </div>
      </section>
    </div>,
  )
}
