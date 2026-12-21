// @vitest-environment node
// The portal's relay of the video call's opening (#395): a Request as Node builds it (happy-dom
// drops `Origin`), `core` faked.
import { describe, expect, it } from 'vitest'
import type { CallOptions } from '../../core'
import { videoSessionRoute } from '../relay'

const PORTAL = 'https://investor.example.test'
const ID = '0b6f2c4e-1d2a-4c3b-9e8f-7a6b5c4d3e2f'
const OPENED = {
  url: 'wss://claire.example.livekit.cloud',
  token: 'room-token',
  room: 'video-abc',
  conversationId: ID,
  endsAt: '2026-12-05T10:05:00.000Z',
}

function fake(answer: () => Response | Promise<Response>) {
  const seen: { path: string; options: CallOptions }[] = []
  const call = (async (path: string, options: CallOptions = {}) => {
    seen.push({ path, options })
    return answer()
  }) as never
  return { seen, route: videoSessionRoute(call) }
}

const request = (body: unknown, init: { origin?: string | null; cookie?: string | null } = {}) =>
  new Request(`${PORTAL}/assistante/video/session`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(init.cookie === null ? {} : { cookie: `iv_session=${init.cookie ?? 'tok'}` }),
      ...(init.origin === null ? {} : { origin: init.origin ?? PORTAL }),
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })

describe('the opening of a video call', () => {
  it('asks core for the room with the caller’s session, in the conversation named', async () => {
    const f = fake(() => Response.json(OPENED, { status: 201 }))
    const answer = await f.route.POST(request({ conversationId: ID, locale: 'fr' }))
    expect(answer.status).toBe(201)
    expect(await answer.json()).toEqual(OPENED)
    expect(answer.headers.get('cache-control')).toBe('private, no-store')
    expect(f.seen).toHaveLength(1)
    expect(f.seen[0]?.path).toBe('investor/assistant/video-sessions')
    expect(f.seen[0]?.options.method).toBe('POST')
    expect(f.seen[0]?.options.body).toEqual({ locale: 'fr', conversationId: ID })
    expect(JSON.stringify(f.seen[0]?.options)).toContain('tok')
    // A room that does not open in time is a failure, not a page left connecting.
    expect(f.seen[0]?.options.signal instanceof AbortSignal).toBe(true)
  })

  it('asks for a new conversation when none is named', async () => {
    const f = fake(() => Response.json(OPENED, { status: 201 }))
    await f.route.POST(request({ locale: 'en' }))
    expect(f.seen[0]?.options.body).toEqual({ locale: 'en' })
  })

  it('relays core’s refusals as they came: the day’s cap, the service off', async () => {
    const capped = fake(() =>
      Response.json({ error: 'daily_cap', feature: 'video_sessions' }, { status: 429 }),
    )
    const answer = await capped.route.POST(request({ locale: 'fr' }))
    expect(answer.status).toBe(429)
    expect(await answer.json()).toEqual({ error: 'daily_cap', feature: 'video_sessions' })
    const off = fake(() => Response.json({ error: 'video_unavailable' }, { status: 503 }))
    expect((await off.route.POST(request({ locale: 'fr' }))).status).toBe(503)
    const down = fake(() => Promise.reject(new TypeError('fetch failed')))
    const failed = await down.route.POST(request({ locale: 'fr' }))
    expect(failed.status).toBe(502)
  })

  it('refuses another page, no session, and a malformed body, asking nothing of core', async () => {
    const f = fake(() => Response.json(OPENED, { status: 201 }))
    const cases: [Request, number][] = [
      [request({ locale: 'fr' }, { origin: 'https://elsewhere.test' }), 403],
      [request({ locale: 'fr' }, { origin: null }), 403],
      [request({ locale: 'fr' }, { cookie: null }), 401],
      [request({ locale: 'de' }), 400],
      [request({}), 400],
      [request({ locale: 'fr', conversationId: 'abc' }), 400],
      [request({ locale: 'fr', conversationId: `${ID}/../me` }), 400],
      [request({ locale: 'fr', conversationId: 7 }), 400],
      [request('['), 400],
      [request('{'), 400],
    ]
    for (const [r, status] of cases) expect((await f.route.POST(r)).status).toBe(status)
    expect(f.seen).toHaveLength(0)
  })
})
