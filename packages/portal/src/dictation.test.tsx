import type { ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { VoxtralDictation } from './dictation/provider'
import { authRoutes, DICTATION_PATH } from './routes'
import { JourneyLayout, SpaceLayout } from './server'

// The dictation in the portals (dictation ADR): the shell gives every TextArea the Voxtral engine
// once `core` offers it, and the portal's route relays a phrase with the session.
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (name === 'iv_session' ? { value: 'tok' } : undefined),
  }),
  headers: async () => new Headers(),
}))

const PORTAL = 'https://investor.example.test'
const me = {
  user: {
    id: 'u1',
    displayName: 'Camille Vasseur',
    locale: 'fr',
    audience: 'investor',
    noticeAcceptedAt: '2026-11-29T09:00:00.000Z',
  },
  grants: [],
  firms: [],
  staffRoles: [],
}
type Call = { url: string; init: RequestInit }
let calls: Call[] = []
let dictation: unknown = { offered: true, longestSeconds: 90 }
beforeEach(() => {
  calls = []
  vi.stubEnv('CORE_URL', 'http://core.test')
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    if (url.endsWith('/v1/investor/me')) return Response.json(me)
    if (url.endsWith('/v1/investor/dictation') && init.method === 'POST') {
      return Response.json({ text: 'Bonjour', model: 'x' })
    }
    if (url.endsWith('/v1/investor/dictation')) return Response.json(dictation)
    if (url.endsWith('/v1/investor/counts')) return Response.json({ sections: {}, unread: 0 })
    return Response.json({})
  })
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

const layout = async () =>
  (await SpaceLayout({ audience: 'investor', children: null })) as ReactElement<{
    offered: boolean
    longestSeconds: number
    url: string
  }>

describe('the dictation in a portal', () => {
  it('gives the space the engine as core offers it, posting to the portal’s own route', async () => {
    const shell = await layout()
    expect(shell.type).toBe(VoxtralDictation)
    expect(shell.props).toMatchObject({ offered: true, longestSeconds: 90, url: DICTATION_PATH })
    const asked = calls.find((c) => c.url === 'http://core.test/v1/investor/dictation')
    expect(new Headers(asked?.init.headers).get('authorization')).toBe('Bearer tok')
  })

  it('gives a journey’s steps the same engine (INV-52’s message, INV-53’s detail)', async () => {
    const shell = (await JourneyLayout({ audience: 'investor', children: null })) as ReactElement<{
      offered: boolean
      longestSeconds: number
      url: string
    }>
    expect(shell.type).toBe(VoxtralDictation)
    expect(shell.props).toMatchObject({ offered: true, longestSeconds: 90, url: DICTATION_PATH })
  })

  it('offers none when core does not, or does not answer', async () => {
    dictation = { offered: false, longestSeconds: 120 }
    expect((await layout()).props.offered).toBe(false)
    vi.stubGlobal('fetch', async (url: string) =>
      url.endsWith('/me') ? Response.json(me) : new Response('', { status: 502 }),
    )
    expect((await layout()).props).toMatchObject({ offered: false, longestSeconds: 120 })
  })

  it('offers none in a journey when core does not, or does not answer', async () => {
    const journey = async () =>
      (await JourneyLayout({ audience: 'investor', children: null })) as ReactElement<{
        offered: boolean
        longestSeconds: number
      }>
    dictation = { offered: false, longestSeconds: 120 }
    expect((await journey()).props.offered).toBe(false)
    vi.stubGlobal('fetch', async (url: string) =>
      url.endsWith('/me') ? Response.json(me) : new Response('', { status: 502 }),
    )
    expect((await journey()).props).toMatchObject({ offered: false, longestSeconds: 120 })
  })

  const phrase = (cookie: string | null) =>
    new Request(`${PORTAL}${DICTATION_PATH}`, {
      method: 'POST',
      headers: {
        'content-type': 'audio/wav',
        origin: PORTAL,
        ...(cookie ? { cookie } : {}),
      },
      body: new Uint8Array([1, 2, 3]),
    })

  it('relays a phrase to core with the session, as WAV, and answers the words only', async () => {
    const response = await authRoutes('investor').dictation(phrase('iv_session=tok'))
    expect(await response.json()).toEqual({ text: 'Bonjour' })
    const [call] = calls
    expect(call?.url).toBe('http://core.test/v1/investor/dictation')
    expect(call?.init.method).toBe('POST')
    const headers = new Headers(call?.init.headers)
    expect(headers.get('authorization')).toBe('Bearer tok')
    expect(headers.get('content-type')).toBe('audio/wav')
    expect(new Uint8Array(call?.init.body as ArrayBuffer)).toEqual(new Uint8Array([1, 2, 3]))
    // The portal gives up on core when the page does.
    expect(call?.init.signal instanceof AbortSignal).toBe(true)
  })

  it('answers 401 without a session, and calls nothing', async () => {
    const response = await authRoutes('investor').dictation(phrase(null))
    expect(response.status).toBe(401)
    expect(calls).toHaveLength(0)
  })

  it('is served at the same path by the three portals, each relaying to its own audience', async () => {
    const routes = await Promise.all([
      import('../../../apps/investor/src/app/auth/dictee/route'),
      import('../../../apps/partner/src/app/auth/dictee/route'),
      import('../../../apps/backoffice/src/app/auth/dictee/route'),
    ])
    for (const route of routes) await route.POST(phrase('iv_session=tok'))
    expect(calls.map((c) => c.url)).toEqual([
      'http://core.test/v1/investor/dictation',
      'http://core.test/v1/partner/dictation',
      'http://core.test/v1/backoffice/dictation',
    ])
    expect(DICTATION_PATH).toBe('/auth/dictee')
  })
})
