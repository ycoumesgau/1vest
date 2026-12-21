import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RESET_COOKIE, resetRoutes } from './reset-routes'

/**
 * The resets announced ten seconds ahead, as a portal's page asks them (D0 v159; owner,
 * 15 December 2026): the token that cancels or runs a reset stays in a cookie of the browser that
 * announced it, never in the page; a POST from another site's page reaches nothing.
 */
const SITE = 'https://investor.1vest.app'
const ID = '0a1b2c3d-0000-4000-8000-0000000000r1'
const TOKEN = 't'.repeat(43)
const MARK = '0a1b2c3d-0000-4000-8000-0000000000aa'

type Answer = { status: number; body?: unknown }
let answers: Answer[] = []
let calls: { url: string; method: string; body: unknown; headers: Record<string, string> }[] = []

beforeEach(() => {
  vi.stubEnv('CORE_URL', 'https://core.example.test')
  vi.stubEnv('PORTAL_KEY', 'portal-key-of-the-test')
  answers = []
  calls = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({
        url,
        method: init.method ?? 'GET',
        body: init.body ? JSON.parse(String(init.body)) : undefined,
        headers: init.headers as Record<string, string>,
      })
      const next = answers.shift() ?? { status: 500 }
      return new Response(next.body === undefined ? '' : JSON.stringify(next.body), {
        status: next.status,
      })
    }),
  )
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

const ask = (
  path: string,
  init: { method?: string; cookie?: string; origin?: string; body?: unknown } = {},
) =>
  new Request(`${SITE}${path}`, {
    method: init.method ?? 'GET',
    headers: {
      cookie: [`iv_visitor=${MARK}`, init.cookie].filter(Boolean).join('; '),
      ...(init.origin === undefined
        ? { origin: SITE }
        : init.origin
          ? { origin: init.origin }
          : {}),
      'content-type': 'application/json',
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  })
const resetCookie = (response: Response) =>
  response.headers.getSetCookie().find((c) => c.startsWith(`${RESET_COOKIE}=`))
const held = `${RESET_COOKIE}=${ID}.${TOKEN}`

describe('a reset announced from a played journey’s card', () => {
  it('keeps its token in a cookie of this browser, never in the page', async () => {
    answers.push({
      status: 201,
      body: { id: ID, token: TOKEN, runAt: '2026-12-15T09:00:10Z', seconds: 10 },
    })
    const sent = await resetRoutes().card.POST(
      ask('/parcours/remise/demande', { method: 'POST', body: {} }),
    )
    expect(sent.status).toBe(201)
    const body = (await sent.json()) as Record<string, unknown>
    expect([body.seconds, body.runAt, 'token' in body, 'id' in body]).toEqual([
      10,
      '2026-12-15T09:00:10Z',
      false,
      false,
    ])
    const cookie = resetCookie(sent) ?? ''
    expect(cookie.startsWith(`${held};`)).toBe(true)
    expect(/Path=\/parcours/.test(cookie) && /HttpOnly/i.test(cookie)).toBe(true)
    expect(/Max-Age=120/.test(cookie)).toBe(true)
    // With the browser's mark, as the guided journeys ADR has `core` read a card.
    expect([calls[0]?.url, calls[0]?.headers['x-visitor']]).toEqual([
      'https://core.example.test/v1/demo/resets',
      MARK,
    ])
  })

  it('refuses a POST from another site’s page, before `core`', async () => {
    const routes = resetRoutes()
    const posts = [
      routes.card.POST(
        ask('/parcours/remise/demande', {
          method: 'POST',
          body: {},
          origin: 'https://evil.example',
        }),
      ),
      routes.finish(
        ask('/parcours/remise/fin', {
          method: 'POST',
          cookie: held,
          body: { action: 'run' },
          origin: 'https://evil.example',
        }),
      ),
    ]
    expect((await Promise.all(posts)).map((r) => r.status)).toEqual([403, 403])
    expect(calls).toEqual([])
  })

  it('says another reset is announced', async () => {
    answers.push({ status: 409, body: { error: 'wrong_status', current: 'pending' } })
    const sent = await resetRoutes().card.POST(
      ask('/parcours/remise/demande', { method: 'POST', body: {} }),
    )
    expect([sent.status, await sent.json(), resetCookie(sent)]).toEqual([
      409,
      { error: 'pending' },
      undefined,
    ])
  })
})

describe('« Annuler » and the run at 0', () => {
  it('cancels with the token of the cookie, then forgets it', async () => {
    answers.push({ status: 200, body: { cancelled: true } })
    const done = await resetRoutes().finish(
      ask('/parcours/remise/fin', { method: 'POST', cookie: held, body: { action: 'cancel' } }),
    )
    expect(done.status).toBe(200)
    expect([calls[0]?.url, calls[0]?.body]).toEqual([
      `https://core.example.test/v1/demo/resets/${ID}`,
      { action: 'cancel', token: TOKEN },
    ])
    expect(resetCookie(done)?.startsWith(`${RESET_COOKIE}=;`)).toBe(true)
  })

  it('waits when asked too early, and keeps the token', async () => {
    answers.push({ status: 400, body: { error: 'invalid', fields: { reset: 'too_early' } } })
    const early = await resetRoutes().finish(
      ask('/parcours/remise/fin', { method: 'POST', cookie: held, body: { action: 'run' } }),
    )
    expect([early.status, resetCookie(early)]).toEqual([425, undefined])
  })

  it('finds nothing without the cookie, nor with another action', async () => {
    const routes = resetRoutes()
    const none = await routes.finish(
      ask('/parcours/remise/fin', { method: 'POST', body: { action: 'run' } }),
    )
    const other = await routes.finish(
      ask('/parcours/remise/fin', { method: 'POST', cookie: held, body: { action: 'erase' } }),
    )
    expect([none.status, other.status, calls.length]).toEqual([404, 400, 0])
  })
})

describe('the notice every page asks', () => {
  it('is cached a second when `core` answers, and a failure is no « no notice »', async () => {
    const notice = { state: 'announced', gesture: 'demo', runAt: '2026-12-15T09:00:10Z' }
    answers.push({ status: 200, body: { notice } }, { status: 503 })
    const routes = resetRoutes()
    const read = await routes.notice(ask('/parcours/remise'))
    expect([
      read.headers.get('cache-control'),
      ((await read.json()) as { notice: unknown }).notice,
    ]).toEqual(['public, max-age=0, s-maxage=1', notice])
    // A page keeps what it showed: a failed read never reads as a reset gone (issue #1229).
    const failed = await routes.notice(ask('/parcours/remise'))
    expect([failed.status, failed.headers.get('cache-control')]).toEqual([503, 'no-store'])
  })
})
