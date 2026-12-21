'use client'

import { type Locale, t } from '@1vest/i18n'
import {
  DocumentOpener,
  DocumentPanel,
  type DocumentPanelKind,
  DocumentRow,
  fill,
  formatNumber,
} from '@1vest/ui'
import {
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { PdfPage, usePdf } from './pdf'

/**
 * A document a list can open in the viewer (D2 v213 PAR-visionneuse): `href` is the portal's own
 * address of the file, served as an attachment (`/telecharger/{id}`, a statement's `/pdf`), which
 * « Télécharger » follows and the viewer reads with `?voir`; `made`, a document the portal makes
 * when asked (« Préparation du document… »).
 */
export type ShelfDocument = {
  href: string
  title: string
  /** What it belongs to, who made it and when, under the name. */
  meta?: string
  made?: boolean
}

/** The viewer's address of a file: the same, with `voir`, which answers a refusal by its status. */
export const viewAddress = (href: string) => `${href}${href.includes('?') ? '&' : '?'}voir`

/**
 * The documents of one list (a block, a tab with its filters, a section), in their order: a title
 * inside it (`DocumentOpen`) opens its document in the viewer, whose arrows go through the list.
 * The viewer gives the focus back to the title of the document it last showed.
 */
export function DocumentShelf({
  documents,
  locale,
  children,
}: {
  documents: readonly ShelfDocument[]
  locale: Locale
  children: ReactNode
}) {
  const [at, setAt] = useState<number | null>(null)
  const [open, setOpen] = useState(false)
  // The control that opened the viewer: the focus comes back near it, to the document shown last.
  const from = useRef<Element | null>(null)
  const list = useRef(documents)
  list.current = documents
  const value = useMemo(
    () => ({
      has: (href: string) => list.current.some((d) => d.href === href),
      open: (href: string) => {
        const i = list.current.findIndex((d) => d.href === href)
        if (i < 0) return
        from.current = document.activeElement
        setAt(i)
        setOpen(true)
      },
    }),
    [],
  )
  const shown = at === null ? undefined : documents[at]
  const close = () => {
    setOpen(false)
    // The layer gives the focus back to the title that opened the viewer; once it has, the focus
    // goes to the title of the document shown last, the one the arrows led to.
    const href = shown?.href
    if (!href) return
    setTimeout(() => {
      const root = from.current?.closest('ul, ol, table, section, [data-doc-group]') ?? document
      const title = Array.from(root.querySelectorAll<HTMLElement>('[data-doc-open]')).find(
        (node) => node.dataset.docOpen === href,
      )
      title?.focus()
    }, 0)
  }
  return (
    <DocumentOpener.Provider value={value}>
      {children}
      {shown && at !== null && (
        <StoredDocumentPanel
          document={shown}
          open={open}
          onClose={close}
          position={{
            n: at + 1,
            total: documents.length,
            onPrevious: at > 0 ? () => setAt(at - 1) : undefined,
            onNext: at < documents.length - 1 ? () => setAt(at + 1) : undefined,
          }}
          locale={locale}
        />
      )}
    </DocumentOpener.Provider>
  )
}

/**
 * A document's title that opens it in the viewer (D2 v213, 6 b): a button (`aria-haspopup`),
 * underlined on hover, in a `DocumentShelf`; outside one, a viewer of its own for that document
 * alone. Rendered by DocumentRow as its `linkAs`, it receives the row's `className` and `href`.
 */
export function DocumentOpen({
  href,
  title,
  meta,
  made,
  className,
  label,
  locale = 'fr',
  children,
}: {
  href: string
  /** The button's name, when the text alone does not say which document (« … du 12/03/2026 »). */
  label?: string
  /** The name the viewer shows, outside a shelf (the children by default, when a text). */
  title?: string
  meta?: string
  made?: boolean
  className?: string
  locale?: Locale
  children: ReactNode
}) {
  const shelf = useContext(DocumentOpener)
  const button = (open: (href: string) => void) => (
    <button
      type="button"
      className={className ?? 'iv-link'}
      aria-haspopup="dialog"
      aria-label={label}
      data-doc-open={href}
      onClick={() => open(href)}
    >
      {children}
    </button>
  )
  if (shelf?.has(href)) return button(shelf.open)
  const name = title ?? (typeof children === 'string' ? children : href)
  return (
    <DocumentShelf documents={[{ href, title: name, meta, made }]} locale={locale}>
      <DocumentOpener.Consumer>
        {(own) => button(own?.open ?? (() => undefined))}
      </DocumentOpener.Consumer>
    </DocumentShelf>
  )
}

/** What the viewer learnt of the file it read. */
type Read =
  | { state: 'loading' | 'failed' }
  | {
      state: 'ready'
      kind: DocumentPanelKind
      type: string
      ext: string
      size: number | null
      pages: number | null
      url: string | null
    }

/** The file's extension from its attachment name, else from its type. */
function extensionOf(disposition: string | null, type: string): string {
  const name =
    /filename\*=UTF-8''([^;]+)/i.exec(disposition ?? '')?.[1] ??
    /filename="?([^";]+)"?/i.exec(disposition ?? '')?.[1]
  const fromName = name ? /\.([a-z0-9]{1,5})$/i.exec(decodeURIComponent(name))?.[1] : undefined
  if (fromName) return fromName.toLowerCase()
  if (type === 'application/pdf') return 'pdf'
  if (type === 'image/jpeg') return 'jpg'
  if (type === 'image/png') return 'png'
  return ''
}

