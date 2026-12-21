import { readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { replaceable } from '@1vest/i18n'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { consentLocale } from './consent/locale'
import { testMcpEnv } from './oauth/test-config'
import { mcpOAuthConfig, readCapped, resetMcpOAuthConfig } from './runtime'

/**
 * Every route of `core` outside the domain API (`/v1`, held by `api/routes.test.ts`) and
 * Payload's own (`(payload)`, held by `cms/anonymous.test.ts`): the CMS connector's, named in
 * the auth ADR's anonymous list (`2026-12-06-cms-connector.md`). A new route here turns this red
 * until it is named, with what it answers before reading the database.
 */
const NAMED = [
  'GET /.well-known/oauth-authorization-server',
  'GET /.well-known/oauth-protected-resource/[[...resource]]',
  'DELETE /mcp',
  'GET /mcp',
  'POST /mcp',
  'GET /oauth/authorize',
  'POST /oauth/authorize',
  'POST /oauth/token',
].sort()

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const
const root = path.join(import.meta.dirname, '../app')

function routeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) {
      return dir === root && (name === 'v1' || name === '(payload)') ? [] : routeFiles(full)
    }
    return name === 'route.ts' ? [full] : []
  })
}

type Handler = (request: Request, context?: unknown) => Promise<Response> | Response
const routes = await Promise.all(
  routeFiles(root).map(async (file) => ({
    route: `/${path.relative(root, path.dirname(file)).split(path.sep).join('/')}`,
    module: (await import(file)) as Record<string, Handler | undefined>,
  })),
)
const handler = (route: string, method: string): Handler => {
  const found = routes.find((entry) => entry.route === route)?.module[method]
  if (!found) throw new Error(`no ${method} ${route}`)
  return found
}
const at = (route: string, init?: RequestInit) => new Request(`http://localhost:3000${route}`, init)
const noResource = { params: Promise.resolve({}) }

describe("the connector's routes", () => {
  beforeAll(() => {
    // No database: every answer below comes before one is read.
    vi.stubEnv('DATABASE_URL', 'postgres://refused.invalid:1/none')
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.stubEnv('DATABASE_URL', 'postgres://refused.invalid:1/none')
    resetMcpOAuthConfig()
  })

  it('are exactly the named list', () => {
    const open = routes.flatMap(({ route, module }) =>
      METHODS.filter((method) => typeof module[method] === 'function').map((m) => `${m} ${route}`),
    )
    expect(open.sort()).toEqual(NAMED)
  })

  it('answer 503 while the connector is switched off, but for the 405s of /mcp', async () => {
    vi.stubEnv('ENABLE_MCP', '')
    resetMcpOAuthConfig()
    for (const entry of NAMED) {
      const [method, route] = entry.split(' ') as [string, string]
      const response = await handler(route, method)(at(route, { method }), noResource)
      const expected = route === '/mcp' && method !== 'POST' ? 405 : 503
      expect([entry, response.status]).toEqual([entry, expected])
    }
  })

  it('logs why the connector is closed, the reason alone, and nothing while switched off', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    try {
      const env = await testMcpEnv()
      const key = JSON.parse(env.MCP_OAUTH_SIGNING_KEY ?? '{}') as { d: string }
      for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value)
      vi.stubEnv('MCP_OAUTH_SIGNING_KEY', JSON.stringify({ ...key, kid: '' }))
      resetMcpOAuthConfig()
      await mcpOAuthConfig()
      expect(warn.mock.calls).toEqual([['[mcp] connector closed: bad-key']])
      expect(JSON.stringify(warn.mock.calls).includes(key.d)).toBe(false)
      warn.mockClear()
      vi.stubEnv('ENABLE_MCP', '')
      resetMcpOAuthConfig()
      await mcpOAuthConfig()
      expect(warn.mock.calls).toEqual([])
    } finally {
      warn.mockRestore()
    }
  })

  describe('switched on', () => {
    beforeAll(async () => {
      for (const [name, value] of Object.entries(await testMcpEnv())) vi.stubEnv(name, value)
    })
    const on = async () => {
      for (const [name, value] of Object.entries(await testMcpEnv())) vi.stubEnv(name, value)
      resetMcpOAuthConfig()
    }

    it('sends the browser to the consent screen by a relative location, request intact', async () => {
      await on()
      const response = await handler('/oauth/authorize', 'GET')(at('/oauth/authorize?a=1&b=2'))
      expect(response.status).toBe(302)
      expect(response.headers.get('Location')).toBe('/admin/oauth/consent?a=1&b=2')
    })

    it('refuses a consent posted from another origin', async () => {
      await on()
      const response = await handler(
        '/oauth/authorize',
        'POST',
      )(at('/oauth/authorize', { method: 'POST', headers: { Origin: 'https://evil.example' } }))
      expect(response.status).toBe(403)
    })

    it('refuses a consent or a token request over 8 KB', async () => {
      await on()
      const body = 'x'.repeat(8 * 1024 + 1)
      const consent = await handler(
        '/oauth/authorize',
        'POST',
      )(at('/oauth/authorize', { method: 'POST', body }))
      expect(consent.status).toBe(413)
      const token = await handler(
        '/oauth/token',
        'POST',
      )(
        at('/oauth/token', {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body,
        }),
      )
      expect(token.status).toBe(400)
    })

    it('serves the protected resource document at /mcp and the bare path, nowhere else', async () => {
      await on()
      const get = handler('/.well-known/oauth-protected-resource/[[...resource]]', 'GET')
      const document = (resource?: string[]) =>
        get(at('/.well-known/oauth-protected-resource'), {
          params: Promise.resolve(resource ? { resource } : {}),
        })
      expect((await document(['mcp'])).status).toBe(200)
      expect((await document()).status).toBe(200)
      expect((await document(['v1'])).status).toBe(404)
      expect((await document(['mcp', 'x'])).status).toBe(404)
    })
  })
})

