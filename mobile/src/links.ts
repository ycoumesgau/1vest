// Where an address goes (investor PRD 11.2, rules 3 and 5): the portal loads in the web view; a
// document's signed address goes to the phone's share sheet; any other https address opens in the
// phone's browser; everything else is refused. A push, a QR code or an e-mail link names a path of
// the portal, opened after the lock.

/** The app's own scheme, for links that open it (`onevest://open?path=/souscriptions`). */
export const SCHEME = 'onevest'

export type Decision = 'load' | 'share' | 'browser' | 'refuse'

const parse = (value: string) => {
  try {
    return new URL(value)
  } catch {
    return null
  }
}

/** A path of the portal (« /souscriptions/… »), never an address of another site. */
export function portalPath(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 500) return null
  // A tab or a line break is dropped by the address parser: « /\t/x » would become « //x ».
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what it refuses
  if (/[\u0000-\u001f\u007f\\]/.test(value)) return null
  if (!value.startsWith('/') || value.startsWith('//')) return null
  const url = parse(`https://portal.invalid${value}`)
  if (url?.host !== 'portal.invalid' || url.pathname.startsWith('//')) return null
  return `${url.pathname}${url.search}${url.hash}`
}

/** `core`'s document storage (Supabase, Paris): its project's host ends so. */
const STORAGE_HOST = /^[a-z0-9]{20}\.supabase\.co$/

/** A document's signed address as `core`'s storage issues it (300 seconds). */
const isDocument = (url: URL) =>
  STORAGE_HOST.test(url.hostname) && url.pathname.startsWith('/storage/v1/object/sign/')

/** Third parties a page of the portal frames: the fund's video player (fund facts ADR). */
export const FRAMED = ['player.vimeo.com'] as const

/**
 * The investor portal's configured address (`INVESTOR_URL`), which builds the calendar feed's
 * link; the app may load the portal at another host (`IV_PORTAL`).
 */
export const FEED_HOSTS = ['investor.1vest.app'] as const

/** A feed's token as `core` makes it: its nonce, then its HMAC, in base64url (`FEED_TOKEN`). */
const FEED_PATH = /^\/flux-agenda\/[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}\.ics$/

/**
 * A calendar subscription of « Ajouter à mon agenda » (calendar feed ADR): `webcal://` to the
 * portal's feed, which the phone hands to its calendar app (it asks before it subscribes).
 */
const isFeed = (url: URL, portal: string) =>
  url.protocol === 'webcal:' &&
  !url.username &&
  !url.password &&
  !url.port &&
  (url.hostname === new URL(portal).hostname ||
    (FEED_HOSTS as readonly string[]).includes(url.hostname)) &&
  FEED_PATH.test(url.pathname) &&
  !url.search &&
  !url.hash

/** What to do with an address the web view is about to load, or a page wants to open. */
export function decide(value: string, portal: string): Decision {
  if (value === 'about:blank' || value === 'about:srcdoc') return 'load'
  const url = parse(value)
  if (!url) return 'refuse'
  if (url.protocol === 'mailto:' || url.protocol === 'tel:') return 'browser'
  if (isFeed(url, portal)) return 'browser'
  if (url.protocol !== 'https:' || url.username || url.password) return 'refuse'
  if (url.origin === portal) return 'load'
  return isDocument(url) ? 'share' : 'browser'
}

/**
 * What to do with an address a frame inside the page is about to load: the portal and the
 * players it frames load there; anything else is refused, never opened elsewhere (a frame is not
 * the person's gesture).
 */
export function decideFrame(value: string, portal: string): 'load' | 'refuse' {
  if (value === 'about:blank' || value === 'about:srcdoc') return 'load'
  const url = parse(value)
  if (url?.protocol !== 'https:' || url.username || url.password) return 'refuse'
  return url.origin === portal || (FRAMED as readonly string[]).includes(url.host)
    ? 'load'
    : 'refuse'
}

/** Whether the top frame shows the portal's sign-in page (`/connexion`, INV-01, and its code). */
export function atSignIn(value: string | null | undefined, portal: string): boolean {
  const url = value ? parse(value) : null
  if (!url || url.origin !== portal) return false
  return url.pathname === '/connexion' || url.pathname.startsWith('/connexion/')
}

/** The portal path a link to the app names: its own scheme, or an address of the portal. */
export function linkedPath(value: string | null | undefined, portal: string): string | null {
  if (!value) return null
  const url = parse(value)
  if (!url) return null
  if (url.protocol === `${SCHEME}:`) return portalPath(url.searchParams.get('path'))
  if (url.protocol === 'https:' && url.origin === portal)
    return portalPath(`${url.pathname}${url.search}${url.hash}`)
  return null
}