/**
 * The file at `href`, read for the viewer: a PDF or an image kept in memory, anything else named.
 * The back office's review draws a piece with it in the page too (BO-41, BO-21).
 */
export function useStoredFile(href: string | null, round: string): Read {
  const [read, setRead] = useState<Read>({ state: 'loading' })
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new `round` (« Réessayer », the viewer opened again) reads the file again
  useEffect(() => {
    if (!href) return
    let gone = false
    let url: string | null = null
    setRead({ state: 'loading' })
    ;(async () => {
      try {
        const answer = await fetch(viewAddress(href), { cache: 'no-store' })
        // A refusal answered by a page (signed out, « introuvable ») is not the file.
        if (!answer.ok || answer.redirected) throw new Error(String(answer.status))
        const type = (answer.headers.get('content-type') ?? '').split(';')[0]?.trim() ?? ''
        const ext = extensionOf(answer.headers.get('content-disposition'), type)
        const length = Number(answer.headers.get('content-length'))
        const said = Number(answer.headers.get('x-document-pages'))
        const kind: DocumentPanelKind =
          type === 'application/pdf'
            ? 'pages'
            : type === 'image/jpeg' || type === 'image/png'
              ? 'image'
              : 'other'
        if (kind === 'other') {
          // Not drawn: its weight is enough, the file is not read.
          await answer.body?.cancel()
          if (gone) return
          setRead({
            state: 'ready',
            kind,
            type,
            ext,
            size: length > 0 ? length : null,
            pages: null,
            url: null,
          })
          return
        }
        const blob = await answer.blob()
        if (gone) return
        url = URL.createObjectURL(blob)
        setRead({
          state: 'ready',
          kind,
          type,
          ext,
          size: blob.size,
          pages: said > 0 ? said : null,
          url,
        })
      } catch {
        if (!gone) setRead({ state: 'failed' })
      }
    })()
    return () => {
      gone = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [href, round])
  return read
}

/** « 212 Ko », « 1,8 Mo ». */
export function sizeText(bytes: number, locale: Locale): string {
  return bytes >= 1024 * 1024
    ? fill(t('portal.doc.size.mb', locale), { n: formatNumber(bytes / (1024 * 1024), locale, 1) })
    : fill(t('portal.doc.size.kb', locale), {
        n: formatNumber(Math.max(1, Math.round(bytes / 1024)), locale),
      })
}

/** The format as the foot names it: « PDF », « JPEG », « Document Word (DOCX) ». */
export function formatText(type: string, ext: string, locale: Locale): string {
  if (type === 'application/pdf') return 'PDF'
  if (type === 'image/jpeg') return 'JPEG'
  if (type === 'image/png') return 'PNG'
  const up = ext.toUpperCase()
  if (['doc', 'docx', 'odt', 'rtf'].includes(ext))
    return fill(t('portal.doc.format.word', locale), { ext: up })
  if (['xls', 'xlsx', 'ods', 'csv'].includes(ext))
    return fill(t('portal.doc.format.sheet', locale), { ext: up })
  if (['txt', 'md'].includes(ext)) return fill(t('portal.doc.format.text', locale), { ext: up })
  return up || t('portal.doc.format.file', locale)
}

/** What the viewer says of a file it does not draw. */
function otherText(ext: string, locale: Locale): string {
  if (['doc', 'docx', 'odt', 'rtf'].includes(ext)) return t('portal.doc.other.word', locale)
  if (['xls', 'xlsx', 'ods', 'csv'].includes(ext)) return t('portal.doc.other.sheet', locale)
  return t('portal.doc.other.any', locale)
}

/** The kit's DocumentPanel over one stored document, read from the portal's own origin. */
function StoredDocumentPanel({
  document: doc,
  open,
  onClose,
  position,
  locale,
}: {
  document: ShelfDocument
  open: boolean
  onClose: () => void
  position: { n: number; total: number; onPrevious?: () => void; onNext?: () => void }
  locale: Locale
}) {
  const [attempt, setAttempt] = useState(0)
  // Read while the viewer is open only, again each time it opens.
  const [opened, setOpened] = useState(0)
  const [was, setWas] = useState(open)
  if (was !== open) {
    setWas(open)
    if (open) setOpened((n) => n + 1)
  }
  const read = useStoredFile(open ? doc.href : null, `${opened}.${attempt}`)
  const ready = read.state === 'ready' ? read : null
  const pdf = usePdf(open && ready?.kind === 'pages' ? ready.url : null)
  const [image, setImage] = useState<{ w: number; h: number } | null>(null)
  const [imageFailed, setImageFailed] = useState(false)
  const [src, setSrc] = useState<string | null>(null)
  const url = ready?.url ?? null
  if (src !== url) {
    setSrc(url)
    setImage(null)
    setImageFailed(false)
  }
  const onFail = useCallback(() => pdf.fail(), [pdf.fail])
  const pages = ready?.pages ?? pdf.pdf?.numPages ?? null
  const state: 'loading' | 'preparing' | 'ready' | 'failed' =
    read.state === 'failed' || imageFailed
      ? 'failed'
      : read.state === 'loading'
        ? doc.made
          ? 'preparing'
          : 'loading'
        : ready?.kind === 'pages'
          ? pdf.state === 'ready' && pages
            ? 'ready'
            : pdf.state
          : 'ready'
  // « PDF · 4 pages · 212 Ko »; an image's pixels are said on a wide panel only (D2 v213, 4 b).
  const pixels =
    ready?.kind === 'image' && image
      ? fill(t('portal.doc.pixels', locale), {
          w: formatNumber(image.w, locale),
          h: formatNumber(image.h, locale),
        })
      : null
  const where = ready ? (
    <>
      {formatText(ready.type, ready.ext, locale)}
      {ready.kind === 'pages' && pages
        ? ` · ${
            pages === 1
              ? t('portal.doc.pages.one', locale)
              : fill(t('portal.doc.pages.many', locale), { n: pages })
          }`
        : null}
      {pixels && <span className="iv-docpanel__wide">{` · ${pixels}`}</span>}
      {ready.size ? ` · ${sizeText(ready.size, locale)}` : null}
    </>
  ) : undefined
  const download = () => {
    // Served as an attachment: the browser saves it and the page stays.
    window.location.assign(doc.href)
  }
  const retry = () => {
    if (read.state === 'ready' && ready?.kind === 'pages') pdf.retry()
    else setAttempt((n) => n + 1)
  }
  return (
    <DocumentPanel
      open={open}
      onClose={onClose}
      docKey={doc.href}
      title={doc.title}
      meta={doc.meta}
      position={position}
      kind={ready?.kind ?? 'pages'}
      state={state}
      pages={pages ?? 1}
      // A file the portal did not give (refused, gone, `core` down) is not offered to save:
      // « Télécharger » would end on an error page (« Réessayer » alone).
      onDownload={read.state === 'failed' ? undefined : download}
      onRetry={retry}
      where={where}
      other={ready?.kind === 'other' ? otherText(ready.ext, locale) : undefined}
      locale={locale}
    >
      {ready?.kind === 'pages' && pages ? (
        Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
          <PdfPage key={n} pdf={pdf.pdf} n={n} locale={locale} onFail={onFail} />
        ))
      ) : ready?.kind === 'image' && ready.url ? (
        // biome-ignore lint/performance/noImgElement: a stored image read in the browser, a blob address
        <img
          src={ready.url}
          alt={doc.title}
          onLoad={(event) =>
            setImage({
              w: event.currentTarget.naturalWidth,
              h: event.currentTarget.naturalHeight,
            })
          }
          onError={() => setImageFailed(true)}
        />
      ) : null}
    </DocumentPanel>
  )
}