describe('a body read with a cap', () => {
  const streamed = (bytes: Uint8Array) =>
    new Request('http://localhost:3000/x', {
      method: 'POST',
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(bytes.slice(0, 3))
          controller.enqueue(bytes.slice(3))
          controller.close()
        },
      }),
      duplex: 'half',
    } as RequestInit)

  it('counts bytes, not characters, whether announced or streamed', async () => {
    const text = 'éé' // four bytes
    expect(await readCapped(new Request('http://x/', { method: 'POST', body: text }), 4)).toBe(text)
    expect(await readCapped(new Request('http://x/', { method: 'POST', body: text }), 3)).toBeNull()
    const bytes = new TextEncoder().encode(text)
    expect(await readCapped(streamed(bytes), 4)).toBe(text)
    expect(await readCapped(streamed(bytes), 3)).toBeNull()
  })

  it('refuses a size it cannot read', async () => {
    const request = new Request('http://x/', {
      method: 'POST',
      body: 'a',
      headers: { 'Content-Length': 'many' },
    })
    expect(await readCapped(request, 10)).toBeNull()
  })
})

describe('the consent screen', () => {
  it('keeps its words in the code, out of the CMS the connector edits', () => {
    expect(replaceable('cms.connector.consent.title')).toBe(false)
    expect(replaceable('common.back')).toBe(true)
  })

  it('speaks French unless the browser asks for English first', () => {
    const with_ = (value?: string) => new Headers(value ? { 'Accept-Language': value } : {})
    expect(consentLocale(undefined)).toBe('fr')
    expect(consentLocale(with_())).toBe('fr')
    expect(consentLocale(with_('fr-FR,fr;q=0.9,en;q=0.8'))).toBe('fr')
    expect(consentLocale(with_('de-DE,en;q=0.5'))).toBe('fr')
    expect(consentLocale(with_('en-GB,en;q=0.9'))).toBe('en')
    expect(consentLocale(with_('en'))).toBe('en')
  })
})
