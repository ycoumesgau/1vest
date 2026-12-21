import { NextResponse } from 'next/server'
import { callCore } from '../core'
import { fromForm } from '../routes'
import { callerOf, cookieOptions, SESSION_COOKIE } from '../session'

/**
 * The resets announced ten seconds ahead (D0 v159 `DemoReset`), as a portal's page asks them:
 * each app's `route.ts` under `/parcours/remise` exports what `resetRoutes()` returns.
 *
 * - `notice`: what every open page shows, the same for everyone; cached a second, so that the
 *   pages that ask every few seconds make few calls to `core`.
 * - `card`: « Remettre la démo à zéro et rejouer » on a played journey's card: GET, the people
 *   active; POST, the soft reset announced. Its token stays in a cookie of this browser on this
 *   application (`RESET_COOKIE`), never in the page.
 * - `finish`: `{ action: 'cancel' | 'run' }` on the reset this browser announced.
 *
 * They call `core` with the browser's mark (guided journeys ADR); a POST from another site's page
 * is refused (`fromForm`).
 */
export const RESET_PATHS = {
  notice: '/parcours/remise',
  card: '/parcours/remise/demande',
  finish: '/parcours/remise/fin',
} as const

/** The reset this browser announced, `{id}.{token}`: two minutes at most, under `/parcours`. */
export const RESET_COOKIE = 'iv_reset'
const RESET_MAX_AGE = 120

const answer = (status: number, body: unknown, cache = 'no-store') =>
  NextResponse.json(body, { status, headers: { 'cache-control': cache } })

async function call(
  path: string,
  request: Request,
  method: 'GET' | 'POST',
  body?: unknown,
  token: string | null = null,
) {
  try {
    const response = await callCore(path, { ...callerOf(request, token), method, body })
    const text = await response.text()
    return {
      status: response.status,
      body: (text ? JSON.parse(text) : null) as Record<string, unknown> | null,
    }
  } catch {
    return { status: 502, body: null }
  }
}

const cookieOf = (request: Request, name: string) =>
  request.headers
    .get('cookie')
    ?.split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${name}=`))
    ?.slice(name.length + 1) ?? null

function held(request: Request): { id: string; token: string } | null {
  const raw = cookieOf(request, RESET_COOKIE)
  const [id, token] = decodeURIComponent(raw ?? '').split('.')
  return id && token ? { id, token } : null
}

const cookie = (maxAge: number) => ({ ...cookieOptions(maxAge), path: '/parcours' })

export function resetRoutes() {
  return {
    /**
     * `{ notice, now }`: the reset announced, running, just cancelled or just done, and the
     * server's time. A failed read is 503, never « no notice »: a page keeps what it showed.
     */
    async notice(request: Request) {
      const read = await call('demo/resets/notice', request, 'GET')
      if (read.status !== 200) return answer(503, { error: 'unavailable' })
      return answer(
        200,
        { notice: read.body?.notice ?? null, now: new Date().toISOString() },
        'public, max-age=0, s-maxage=1',
      )
    },
    card: {
      /** The people active, before « Remettre à zéro »: `{ active }`, or 404. */
      async GET(request: Request) {
        // With the browser's session, if signed in: the asker is not one of the people active.
        const read = await call(
          'demo/resets',
          request,
          'GET',
          undefined,
          cookieOf(request, SESSION_COOKIE),
        )
        if (read.status !== 200 || !read.body) return answer(404, { error: 'not_found' })
        const active = read.body.active as { people?: unknown; inJourney?: unknown } | undefined
        return answer(200, {
          active: {
            people: Number(active?.people) || 0,
            inJourney: Number(active?.inJourney) || 0,
          },
        })
      },
      /** Confirmed: `{ seconds, runAt, now }`; 409 while another reset is announced. */
      async POST(request: Request) {
        if (!fromForm(request)) return answer(403, { error: 'forbidden' })
        const sent = await call('demo/resets', request, 'POST', {})
        if (sent.status !== 201 || !sent.body) {
          const status = sent.status === 409 ? 409 : sent.status === 404 ? 404 : 502
          return answer(status, { error: status === 409 ? 'pending' : 'failed' })
        }
        const { id, token, runAt, seconds } = sent.body as {
          id: string
          token: string
          runAt: string
          seconds: number
        }
        const response = answer(201, { seconds, runAt, now: new Date().toISOString() })
        response.cookies.set(RESET_COOKIE, `${id}.${token}`, cookie(RESET_MAX_AGE))
        return response
      },
    },
    /** `{ action: 'cancel' | 'run' }`: 200 once done; 425 `too_early` before its time. */
    async finish(request: Request) {
      if (!fromForm(request)) return answer(403, { error: 'forbidden' })
      let action: unknown
      try {
        action = ((await request.json()) as { action?: unknown }).action
      } catch {
        action = undefined
      }
      if (action !== 'cancel' && action !== 'run') return answer(400, { error: 'invalid' })
      const mine = held(request)
      if (!mine) return answer(404, { error: 'not_found' })
      const done = await call(`demo/resets/${encodeURIComponent(mine.id)}`, request, 'POST', {
        action,
        token: mine.token,
      })
      const fields = done.body?.fields as Record<string, string> | undefined
      if (done.status === 400 && fields?.reset === 'too_early')
        return answer(425, { error: 'too_early' })
      const ok = done.status >= 200 && done.status < 300
      const response = answer(ok ? 200 : done.status === 409 ? 409 : 502, {
        ok,
        ...(ok ? {} : { error: done.body?.error ?? 'failed' }),
      })
      // Done, cancelled or refused for good: the token is of no more use.
      if (ok || done.status === 409 || done.status === 404)
        response.cookies.set(RESET_COOKIE, '', cookie(0))
      return response
    },
  }
}