/**
 * A row of a list of documents (D2 v213, 6 b): the kit's DocumentRow, unchanged but its title,
 * which opens the document in the viewer (`DocumentOpen`), and its download button, which saves
 * the file and leaves the page as it is. In a `DocumentShelf` holding its `href`.
 */
export function DocumentLine({
  href,
  title,
  type,
  meta,
  status,
  fresh,
  downloadLabel,
  locale,
}: {
  href: string
  title: string
  type: string
  meta: ReactNode
  status?: ReactNode
  fresh?: boolean
  downloadLabel?: string
  locale: Locale
}) {
  return (
    <DocumentRow
      title={title}
      type={type}
      meta={meta}
      status={status}
      fresh={fresh}
      href={href}
      linkAs={DocumentOpen}
      downloadLabel={downloadLabel}
      onDownload={() => window.location.assign(href)}
      locale={locale}
    />
  )
}

/** Whether a click is the reader's plain click, not one that asks the browser for a tab. */
const plain = (event: MouseEvent) =>
  event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey

/** The document a link names: its `data-title`, else its accessible name, else its text. */
const documentOf = (link: HTMLAnchorElement): ShelfDocument => ({
  href: link.getAttribute('href') ?? '',
  title:
    link.dataset.title ??
    link.getAttribute('aria-label') ??
    (link.textContent ?? '').replace(/\s+/g, ' ').trim(),
  made: link.dataset.doc === 'made',
})

