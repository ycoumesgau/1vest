import { type NextRequest, NextResponse } from 'next/server'

/**
 * The browser's visitor mark (guided journeys ADR, point C, accepted 7 December 2026): a random
 * 128-bit id, HttpOnly, kept 13 months, on the parent domain `1vest.app` so that the home and the
 * three portals share it; on any other host (the `vercel.app` addresses, a preview), host-only.
 * It holds nothing of the visitor and is no right: `core` reads it, from a portal's server with
 * the portals' key only, for the display filter, the caps, the progress and the mailbox of the
 * visitor's runs. The run the guide plays and the switch « Afficher les dossiers des autres
 * visiteurs » are cookies of the guide layer (G2), forwarded the same way.
 */
export const VISITOR_COOKIE = 'iv_visitor'
export const RUN_COOKIE = 'iv_journey_run'
export const OTHERS_COOKIE = 'iv_visitor_others'
/** 13 months, under the 400 days a browser keeps a cookie at most. */
export const VISITOR_MAX_AGE = 396 * 24 * 3600
/**
 * The path the browser asked for, set by the proxy on every request (a browser's own value is
 * replaced): a server component sees no URL, and the banner hides « Accueil de la démo » on the
 * home itself only (D0 v149).
 */
export const PATH_HEADER = 'x-iv-path'
const PARENT = '1vest.app'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** The domain the mark is set on: the parent domain on its hosts, none (host-only) elsewhere. */
export function markDomain(host: string | null): string | undefined {
  const name = (host ?? '').split(':')[0]?.toLowerCase() ?? ''
  return name === PARENT || name.endsWith(`.${PARENT}`) ? PARENT : undefined
}

/** A cookie's value in a `cookie` header, or null. */
function cookieOf(header: string | null, name: string): string | null {
  for (const part of (header ?? '').split(';')) {
    const [key, ...rest] = part.trim().split('=')
    if (key !== name) continue
    // A malformed value (a stray « % ») is no mark: the proxy then gives a new one.
    try {
      return decodeURIComponent(rest.join('='))
    } catch {
      return null
    }
  }
  return null
}

/** What a portal forwards to `core` of the browser: its mark, its run and its switch. */
export function visitorOf(headers: Headers): {
  visitor: string | null
  run: string | null
  others: boolean
} {
  const cookie = headers.get('cookie')
  const mark = (cookieOf(cookie, VISITOR_COOKIE) ?? '').toLowerCase()
  const run = (cookieOf(cookie, RUN_COOKIE) ?? '').toLowerCase()
  return {
    visitor: UUID.test(mark) ? mark : null,
    run: UUID.test(mark) && UUID.test(run) ? run : null,
    others: cookieOf(cookie, OTHERS_COOKIE) === '1',
  }
}

/**
 * The portals' proxy: a browser without a mark gets one, seen by this very request's server (in
 * its `cookie` header) and kept by the browser (`Set-Cookie`). A mark already there is left
 * alone: its lifetime starts at its first visit.
 */
export function visitorProxy(request: NextRequest): NextResponse {
  const headers = new Headers(request.headers)
  headers.set(PATH_HEADER, request.nextUrl.pathname)
  if (visitorOf(request.headers).visitor) return NextResponse.next({ request: { headers } })
  const mark = crypto.randomUUID()
  const cookie = headers.get('cookie')
  headers.set('cookie', `${cookie ? `${cookie}; ` : ''}${VISITOR_COOKIE}=${mark}`)
  const response = NextResponse.next({ request: { headers } })
  response.cookies.set(VISITOR_COOKIE, mark, {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/',
    maxAge: VISITOR_MAX_AGE,
    domain: markDomain(request.headers.get('host')),
  })
  return response
}
