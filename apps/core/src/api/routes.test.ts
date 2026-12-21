import { readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { clientIp, fromPortal } from './context'

/**
 * The domain API's anonymous routes, as the auth ADR names them: health, request a code, verify
 * a code (or its link), read the invitation a link names (INV-03's landing), and the demo
 * profiles, the replaced interface texts, the lowest app version and the app's store links,
 * which answer a portal's server only; and the phone's capture page of MOB-06, through the investor portal's server
 * (`2026-12-01-capture-links.md`); and a subscribed calendar's feed and the QR code of
 * « Ajouter à mon agenda », through a portal's server (`2026-12-02-calendar-feed.md`); and the
 * model of the distribution agreement PAR-03 shows before any account exists, a portal's server
 * only (#575); and the message of « Aide à la connexion », to the demo mailbox only (#1242).
 */
const NAMED_ANONYMOUS = [
  'GET /v1/health',
  'GET /v1/invitations/[token]',
  'POST /v1/auth/[audience]/code',
  'POST /v1/auth/[audience]/session',
  // « Aide à la connexion »'s message, to the demo mailbox only, under its caps (#1242).
  'POST /v1/auth/[audience]/help',
  'GET /v1/auth/[audience]/profiles',
  'POST /v1/auth/[audience]/profiles',
  'GET /v1/texts',
  'GET /v1/app-version',
  'GET /v1/app-links',
  'GET /v1/capture/[token]',
  'POST /v1/capture/[token]/uploads',
  'POST /v1/capture/[token]/document',
  'POST /v1/capture/[token]/done',
  'GET /v1/calendar-feed',
  'POST /v1/calendar-feed/link',
  'GET /v1/agreement-model',
  // The guided journeys (ADR 2026-12-07): no session, the browser's mark forwarded by a portal
  // with `PORTAL_KEY`; refused without both, before any database (`api/visitor.ts`).
  'GET /v1/demo/journeys',
  'GET /v1/demo/mailbox',
  'GET /v1/demo/mailbox/[id]',
  'GET /v1/demo/runs',
  'POST /v1/demo/runs',
  'GET /v1/demo/runs/[id]',
  'PATCH /v1/demo/runs/[id]',
  'GET /v1/demo/runs/[id]/pieces/[kind]',
  'POST /v1/demo/runs/[id]/share',
  'POST /v1/demo/runs/join',
  'GET /v1/demo/progress',
  'POST /v1/demo/progress/video',
  'GET /v1/demo/resets',
  'POST /v1/demo/resets',
  'POST /v1/demo/resets/[id]',
  'GET /v1/demo/resets/notice',
].sort()

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const
const root = path.join(import.meta.dirname, '../app/v1')

function routeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) return routeFiles(full)
    return name === 'route.ts' ? [full] : []
  })
}

const routes = await Promise.all(
  routeFiles(root).map(async (file) => {
    const route = `/v1/${path.relative(root, path.dirname(file)).split(path.sep).join('/')}`
    const module = (await import(file)) as Record<string, unknown>
    return { route, module }
  }),
)

const context = { params: Promise.resolve({ audience: 'investor' }) }

describe('domain API access', () => {
  it('finds the routes', () => {
    expect(routes.length).toBeGreaterThanOrEqual(4)
  })

  it('opens to an anonymous caller exactly the named list', () => {
    const open = routes.flatMap(({ route, module }) =>
      ((module.anonymous as string[] | undefined) ?? []).map((method) => `${method} ${route}`),
    )
    expect(open.sort()).toEqual(NAMED_ANONYMOUS)
  })

  it('declares as anonymous only methods the route has', () => {
    for (const { route, module } of routes) {
      for (const method of (module.anonymous as string[] | undefined) ?? []) {
        expect(typeof module[method], `${method} ${route}`).toBe('function')
      }
    }
  })

  it('refuses every other method to a caller without a session, before any database', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://refused.invalid:1/none')
    let checked = 0
    for (const { route, module } of routes) {
      const anonymous = (module.anonymous as string[] | undefined) ?? []
      for (const method of METHODS) {
        const handler = module[method]
        if (typeof handler !== 'function' || anonymous.includes(method)) continue
        for (const authorization of [undefined, 'Bearer short', 'Basic abc', 'Bearer vt1.a.b']) {
          const headers = authorization ? { authorization } : undefined
          const request = new Request(`http://core.test${route}`, { method, headers })
          const response = (await handler(request, context)) as Response
          expect(response.status, `${method} ${route} ${authorization ?? ''}`).toBe(401)
          checked++
        }
      }
    }
    expect(checked).toBeGreaterThanOrEqual(6)
  })
})

describe('client IP for the per-IP limit', () => {
  afterEach(() => vi.unstubAllEnvs())
  const key = 'k'.repeat(32)
  const request = (headers: Record<string, string>) =>
    new Request('http://core.test/v1/auth/investor/code', { method: 'POST', headers })

  it('believes the address a portal forwards only with the portals key', () => {
    const env = { PORTAL_KEY: key }
    const forwarded = { 'x-client-ip': '203.0.113.7', 'x-forwarded-for': '198.51.100.1' }
    expect(clientIp(request({ ...forwarded, 'x-portal-key': key }), env)).toBe('203.0.113.7')
    expect(clientIp(request({ ...forwarded, 'x-portal-key': 'wrong' }), env)).toBe('198.51.100.1')
    expect(clientIp(request(forwarded), env)).toBe('198.51.100.1')
    expect(clientIp(request({ ...forwarded, 'x-portal-key': '' }), { PORTAL_KEY: '' })).toBe(
      '198.51.100.1',
    )
    expect(clientIp(request({}), env)).toBe('unknown')
  })
})