/**
 * The back office's pieces in the viewer (D3 BO-41-visionneuse: « La pièce reste dans
 * l'application : elle ne s'ouvre jamais dans un onglet du navigateur. »): a plain click on a
 * link whose address starts with one of `prefixes` (`/piece/`), or marked `data-doc`, opens the
 * viewer over the page; its arrows go through the links of the same list or table. A click that
 * asks for a tab, a link marked `download` and a click already handled keep the browser's way,
 * which saves the file (served as an attachment). Mounted once in the space's layout.
 */
export function DocumentLinks({
  prefixes,
  locale,
}: {
  prefixes: readonly string[]
  locale: Locale
}) {
  const [documents, setDocuments] = useState<readonly ShelfDocument[]>([])
  const [at, setAt] = useState(0)
  const [open, setOpen] = useState(false)
  const from = useRef<{ group: Element | null; link: HTMLAnchorElement } | null>(null)
  const kept = useRef(prefixes)
  kept.current = prefixes
  useEffect(() => {
    const isDocument = (link: HTMLAnchorElement) => {
      if (link.hasAttribute('download') || link.dataset.doc === 'off') return false
      if (link.dataset.doc !== undefined) return true
      const href = link.getAttribute('href') ?? ''
      return kept.current.some((prefix) => href.startsWith(prefix))
    }
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || !plain(event)) return
      const link = (event.target as Element | null)?.closest?.('a[href]')
      if (!(link instanceof HTMLAnchorElement) || !isDocument(link)) return
      // A link inside the viewer itself keeps its way; one in a dialog opens the viewer over it.
      if (link.closest('.iv-docpanel')) return
      event.preventDefault()
      const group = link.closest('ul, ol, table, [data-doc-group]')
      const links = group
        ? Array.from(group.querySelectorAll<HTMLAnchorElement>('a[href]')).filter(isDocument)
        : [link]
      const seen = new Set<string>()
      const list = links.map(documentOf).filter((d) => {
        if (!d.href || seen.has(d.href)) return false
        seen.add(d.href)
        return true
      })
      from.current = { group, link }
      setDocuments(list)
      setAt(
        Math.max(
          0,
          list.findIndex((d) => d.href === link.getAttribute('href')),
        ),
      )
      setOpen(true)
    }
    document.addEventListener('click', onClick)
    return () => document.removeEventListener('click', onClick)
  }, [])
  const shown = documents[at]
  const close = () => {
    setOpen(false)
    // The focus goes back to the link of the document shown last, once the layer has given it
    // back to the one that opened the viewer.
    const back = from.current
    const href = shown?.href
    if (!back || !href) return
    setTimeout(() => {
      const scope = back.group ?? back.link.parentElement
      const link =
        Array.from(scope?.querySelectorAll<HTMLAnchorElement>('a[href]') ?? []).find(
          (node) => node.getAttribute('href') === href,
        ) ?? back.link
      if (link.isConnected) link.focus()
    }, 0)
  }
  if (!shown) return null
  return (
    <StoredDocumentPanel
      document={shown}
      open={open}
      onClose={close}
      position={{
        n: at + 1,
        total: documents.length,
        onPrevious: at > 0 ? () => setAt(at - 1) : undefined,
        onNext: at < documents.length - 1 ? () => setAt(at + 1) : undefined,
      }}
      locale={locale}
    />
  )
}
