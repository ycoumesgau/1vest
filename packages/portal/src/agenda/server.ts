import { headers } from 'next/headers'
import { callCore, portalUrls } from '../core'
import { caller, callerOf } from '../session'
import { deviceOf, FEED_PATH, type FeedAudience, webcalOf } from './addresses'

/** The page of a QR code's address that leads nowhere, in each portal. */
export const CODE_GONE_PATH = `${FEED_PATH}/code`

/**
 * « Ajouter à mon agenda »: the two addresses a portal serves without a session (calendar feed
 * ADR, `docs/adr/2026-12-02-calendar-feed.md`). Each app's `route.ts` exports what
 * `agendaRoutes(audience)` returns:
 * - `/flux-agenda/{token}.ics`, the address a calendar subscribes to and reads every few hours;
 * - `/flux-agenda/code/{token}`, the QR code's address, which a phone opens once.
 *
 * The tokens travel to `core` in the `x-feed-token` header, never in its path, so that `core`'s
 * logs never hold them; the portal's host logs this address (the ADR says so). The visitor's
 * address goes with them, for `core`'s limits. Neither answer is cached, indexed, or sent on in a
 * `Referer`.
 */

/** A feed's token as `core` makes it: its nonce, then its HMAC, in base64url. */
const FEED_TOKEN = /^[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}$/
/** A QR link's token: 32 random bytes in base64url. */
const LINK_TOKEN = /^[A-Za-z0-9_-]{43}$/

const PRIVATE = {
  'cache-control': 'private, no-store',
  'x-robots-tag': 'noindex',
  'referrer-policy': 'no-referrer',
}
const nothing = () => new Response(null, { status: 404, headers: PRIVATE })
/**
 * The QR code's address that leads nowhere: to the portal's page saying so, with its 404 (D1 v246
 * `MAgendaCodeIntrouvable`), the same for every case. The token never goes with it.
 */
const gone = () =>
  new Response(null, { status: 303, headers: { ...PRIVATE, location: CODE_GONE_PATH } })

export function agendaRoutes(
  audience: FeedAudience,
  env: Record<string, string | undefined> = process.env,
) {
  return {
    /** The calendar file, read with the person's rights of now; anything else, 404. */
    async file(request: Request, { params }: { params: Promise<{ file: string }> }) {
      // One address per feed: the token and its `.ics`, nothing else.
      const name = (await params).file
      const token = name.endsWith('.ics') ? name.slice(0, -'.ics'.length) : ''
      if (!FEED_TOKEN.test(token)) return nothing()
      const answer = await callCore(
        'calendar-feed',
        {
          ip: callerOf(request).ip,
          // The portal that asks: `core` serves it its own audience's feeds only.
          headers: { 'x-feed-token': token, 'x-feed-audience': audience },
        },
        env,
      ).catch(() => null)
      // `core` out of reach: the same private 404 as any refusal, never the framework's 500.
      if (!answer) return nothing()
      if (answer.status === 429)
        return new Response(null, { status: 429, headers: { ...PRIVATE, 'retry-after': '3600' } })
      // A feed of the other audience is not this portal's to serve.
      if (answer.status !== 200 || answer.headers.get('x-feed-audience') !== audience)
        return nothing()
      return new Response(await answer.text(), {
        status: 200,
        headers: {
          ...PRIVATE,
          'content-type': 'text/calendar; charset=utf-8',
          'content-disposition': 'inline; filename="onevest.ics"',
        },
      })
    },

    /**
     * A `HEAD` (a link checker, a scanner) neither reads the feed, counted against its limits,
     * nor spends the QR code's one use: Next would answer it by `GET`.
     */
    head() {
      return new Response(null, { status: 405, headers: { ...PRIVATE, allow: 'GET' } })
    },

    /**
     * The QR code scanned: its link is spent once, and the phone is sent to `webcal://`, which
     * its calendar offers to subscribe to. A link used, replaced, expired or unknown: the page
     * that says so.
     */
    async code(request: Request, { params }: { params: Promise<{ token: string }> }) {
      const token = (await params).token
      if (!LINK_TOKEN.test(token)) return gone()
      const answer = await callCore(
        'calendar-feed/link',
        { method: 'POST', ip: callerOf(request).ip, headers: { 'x-feed-token': token } },
        env,
      ).catch(() => null)
      if (answer?.status !== 200) return gone()
      const spent = (await answer.json().catch(() => null)) as {
        token?: string
        audience?: string
      } | null
      const base =
        spent?.audience === 'partner' || spent?.audience === 'investor'
          ? portalUrls(env)[spent.audience]
          : ''
      if (!spent?.token || !FEED_TOKEN.test(spent.token) || !base) return gone()
      return new Response(null, {
        status: 302,
        headers: { ...PRIVATE, location: webcalOf(base, spent.token) },
      })
    },
  }
}