describe('demo profiles', () => {
  afterEach(() => vi.unstubAllEnvs())
  const key = 'k'.repeat(32)
  const profiles = routes.find(({ route }) => route === '/v1/auth/[audience]/profiles')?.module
  const call = (method: 'GET' | 'POST', headers: Record<string, string>) => {
    const handler = profiles?.[method] as (r: Request, c: typeof context) => Promise<Response>
    const body = method === 'POST' ? JSON.stringify({ profile: 'client-1' }) : undefined
    return handler(
      new Request('http://core.test/v1/auth/investor/profiles', { method, headers, body }),
      context,
    )
  }

  it('answer only a portal server, and only where they are on, before any database', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://refused.invalid:1/none')
    vi.stubEnv('PORTAL_KEY', key)
    for (const method of ['GET', 'POST'] as const) {
      vi.stubEnv('DEMO_PROFILES', 'on')
      expect((await call(method, {})).status, `${method} without the key`).toBe(404)
      expect((await call(method, { 'x-portal-key': 'wrong' })).status, method).toBe(404)
      vi.stubEnv('DEMO_PROFILES', '')
      expect((await call(method, { 'x-portal-key': key })).status, `${method} off`).toBe(404)
    }
  })

  it('answer the replaced texts only to a portal server, before the CMS is read', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://refused.invalid:1/none')
    vi.stubEnv('PORTAL_KEY', key)
    const texts = routes.find((r) => r.route === '/v1/texts')?.module
    const handler = texts?.GET as (r: Request) => Promise<Response>
    const get = (headers: Record<string, string>) =>
      handler(new Request('http://core.test/v1/texts', { headers }))
    expect((await get({})).status).toBe(404)
    expect((await get({ 'x-portal-key': 'wrong' })).status).toBe(404)
  })

  it('answer the app’s lowest version only to a portal server, before the database', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://refused.invalid:1/none')
    vi.stubEnv('PORTAL_KEY', key)
    const version = routes.find((r) => r.route === '/v1/app-version')?.module
    const handler = version?.GET as (r: Request) => Promise<Response>
    const get = (headers: Record<string, string>) =>
      handler(new Request('http://core.test/v1/app-version', { headers }))
    expect((await get({})).status).toBe(404)
    expect((await get({ 'x-portal-key': 'wrong' })).status).toBe(404)
  })

  it('serve the phone’s capture page only to a portal server, before the database (#443)', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://refused.invalid:1/none')
    vi.stubEnv('PORTAL_KEY', key)
    const token = { params: Promise.resolve({ token: 't'.repeat(43) }) }
    for (const [path, method] of [
      ['/v1/capture/[token]', 'GET'],
      ['/v1/capture/[token]/uploads', 'POST'],
      ['/v1/capture/[token]/document', 'POST'],
      ['/v1/capture/[token]/done', 'POST'],
    ] as const) {
      const module = routes.find((r) => r.route === path)?.module
      const handler = module?.[method] as (r: Request, c: typeof token) => Promise<Response>
      for (const headers of [{}, { 'x-portal-key': 'wrong' }] as Record<string, string>[]) {
        const request = new Request(`http://core.test${path}`, { method, headers })
        expect((await handler(request, token)).status, `${method} ${path}`).toBe(404)
      }
    }
  })

  it('serve a calendar feed and its QR link only to a portal server, before the database (#101)', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://refused.invalid:1/none')
    vi.stubEnv('PORTAL_KEY', key)
    for (const [path, method] of [
      ['/v1/calendar-feed', 'GET'],
      ['/v1/calendar-feed/link', 'POST'],
    ] as const) {
      const handler = routes.find((r) => r.route === path)?.module[method] as (
        r: Request,
      ) => Promise<Response>
      for (const key_ of ['', 'wrong']) {
        const headers: Record<string, string> = { 'x-feed-token': 't'.repeat(43) }
        if (key_) headers['x-portal-key'] = key_
        const request = new Request(`http://core.test${path}`, { method, headers })
        expect((await handler(request)).status, `${method} ${path}`).toBe(404)
      }
    }
    // The portal's own audience, named: a feed is read for it alone (calendar feed ADR).
    const feed = routes.find((r) => r.route === '/v1/calendar-feed')?.module.GET as (
      r: Request,
    ) => Promise<Response>
    for (const audience of [undefined, 'backoffice', 'Investor']) {
      const headers: Record<string, string> = {
        'x-feed-token': 't'.repeat(43),
        'x-portal-key': key,
      }
      if (audience) headers['x-feed-audience'] = audience
      const request = new Request('http://core.test/v1/calendar-feed', { headers })
      expect((await feed(request)).status, String(audience)).toBe(404)
    }
  })

  it('know a portal by a key of 32 characters at least', () => {
    const request = (value: string) =>
      new Request('http://core.test/', { headers: { 'x-portal-key': value } })
    expect(fromPortal(request(key), { PORTAL_KEY: key })).toBe(true)
    expect(fromPortal(request(`${key}x`), { PORTAL_KEY: key })).toBe(false)
    expect(fromPortal(request('short'), { PORTAL_KEY: 'short' })).toBe(false)
    expect(fromPortal(request(''), { PORTAL_KEY: '' })).toBe(false)
  })
})
