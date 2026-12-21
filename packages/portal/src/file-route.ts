/**
 * A stored document's bytes from the portal's own origin (D2 v213 PAR-visionneuse, D3
 * BO-41-visionneuse): `core` checks the session's right to read it and logs the read, then gives
 * an address of a few minutes, which the portal reads and passes on. Always an attachment: the
 * viewer reads it with `fetch`, « Télécharger » saves it and the page stays; nothing the store
 * holds ever opens as a page of the portal. Only a PDF, a JPEG or a PNG keeps its type; anything
 * else is bytes to save.
 */

/** What `core` answers for `GET documents/{id}`. */
export type StoredLink = {
  url?: string
  title?: string
  mimeType?: string
  pageCount?: number | null
  fileName?: string | null
}

/** A store whose answer has not begun by then is a 502, not a function held to its limit. */
const STORE_TIMEOUT_MS = 30_000

const SHOWN: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
}

/** Half of a character, alone: `encodeURIComponent` throws on it. */
const LONE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g

/** The first `n` characters, never half of one (an emoji cut in two cannot be encoded). */
const cut = (text: string, n: number) => Array.from(text).slice(0, n).join('')

/** The name the file is saved under: its own (the back office's), else its title and type. */
export function attachmentName(link: StoredLink): string {
  const own = link.fileName?.trim()
  if (own) return cut(own.replace(/[\\/\r\n"]/g, '-'), 180)
  const base = (link.title ?? 'document')
    .replace(/[\\/:*?"<>|\r\n]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
  const ext = SHOWN[link.mimeType ?? ''] ?? ''
  return `${cut(base, 160) || 'document'}${ext ? `.${ext}` : ''}`
}

/** `attachment`, with an ASCII name and the UTF-8 one (RFC 6266). */
export function disposition(name: string): string {
  const ascii = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7e]/g, '_')
    .replace(/["\\%]/g, '_')
  // A lone surrogate (from any source) would make `encodeURIComponent` throw.
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name.replace(LONE, '\uFFFD'))}`
}

/**
 * The file `core` answered for, passed on; a refusal is a 404 (no oracle between « not yours »
 * and « not there »), a failure of `core` or of the store a 502.
 */
export async function passStored(
  answer: { status: number; body: StoredLink },
  fetchFile: typeof fetch = fetch,
): Promise<Response> {
  if (answer.status >= 500) return new Response(null, { status: 502 })
  // Signed out: said as such, for the route to send to the sign-in.
  if (answer.status === 401) return new Response(null, { status: 401 })
  const link = answer.body
  if (answer.status !== 200 || !link.url) return new Response(null, { status: 404 })
  // The limit is on the store's answer, not on the transfer, which may be long on a slow line.
  const ask = new AbortController()
  const late = setTimeout(() => ask.abort(), STORE_TIMEOUT_MS)
  const file = await fetchFile(link.url, { cache: 'no-store', signal: ask.signal }).catch(
    () => null,
  )
  clearTimeout(late)
  if (!file?.ok || !file.body) return new Response(null, { status: 502 })
  const type =
    link.mimeType && Object.hasOwn(SHOWN, link.mimeType)
      ? link.mimeType
      : 'application/octet-stream'
  const headers = new Headers({
    'content-type': type,
    'content-disposition': disposition(attachmentName(link)),
    'cache-control': 'private, no-store',
    // Served as what it is, never sniffed into a page, and sandboxed should it be opened.
    'x-content-type-options': 'nosniff',
    'content-security-policy': "sandbox; default-src 'none'",
  })
  const length = file.headers.get('content-length')
  if (length) headers.set('content-length', length)
  if (link.pageCount) headers.set('x-document-pages', String(link.pageCount))
  return new Response(file.body, { headers })
}

/**
 * Where a download that failed goes back to: the page of the same portal it was asked from (its
 * `Referer`), else the portal's home; never a file's own address.
 */
export function backTo(request: Request): string {
  const here = new URL(request.url)
  const from = request.headers.get('referer')
  if (!from) return '/'
  try {
    const page = new URL(from)
    if (page.origin !== here.origin || /^\/(piece|telecharger)\//.test(page.pathname)) return '/'
    return `${page.pathname}${page.search}`
  } catch {
    return '/'
  }
}