/** A link's id in `core`'s path: one segment, nothing a router would read as another path. */
const LINK_ID = /^[A-Za-z0-9_-]{1,64}$/

type LinkState = 'waiting' | 'used' | 'expired' | 'replaced'

/**
 * The window's calls to `core`, with the session (calendar feed ADR): each app's server actions
 * pass them on. A refusal or a failure is null: the window says it could not answer.
 */
export function agendaCalls(audience: FeedAudience) {
  async function call<T>(
    path: string,
    options: { method?: 'GET' | 'POST'; query?: Record<string, string> } = {},
  ): Promise<T | null> {
    const answer = await callCore(`${audience}/calendar/feed${path}`, {
      ...(await caller()),
      ...options,
    })
    if (answer.status !== 200 && answer.status !== 201) return null
    return (await answer.json().catch(() => null)) as T | null
  }
  const tokenOf = (made: { token?: unknown } | null) =>
    typeof made?.token === 'string' && FEED_TOKEN.test(made.token) ? { token: made.token } : null
  return {
    /** The live feed, made at the first opening. */
    async open() {
      return tokenOf(await call<{ token?: unknown }>('', { method: 'POST' }))
    },
    /** « Ce que votre agenda affichera », in the page's language. */
    async preview(locale: 'fr' | 'en') {
      return call<{
        entries: { date: string; title: string; detail: string }[]
        more: string[]
      }>('/preview', { query: { locale: locale === 'en' ? 'en' : 'fr' } })
    },
    /** « Régénérer le lien »: the old address ends. */
    async renew() {
      return tokenOf(await call<{ token?: unknown }>('/renew', { method: 'POST' }))
    },
    /**
     * The QR code's link, ten minutes and once. Its end goes with it: the window says it ran out
     * even when `core` no longer answers.
     */
    async link() {
      const made = await call<{ id?: unknown; token?: unknown; expiresAt?: unknown }>('/links', {
        method: 'POST',
      })
      const expiresAt =
        typeof made?.expiresAt === 'string' ? Date.parse(made.expiresAt) : Number.NaN
      return typeof made?.id === 'string' &&
        LINK_ID.test(made.id) &&
        typeof made.token === 'string' &&
        LINK_TOKEN.test(made.token) &&
        Number.isFinite(expiresAt)
        ? { id: made.id, token: made.token, expiresAt: new Date(expiresAt).toISOString() }
        : null
    },
    /** Whether the phone opened the code; an id the browser altered names no link. */
    async linkState(id: unknown): Promise<LinkState | null> {
      if (typeof id !== 'string' || !LINK_ID.test(id)) return null
      return (await call<{ state?: LinkState }>(`/links/${id}`))?.state ?? null
    },
  }
}

/** Where the window's addresses start (the portal's configured address) and the device it serves. */
export async function agendaPlace(
  audience: FeedAudience,
  env: Record<string, string | undefined> = process.env,
) {
  return {
    base: portalUrls(env)[audience],
    device: deviceOf((await headers()).get('user-agent')),
  }
}

export { FEED_PATH }
