import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { callCore } from './core'
import { callerOf } from './session'
import {
  markDomain,
  PATH_HEADER,
  VISITOR_COOKIE,
  VISITOR_MAX_AGE,
  visitorOf,
  visitorProxy,
} from './visitor'

/**
 * The browser's visitor mark (guided journeys ADR, point C): given once by the portals' proxy, on
 * the parent domain `1vest.app` only, and forwarded to `core` with the portals' key.
 */
const MARK = '0b6f8a4e-3c1d-4f2a-9e7b-5d4c3b2a1f00'
const RUN = '7d1e2f3a-4b5c-4d6e-8f70-112233445566'

describe('the mark', () => {
  it('is on the parent domain on its hosts only', () => {
    expect([
      markDomain('investor.1vest.app'),
      markDomain('1vest.app'),
      markDomain('bo.1vest.app:443'),
      markDomain('onevest-investor.vercel.app'),
      markDomain('evil-1vest.app'),
      markDomain(null),
    ]).toEqual(['1vest.app', '1vest.app', '1vest.app', undefined, undefined, undefined])
  })

  it('is given once, HttpOnly, for 13 months, and seen by the request that got it', () => {
    const first = visitorProxy(
      new NextRequest('https://partner.1vest.app/', { headers: { host: 'partner.1vest.app' } }),
    )
    const set = first.headers.getSetCookie().join('\n')
    const mark = /iv_visitor=([0-9a-f-]{36})/.exec(set)?.[1] ?? ''
    expect(visitorOf(new Headers({ cookie: `${VISITOR_COOKIE}=${mark}` })).visitor).toBe(mark)
    expect(set.toLowerCase()).toContain('domain=1vest.app')
    expect(set.toLowerCase()).toContain('httponly')
    expect(set).toContain(`Max-Age=${VISITOR_MAX_AGE}`)
    // The request goes on with the mark in its cookie header.
    expect(first.headers.get('x-middleware-request-cookie') ?? '').toContain(mark)
    const again = visitorProxy(
      new NextRequest('https://partner.1vest.app/', {
        headers: { host: 'partner.1vest.app', cookie: `${VISITOR_COOKIE}=${MARK}` },
      }),
    )
    expect(again.headers.getSetCookie()).toEqual([])
  })

  it('tells the page the path asked, over any value the browser sent', () => {
    for (const cookie of ['', `${VISITOR_COOKIE}=${MARK}`]) {
      const response = visitorProxy(
        new NextRequest('https://1vest.app/parcours/vu', {
          headers: { host: '1vest.app', cookie, [PATH_HEADER]: '/' },
        }),
      )
      expect(response.headers.get(`x-middleware-request-${PATH_HEADER}`)).toBe('/parcours/vu')
    }
  })

  it('keeps a run only beside a mark, and only ids', () => {
    expect(
      visitorOf(new Headers({ cookie: `iv_journey_run=${RUN}; iv_visitor_others=1` })),
    ).toEqual({ visitor: null, run: null, others: true })
    expect(visitorOf(new Headers({ cookie: `iv_visitor=${MARK}; iv_journey_run=../x` }))).toEqual({
      visitor: MARK,
      run: null,
      others: false,
    })
    // A malformed value set by anyone on the parent domain is no mark, and no error.
    expect(
      visitorOf(new Headers({ cookie: `iv_visitor=%E0%A4%A; iv_journey_run=${RUN}` })),
    ).toEqual({ visitor: null, run: null, others: false })
  })
})

describe('what a portal forwards to core', () => {
  let sent: Headers = new Headers()
  beforeEach(() => {
    vi.stubEnv('CORE_URL', 'http://core.test')
    vi.stubEnv('PORTAL_KEY', 'k'.repeat(40))
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      sent = new Headers(init.headers)
      return new Response('{}')
    })
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('names the mark, the run and the switch, and a call cannot name them itself', async () => {
    const caller = callerOf({
      headers: new Headers({
        cookie: `iv_visitor=${MARK}; iv_journey_run=${RUN}; iv_visitor_others=1`,
      }),
    })
    await callCore('investor/me', {
      ...caller,
      headers: { 'x-visitor': 'forged', 'x-journey-run': 'forged' },
    })
    expect([
      sent.get('x-visitor'),
      sent.get('x-journey-run'),
      sent.get('x-visitor-others'),
    ]).toEqual([MARK, RUN, '1'])
    await callCore('investor/me', { headers: { 'x-visitor': 'forged' } })
    expect(sent.get('x-visitor')).toBeNull()
  })
})
