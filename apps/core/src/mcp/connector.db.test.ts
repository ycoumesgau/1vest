import { eq } from 'drizzle-orm'
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { openRoutes, type RouteKit } from '../api/route-kit'
import { MCP_CALL } from '../cms/access'
import { ensureDemoCaps } from '../cms/caps/ensure'
import { TRUSTED_LOADER } from '../cms/collections/Builders'
import { ensureEmailTemplates } from '../cms/email/ensureTemplates'
import { EMAIL_TEMPLATE_KEYS } from '../cms/email/templates'
import { ensureGlossary } from '../cms/glossary/ensure'
import { cmsPayload } from '../cms/glossary/read'
import { ensureTexts } from '../cms/texts/ensure'
import { appLinks } from '../domain/account/app-links'
import * as t from '../domain/db/schema'
import { CAPS } from '../domain/demo/caps'
import { setLimit } from '../domain/demo/limit-testing'
import { limitOf } from '../domain/demo/limit-value'
import { DEMO_LIMITS } from '../domain/demo/limits'
import { verifyRegister } from '../domain/register'
import { CMS_SUBJECT } from '../domain/register/cms'
import { decideConsent } from './authorize-flow'
import { validateAuthorizeRequest } from './oauth/authorize-request'
import { CLAUDE_CODE_CLIENT } from './oauth/client'
import type { McpOAuthConfig } from './oauth/config'
import { s256 } from './oauth/pkce'
import { testMcpEnv } from './oauth/test-config'
import { signConsentTicket } from './oauth/tokens'
import { mcpOAuthConfig, resetMcpOAuthConfig } from './runtime'
import type { McpBuilder } from './store'
import { TOOLS } from './tools'

/**
 * The CMS connector end to end (`2026-12-06-cms-connector.md`), through its routes, on a CMS of
 * its own: a builder consents, Claude Code exchanges the code, then calls the MCP server. What
 * the closed list allows, what the second lock refuses, what the journal keeps, and how a
 * connection is cut.
 */
let kit: RouteKit
let payload: Payload
let mcp: McpOAuthConfig
let builder: McpBuilder
let other: McpBuilder
const redirectUri = 'http://127.0.0.1:43123/callback'
const verifier = 'a'.repeat(50)

type Handler = (request: Request, context?: unknown) => Promise<Response> | Response
const route = async (path: string, method: string): Promise<Handler> => {
  const module = (await import(/* @vite-ignore */ `../app/${path}/route.ts`)) as Record<
    string,
    Handler
  >
  const handler = module[method]
  if (!handler) throw new Error(`no ${method} on ${path}`)
  return handler
}

const consent = async (who: McpBuilder = builder): Promise<string> => {
  const validated = validateAuthorizeRequest(
    new URLSearchParams({
      client_id: CLAUDE_CODE_CLIENT.clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      code_challenge: s256(verifier),
      code_challenge_method: 'S256',
      state: 'st',
    }),
    { resource: mcp.resource },
  )
  if (!validated.ok) throw new Error(validated.reason)
  const ticket = await signConsentTicket(
    { userId: String(who.id), request: validated.request },
    mcp,
    new Date(),
  )
  const outcome = await decideConsent(
    payload,
    mcp,
    { user: who, ticket, decision: 'approve' },
    new Date(),
  )
  if (outcome.status !== 200) throw new Error(outcome.body.error)
  const code = new URL(outcome.body.redirectTo).searchParams.get('code')
  if (!code) throw new Error('no code')
  return code
}

const token = async (fields: Record<string, string>) => {
  const post = await route('oauth/token', 'POST')
  const response = await post(
    new Request('http://localhost:3000/oauth/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: CLAUDE_CODE_CLIENT.clientId, ...fields }),
    }),
  )
  return { status: response.status, body: (await response.json()) as Record<string, string> }
}

const exchangeWith = (code: string, override: Record<string, string> = {}) =>
  token({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    code_verifier: verifier,
    ...override,
  })
const exchange = (code: string) => exchangeWith(code)

const connect = async (who: McpBuilder = builder) => {
  const got = await exchange(await consent(who))
  expect(got.status).toBe(200)
  return got.body as { access_token: string; refresh_token: string }
}

let rpcId = 0
const rpc = async (accessToken: string | null, method: string, params: unknown = {}) => {
  const post = await route('mcp', 'POST')
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream',
    'mcp-protocol-version': '2025-06-18',
  }
  if (accessToken) headers.authorization = `Bearer ${accessToken}`
  rpcId += 1
  const response = await post(
    new Request('http://localhost:3000/mcp', {
      method: 'POST',
      headers,
      body: JSON.stringify({ jsonrpc: '2.0', id: rpcId, method, params }),
    }),
  )
  const text = await response.text()
  return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : {} }
}

type ToolAnswer = { content: { type: string; text: string }[]; isError?: boolean }
const call = async (accessToken: string, name: string, args: Record<string, unknown>) => {
  const answer = await rpc(accessToken, 'tools/call', { name, arguments: args })
  expect(answer.status).toBe(200)
  return answer.body.result as ToolAnswer
}

const journal = async () =>
  (
    await payload.find({
      collection: 'mcp-journal',
      sort: '-id',
      limit: 50,
      depth: 0,
      overrideAccess: true,
    })
  ).docs

beforeAll(async () => {
  kit = await openRoutes()
  vi.stubEnv('PAYLOAD_SECRET', 'p'.repeat(40))
  for (const [name, value] of Object.entries(await testMcpEnv())) vi.stubEnv(name, value)
  resetMcpOAuthConfig()
  const loaded = await mcpOAuthConfig()
  if (!loaded.ok) throw new Error(loaded.reason)
  mcp = loaded.config
  payload = await cmsPayload()
  await ensureGlossary(payload)
  await ensureTexts(payload)
  await ensureEmailTemplates(payload)
  await ensureDemoCaps(payload)
  const make = async (email: string) =>
    ({
      ...(await payload.create({
        collection: 'builders',
        data: { email, password: 'a-long-test-password-1' },
        overrideAccess: true,
        context: { [TRUSTED_LOADER]: true },
      })),
      collection: 'builders',
    }) as McpBuilder
  builder = await make('builder@example.test')
  other = await make('other-builder@example.test')
}, 180_000)

afterAll(async () => {
  resetMcpOAuthConfig()
  await payload?.db.destroy?.()
  vi.unstubAllEnvs()
  await kit?.close()
})

// The builder's signature links, which the migration puts in the CMS (D0 v167 BuilderCredit).
const signature = {
  linkedin: 'https://www.linkedin.com/in/ycoumesgau/',
  website: 'https://yoann.coumes-gauchet.fr',
}

describe('the CMS connector', () => {
  it('answers 503 everywhere while it is switched off', async () => {
    vi.stubEnv('ENABLE_MCP', 'false')
    resetMcpOAuthConfig()
    try {
      expect((await rpc(null, 'tools/list')).status).toBe(503)
      expect((await token({ grant_type: 'refresh_token' })).status).toBe(503)
      const metadata = await route('.well-known/oauth-authorization-server', 'GET')
      expect((await metadata(new Request('http://localhost:3000/x'))).status).toBe(503)
    } finally {
      vi.stubEnv('ENABLE_MCP', 'true')
      resetMcpOAuthConfig()
    }
  })

  it('challenges a call without a token, or with a forged one, towards its metadata', async () => {
    const none = await rpc(null, 'tools/list')
    expect(none.status).toBe(401)
    expect(none.headers.get('www-authenticate')).toBe(
      'Bearer resource_metadata="http://localhost:3000/.well-known/oauth-protected-resource/mcp"',
    )
    const forged = await rpc('a.b.c', 'tools/list')
    expect(forged.status).toBe(401)
    expect(forged.headers.get('www-authenticate')?.includes('error="invalid_token"')).toBe(true)
  })

  it('lists exactly the closed list of tools, none of which deletes', async () => {
    const { access_token } = await connect()
    const listed = await rpc(access_token, 'tools/list')
    expect(listed.status).toBe(200)
    const tools = listed.body.result.tools as { name: string; annotations: unknown }[]
    expect(tools.map((tool) => tool.name)).toEqual([
      'list_glossary_entries',
      'get_glossary_entry',
      'update_glossary_entry',
      'create_glossary_entry',
      'search_interface_texts',
      'update_interface_text',
      'list_email_templates',
      'get_email_template',
      'update_email_template',
      'list_demo_caps',
      'update_demo_cap',
      'list_app_links',
      'update_app_link',
    ])
  })

  it('edits a lexicon entry in one language, live, and journals what changed', async () => {
    const { access_token } = await connect()
    const short =
      'Ce que le fonds vous a déjà rendu : les sommes distribuées ou rachetées, divisées par les sommes versées.'
    const before = await call(access_token, 'get_glossary_entry', { slug: 'dpi' })
    expect(before.isError === true).toBe(false)
    const was = JSON.parse(before.content[0]?.text ?? '{}') as {
      fr: { short: string }
      en: { short: string }
    }
    const done = await call(access_token, 'update_glossary_entry', {
      slug: 'dpi',
      locale: 'fr',
      short,
    })
    expect(done.isError === true).toBe(false)
    const { docs } = await payload.find({
      collection: 'glossary',
      where: { slug: { equals: 'dpi' } },
      locale: 'all',
      overrideAccess: true,
    })
    const stored = docs[0] as unknown as { short: { fr: string; en: string } }
    expect(stored.short.fr).toBe(short)
    expect(stored.short.en).toBe(was.en.short)

    const line = (await journal()).find((l) => l.tool === 'update_glossary_entry')
    expect(line?.builder).toBe(builder.id)
    expect(line?.target).toBe('glossary/dpi/fr')
    expect(line?.isError).toBe(false)
    const details = line?.details as { before: string; after: string }
    expect(JSON.parse(details.before)).toEqual({ short: was.fr.short })
    expect(JSON.parse(details.after)).toEqual({ short })
  })

  it('sets a store link of the app the domain reads at once, refuses another host, and journals it', async () => {
    const { access_token } = await connect()
    expect(await appLinks(kit.db)).toEqual({ ios: null, android: null, ...signature })
    const listed = await call(access_token, 'list_app_links', {})
    expect(JSON.parse(listed.content[0]?.text ?? '[]')).toEqual([
      { platform: 'ios', url: null },
      { platform: 'android', url: null },
      { platform: 'linkedin', url: signature.linkedin },
      { platform: 'website', url: signature.website },
    ])
    const ios = 'https://testflight.apple.com/join/AbCd1234'
    const set = await call(access_token, 'update_app_link', { platform: 'ios', url: ios })
    expect(set.isError === true).toBe(false)
    expect(await appLinks(kit.db)).toEqual({ ios, android: null, ...signature })
    const line = (await journal()).find((l) => l.tool === 'update_app_link')
    expect(line?.target).toBe('app-links/ios')
    expect(JSON.parse((line?.details as { after: string } | undefined)?.after ?? '{}')).toEqual({
      url: ios,
    })

    for (const [platform, url] of [
      ['ios', 'https://example.com/join/AbCd1234'],
      ['android', ios],
      ['ios', 'http://testflight.apple.com/join/AbCd1234'],
    ]) {
      const refused = await call(access_token, 'update_app_link', { platform, url })
      expect(refused.isError, `${platform} ${url}`).toBe(true)
    }
    expect(await appLinks(kit.db)).toEqual({ ios, android: null, ...signature })
    await call(access_token, 'update_app_link', { platform: 'ios', url: null })
    expect(await appLinks(kit.db)).toEqual({ ios: null, android: null, ...signature })
  })

  it('refuses in Payload itself a store link on another host, as the admin would send it', async () => {
    const { docs } = await payload.find({
      collection: 'app-links',
      where: { platform: { equals: 'android' } },
      overrideAccess: true,
    })
    const id = (docs[0] as unknown as { id: number }).id
    await expect(
      payload.update({
        collection: 'app-links',
        id,
        data: { url: 'https://testflight.apple.com/join/AbCd1234' },
        overrideAccess: true,
      }),
    ).rejects.toThrow()
    expect(await appLinks(kit.db)).toEqual({ ios: null, android: null, ...signature })
    // Only the link is sent, as the admin's form sends it: the entry's platform still decides.
    const android = 'https://play.google.com/apps/testing/app.onevest.demo'
    await payload.update({
      collection: 'app-links',
      id,
      data: { url: android },
      overrideAccess: true,
    })
    expect(await appLinks(kit.db)).toEqual({ ios: null, android, ...signature })
    await payload.update({ collection: 'app-links', id, data: { url: null }, overrideAccess: true })
  })

  it('serves the store links to a portal’s server only (#1107)', async () => {
    const { GET } = await import('../app/v1/app-links/route')
    const key = 'k'.repeat(40)
    vi.stubEnv('PORTAL_KEY', key)
    try {
      const at = 'http://core.test/v1/app-links'
      expect((await GET(new Request(at))).status).toBe(404)
      const wrong = await GET(new Request(at, { headers: { 'x-portal-key': 'w'.repeat(40) } }))
      expect(wrong.status).toBe(404)
      const portal = await GET(new Request(at, { headers: { 'x-portal-key': key } }))
      expect(portal.status).toBe(200)
      expect(await portal.json()).toEqual({ ios: null, android: null, ...signature })
    } finally {
      vi.stubEnv('PORTAL_KEY', '')
    }
  })

  it('sets a cap of the demo the domain reads at once, gives the default back, and journals both', async () => {
    const { access_token } = await connect()
    const uploads = CAPS.uploads
    expect(await limitOf(kit.db, uploads)).toBe(uploads.fallback)
    const listed = await call(access_token, 'list_demo_caps', {})
    const caps = JSON.parse(listed.content[0]?.text ?? '[]') as { key: string; inForce: number }[]
    expect(caps.find((c) => c.key === uploads.parameter)?.inForce).toBe(uploads.fallback)

    const raised = await call(access_token, 'update_demo_cap', {
      key: uploads.parameter,
      value: uploads.fallback + 5,
    })
    expect(raised.isError === true).toBe(false)
    expect(await limitOf(kit.db, uploads)).toBe(uploads.fallback + 5)
    const line = (await journal()).find((l) => l.tool === 'update_demo_cap')
    expect(line?.builder).toBe(builder.id)
    expect(line?.target).toBe(`demo-caps/${uploads.parameter}`)
    const details = line?.details as { before: string; after: string }
    expect(JSON.parse(details.before)).toEqual({ value: null })
    expect(JSON.parse(details.after)).toEqual({ value: uploads.fallback + 5 })

    const stopped = await call(access_token, 'update_demo_cap', {
      key: uploads.parameter,
      value: 0,
    })
    expect(stopped.isError === true).toBe(false)
    expect(await limitOf(kit.db, uploads)).toBe(0)
    await call(access_token, 'update_demo_cap', { key: uploads.parameter, value: null })
    expect(await limitOf(kit.db, uploads)).toBe(uploads.fallback)

    const unknown = await call(access_token, 'update_demo_cap', { key: 'demo.nothing', value: 1 })
    expect(unknown.isError).toBe(true)
    const negative = await call(access_token, 'update_demo_cap', {
      key: uploads.parameter,
      value: -1,
    })
    expect(negative.isError).toBe(true)
    expect(await limitOf(kit.db, uploads)).toBe(uploads.fallback)
  })

  it('keeps a builder’s cap through a build, rewrites the code’s value, drops a cap the code lost', async () => {
    const uploads = CAPS.uploads
    const readings = CAPS.readings
    await setLimit(kit.db, uploads.parameter, 7)
    await setLimit(kit.db, readings.parameter, 9)
    const changed = DEMO_LIMITS.filter((l) => l.parameter !== readings.parameter).map((l) =>
      l.parameter === uploads.parameter ? { ...l, fallback: 21, description: 'Changed.' } : l,
    )
    try {
      expect(await ensureDemoCaps(payload, changed)).toEqual({
        created: [],
        removed: [readings.parameter],
      })
      const { docs } = await payload.find({
        collection: 'demo-caps',
        where: { key: { equals: uploads.parameter } },
        overrideAccess: true,
      })
      expect(docs.map((d) => [d.value, d.standard, d.description])).toEqual([[7, 21, 'Changed.']])
      expect(await limitOf(kit.db, uploads)).toBe(7)
      // The code's list again: the dropped cap comes back empty, the builder's value still kept.
      expect(await ensureDemoCaps(payload)).toEqual({ created: [readings.parameter], removed: [] })
      expect(await limitOf(kit.db, readings)).toBe(readings.fallback)
      expect(await limitOf(kit.db, uploads)).toBe(7)
    } finally {
      await ensureDemoCaps(payload)
      await setLimit(kit.db, uploads.parameter, null)
    }
  })

  it('refuses a write the collection refuses, says why, changes nothing and journals it', async () => {
    const { access_token } = await connect()
    const { docs } = await payload.find({
      collection: 'texts',
      where: { code: { contains: '{{' } },
      locale: 'fr',
      limit: 1,
      overrideAccess: true,
    })
    const text = docs[0] as unknown as { key: string; text?: string | null }
    const refused = await call(access_token, 'update_interface_text', {
      key: text.key,
      locale: 'fr',
      text: 'Un texte sans ses variables',
    })
    expect(refused.isError).toBe(true)
    const after = await payload.find({
      collection: 'texts',
      where: { key: { equals: text.key } },
      locale: 'fr',
      overrideAccess: true,
    })
    expect((after.docs[0] as unknown as { text?: string | null }).text ?? null).toBe(
      text.text ?? null,
    )
    const line = (await journal()).find((l) => l.tool === 'update_interface_text')
    expect(line?.isError).toBe(true)
    expect((line?.details as { error?: string } | undefined)?.error).toBe('ValidationError')
  })

  it('refuses an unknown entry, and journals the refusal', async () => {
    const { access_token } = await connect()
    const refused = await call(access_token, 'update_glossary_entry', {
      slug: 'no-such-term',
      locale: 'en',
      short: 'Nothing.',
    })
    expect(refused.isError).toBe(true)
    const line = (await journal()).find((l) => l.tool === 'update_glossary_entry')
    expect(line?.isError).toBe(true)
    expect((line?.details as { error?: string } | undefined)?.error).toBe('ToolRefusal')
  })

  it('refuses the connector the accounts, the connections and the journal (second lock)', async () => {
    const asConnector = {
      user: builder,
      overrideAccess: false,
      context: { [MCP_CALL]: true },
      depth: 0,
    } as const
    for (const collection of ['builders', 'mcp-connections', 'mcp-journal'] as const) {
      await expect(payload.find({ collection, ...asConnector })).rejects.toThrow()
    }
    await expect(
      payload.create({
        collection: 'builders',
        data: { email: 'intruder@example.test', password: 'a-long-test-password-2' },
        ...asConnector,
      }),
    ).rejects.toThrow()
    await expect(
      payload.delete({ collection: 'builders', id: other.id, ...asConnector }),
    ).rejects.toThrow()
    await connect()
    const [connection] = (
      await payload.find({ collection: 'mcp-connections', limit: 1, overrideAccess: true })
    ).docs
    await expect(
      payload.delete({ collection: 'mcp-connections', id: connection?.id ?? 0, ...asConnector }),
    ).rejects.toThrow()
    // The same builder in the admin reads them.
    const admin = { user: builder, overrideAccess: false, depth: 0 } as const
    expect((await payload.find({ collection: 'builders', ...admin })).docs.length).toBe(2)
  })

  it('rotates the refresh token, and revokes the whole connection when a used one returns', async () => {
    const first = await connect()
    const rotated = await token({ grant_type: 'refresh_token', refresh_token: first.refresh_token })
    expect(rotated.status).toBe(200)
    expect(rotated.body.refresh_token === first.refresh_token).toBe(false)
    const replayed = await token({
      grant_type: 'refresh_token',
      refresh_token: first.refresh_token,
    })
    expect(replayed.body).toEqual({ error: 'invalid_grant' })
    // The access token born of the rotation is cut with its connection.
    expect((await rpc(rotated.body.access_token as string, 'tools/list')).status).toBe(401)
    expect((await journal()).some((l) => l.type === 'lineage_revoked')).toBe(true)
  })

  it('takes a code once: a second exchange fails and cuts the connection the first opened', async () => {
    const code = await consent()
    const first = await exchange(code)
    expect(first.status).toBe(200)
    expect((await exchange(code)).body).toEqual({ error: 'invalid_grant' })
    expect((await rpc(first.body.access_token as string, 'tools/list')).status).toBe(401)
  })

  it('cuts a client at once when a builder deletes its connection in the admin', async () => {
    const { access_token } = await connect()
    expect((await rpc(access_token, 'tools/list')).status).toBe(200)
    const { docs } = await payload.find({
      collection: 'mcp-connections',
      sort: '-id',
      limit: 1,
      user: builder,
      overrideAccess: false,
    })
    await payload.delete({
      collection: 'mcp-connections',
      id: docs[0]?.id as number,
      user: builder,
      overrideAccess: false,
    })
    expect((await rpc(access_token, 'tools/list')).status).toBe(401)
    const line = (await journal()).find((l) => l.connection === String(docs[0]?.id))
    expect(line?.type).toBe('lineage_revoked')
    expect(line?.builder).toBe(builder.id)
    expect((line?.details as { reason?: string } | undefined)?.reason).toBe('deleted')
  })

  it('refuses a consent ticket shown to another builder', async () => {
    const validated = validateAuthorizeRequest(
      new URLSearchParams({
        client_id: CLAUDE_CODE_CLIENT.clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        code_challenge: s256(verifier),
        code_challenge_method: 'S256',
      }),
      { resource: mcp.resource },
    )
    if (!validated.ok) throw new Error(validated.reason)
    const ticket = await signConsentTicket(
      { userId: String(other.id), request: validated.request },
      mcp,
      new Date(),
    )
    const outcome = await decideConsent(
      payload,
      mcp,
      { user: builder, ticket, decision: 'approve' },
      new Date(),
    )
    expect(outcome.status).toBe(400)
  })

  it('acts as the builder who consented, not as another', async () => {
    const { access_token } = await connect(other)
    await call(access_token, 'list_email_templates', {})
    const line = (await journal()).find((l) => l.tool === 'list_email_templates')
    expect(line?.builder).toBe(other.id)
  })

  it('hands Payload the builder, its access and the connector mark on every call of every tool', async () => {
    const { access_token } = await connect()
    const seen = new Map<string, { collection: string; args: Record<string, unknown> }[]>()
    let current = ''
    // Everything a tool hands Payload while it runs is recorded, whatever the collection.
    let running = false
    const runs = TOOLS.map((tool) => {
      const run = tool.run
      return vi.spyOn(tool, 'run').mockImplementation(async (...args) => {
        running = true
        try {
          return await run(...args)
        } finally {
          running = false
        }
      })
    })
    const watched = ['find', 'findByID', 'update', 'create', 'delete', 'count'] as const
    const spies = watched.map((method) => {
      const original = payload[method].bind(payload) as (args: unknown) => Promise<unknown>
      return vi.spyOn(payload, method).mockImplementation(((args: Record<string, unknown>) => {
        const collection = String(args.collection)
        if (running) seen.set(current, [...(seen.get(current) ?? []), { collection, args }])
        return original(args)
      }) as never)
    })
    const slug = `term-${Date.now()}`
    const template = EMAIL_TEMPLATE_KEYS[0] as string
    const calls: [string, Record<string, unknown>][] = [
      ['list_glossary_entries', { locale: 'fr' }],
      ['get_glossary_entry', { slug: 'dpi' }],
      ['update_glossary_entry', { slug: 'dpi', locale: 'en', term: 'DPI' }],
      [
        'create_glossary_entry',
        {
          slug,
          audiences: ['investor'],
          fr: { term: 'Terme', short: 'Une définition.' },
          en: { term: 'Term', short: 'A definition.' },
        },
      ],
      ['search_interface_texts', { query: 'connexion' }],
      ['update_interface_text', { key: 'common.back', locale: 'en', text: '' }],
      ['list_email_templates', {}],
      ['get_email_template', { key: template }],
      ['update_email_template', { key: template, locale: 'en', subject: 'A subject' }],
      ['list_demo_caps', {}],
      ['update_demo_cap', { key: 'demo.uploads_per_day', value: null }],
    ]
    try {
      for (const [name, args] of calls) {
        current = name
        await call(access_token, name, args)
      }
    } finally {
      current = ''
      for (const spy of spies) spy.mockRestore()
      for (const spy of runs) spy.mockRestore()
    }
    expect([...seen.keys()].sort()).toEqual(calls.map(([name]) => name).sort())
    for (const [name, made] of seen) {
      for (const { collection, args } of made) {
        const label = `${name} → ${collection}`
        const closed = collection === 'builders' || collection.startsWith('mcp-')
        expect([label, closed]).toEqual([label, false])
        expect([label, args.overrideAccess]).toEqual([label, false])
        expect([label, (args.context as Record<string, unknown>)?.[MCP_CALL]]).toEqual([
          label,
          true,
        ])
        expect([label, (args.user as { id?: unknown })?.id]).toEqual([label, builder.id])
      }
    }
  })

  it('journals a call its input schema refuses, and answers a name outside the list without journaling it', async () => {
    const { access_token } = await connect()
    const refused = await call(access_token, 'update_glossary_entry', {
      slug: 'dpi',
      locale: 'de',
      short: 'Nichts.',
    })
    expect(refused.isError).toBe(true)
    const line = (await journal())[0]
    expect(line?.tool).toBe('update_glossary_entry')
    expect((line?.details as { error?: string } | undefined)?.error).toBe('InvalidParams')

    const lines = (await journal()).length
    const unknown = await rpc(access_token, 'tools/call', {
      name: 'delete_builders',
      arguments: {},
    })
    expect(unknown.body.error?.code).toBe(-32602)
    expect((await journal()).length).toBe(lines)
  })

  it('lets one of two simultaneous refreshes of the same token win, and revokes the connection', async () => {
    const { refresh_token } = await connect()
    const both = await Promise.all([
      token({ grant_type: 'refresh_token', refresh_token }),
      token({ grant_type: 'refresh_token', refresh_token }),
    ])
    expect(both.map((answer) => answer.status).sort()).toEqual([200, 400])
    const winner = both.find((answer) => answer.status === 200)
    expect((await rpc(winner?.body.access_token as string, 'tools/list')).status).toBe(401)
    const next = await token({
      grant_type: 'refresh_token',
      refresh_token: winner?.body.refresh_token as string,
    })
    expect(next.body).toEqual({ error: 'invalid_grant' })
  })

  it('answers a guessed code or refresh token without writing to the journal', async () => {
    const before = (await payload.count({ collection: 'mcp-journal', overrideAccess: true }))
      .totalDocs
    const { docs } = await payload.find({
      collection: 'mcp-connections',
      limit: 1,
      overrideAccess: true,
    })
    const guesses: Record<string, string>[] = [
      { grant_type: 'refresh_token', refresh_token: `${docs[0]?.id}.${'x'.repeat(43)}` },
      { grant_type: 'refresh_token', refresh_token: `999999.${'x'.repeat(43)}` },
      { grant_type: 'authorization_code', code: 'y'.repeat(43), redirect_uri: redirectUri },
    ]
    for (const guess of guesses) {
      expect((await token({ ...guess, code_verifier: verifier })).body).toEqual({
        error: 'invalid_grant',
      })
    }
    const after = (await payload.count({ collection: 'mcp-journal', overrideAccess: true }))
      .totalDocs
    expect(after).toBe(before)
  })

  it('shuts the connector to a builder locked after failed sign-ins', async () => {
    const { access_token } = await connect(other)
    const lock = (until: string | null) =>
      payload.update({
        collection: 'builders',
        id: other.id,
        data: { lockUntil: until },
        overrideAccess: true,
        context: { [TRUSTED_LOADER]: true },
      })
    await lock(new Date(Date.now() + 60_000).toISOString())
    try {
      expect((await rpc(access_token, 'tools/list')).status).toBe(401)
    } finally {
      await lock(null)
    }
    expect((await rpc(access_token, 'tools/list')).status).toBe(200)
  })

  it('refuses a consent from an account that is not a builder', async () => {
    const outcome = await decideConsent(
      payload,
      mcp,
      { user: { id: builder.id, collection: 'investors' }, ticket: 'x', decision: 'approve' },
      new Date(),
    )
    expect(outcome.status).toBe(401)
  })

  it('refuses an MCP body over 64 KB, announced or streamed', async () => {
    const { access_token } = await connect()
    const post = await route('mcp', 'POST')
    const big = JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/list',
      pad: 'é'.repeat(40_000),
    })
    const headers = {
      authorization: `Bearer ${access_token}`,
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
    }
    const announced = await post(
      new Request('http://localhost:3000/mcp', { method: 'POST', headers, body: big }),
    )
    expect(announced.status).toBe(413)
    const bytes = new TextEncoder().encode(big)
    const streamed = await post(
      new Request('http://localhost:3000/mcp', {
        method: 'POST',
        headers,
        body: new ReadableStream({
          start(controller) {
            controller.enqueue(bytes)
            controller.close()
          },
        }),
        duplex: 'half',
      } as RequestInit),
    )
    expect(streamed.status).toBe(413)
  })

  it('journals a write whose input is cut in the middle of an emoji', async () => {
    const { access_token } = await connect()
    for (const lead of ['', 'x']) {
      const long = `${lead}${'😀'.repeat(1500)}`
      const done = await call(access_token, 'update_glossary_entry', {
        slug: 'dpi',
        locale: 'fr',
        long,
      })
      expect(done.isError === true).toBe(false)
      const line = (await journal())[0]
      expect([line?.tool, line?.isError]).toEqual(['update_glossary_entry', false])
      expect(
        String((line?.details as { input?: string } | undefined)?.input).includes(`${lead}😀`),
      ).toBe(true)
    }
  })

  it('undoes a write whose journal line cannot be written, and says nothing of the database', async () => {
    const { access_token } = await connect()
    const stored = async () => {
      const { docs } = await payload.find({
        collection: 'glossary',
        where: { slug: { equals: 'dpi' } },
        locale: 'en',
        overrideAccess: true,
      })
      return (docs[0] as unknown as { term: string }).term
    }
    const before = await stored()
    const create = payload.create.bind(payload)
    const spy = vi.spyOn(payload, 'create').mockImplementation(((args: { collection: string }) => {
      if (args.collection === 'mcp-journal')
        return Promise.reject(new Error('Failed query: insert'))
      return create(args as never)
    }) as never)
    let answer: ToolAnswer
    try {
      answer = await call(access_token, 'update_glossary_entry', {
        slug: 'dpi',
        locale: 'en',
        term: 'Never stored',
      })
    } finally {
      spy.mockRestore()
    }
    expect(answer.isError).toBe(true)
    expect(answer.content[0]?.text.includes('Failed query')).toBe(false)
    expect(await stored()).toBe(before)
  })

  it('records a tool’s write in the register, in the transaction of its journal line (#152)', async () => {
    const { access_token } = await connect()
    const entries = () =>
      kit.db
        .select()
        .from(t.timelineEvent)
        .where(eq(t.timelineEvent.subjectType, CMS_SUBJECT))
        .orderBy(t.timelineEvent.seq)
    const before = (await entries()).length
    const answer = await call(access_token, 'update_glossary_entry', {
      slug: 'dpi',
      locale: 'en',
      short: 'Recorded in the register.',
    })
    expect(answer.isError).not.toBe(true)
    const added = (await entries()).slice(before)
    expect(added.map((e) => [e.action, e.after])).toMatchObject([
      [
        'cms.updated',
        {
          collection: 'glossary',
          key: 'dpi',
          locale: 'en',
          builder: String(builder.id),
          via: 'connector',
          fields: ['short'],
        },
      ],
    ])
    // The journal line refused: the write and its entry are undone together.
    const create = payload.create.bind(payload)
    const spy = vi.spyOn(payload, 'create').mockImplementation(((args: { collection: string }) => {
      if (args.collection === 'mcp-journal')
        return Promise.reject(new Error('Failed query: insert'))
      return create(args as never)
    }) as never)
    try {
      const refused = await call(access_token, 'update_glossary_entry', {
        slug: 'dpi',
        locale: 'en',
        short: 'Never recorded.',
      })
      expect(refused.isError).toBe(true)
    } finally {
      spy.mockRestore()
    }
    expect((await entries()).length).toBe(before + 1)
    expect((await verifyRegister(kit.db)).broken).toBe(null)
  })

  it('creates an entry in both languages or in neither', async () => {
    const { access_token } = await connect()
    const slug = `half-${Date.now()}`
    const update = payload.update.bind(payload)
    const spy = vi.spyOn(payload, 'update').mockImplementation(((args: {
      collection: string
      locale?: string
    }) => {
      if (args.collection === 'glossary' && args.locale === 'en') {
        return Promise.reject(new Error('English refused'))
      }
      return update(args as never)
    }) as never)
    let answer: ToolAnswer
    try {
      answer = await call(access_token, 'create_glossary_entry', {
        slug,
        audiences: ['investor'],
        fr: { term: 'Terme', short: 'Une définition.' },
        en: { term: 'Term', short: 'A definition.' },
      })
    } finally {
      spy.mockRestore()
    }
    expect(answer.isError).toBe(true)
    const left = await payload.count({
      collection: 'glossary',
      where: { slug: { equals: slug } },
      overrideAccess: true,
    })
    expect(left.totalDocs).toBe(0)
  })

  it('journals each consent given or refused, and each token issued, refreshed or refused', async () => {
    const types = async () => (await journal()).slice(0, 1).map((line) => line.type)
    const { refresh_token } = await connect()
    const issued = (await journal()).slice(0, 2).map((line) => line.type)
    expect(issued).toEqual(['token_issued', 'consent_granted'])
    await token({ grant_type: 'refresh_token', refresh_token })
    expect(await types()).toEqual(['token_refreshed'])

    const refused = await exchangeWith(await consent(), { code_verifier: 'w'.repeat(64) })
    expect(refused.body).toEqual({ error: 'invalid_grant' })
    const line = (await journal())[0]
    expect([line?.type, (line?.details as { reason?: string } | undefined)?.reason]).toEqual([
      'token_refused',
      'pkce_failed',
    ])

    const validated = validateAuthorizeRequest(
      new URLSearchParams({
        client_id: CLAUDE_CODE_CLIENT.clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        code_challenge: s256(verifier),
        code_challenge_method: 'S256',
      }),
      { resource: mcp.resource },
    )
    if (!validated.ok) throw new Error(validated.reason)
    const ticket = await signConsentTicket(
      { userId: String(builder.id), request: validated.request },
      mcp,
      new Date(),
    )
    const denied = await decideConsent(
      payload,
      mcp,
      { user: builder, ticket, decision: 'deny' },
      new Date(),
    )
    expect(denied.status).toBe(200)
    const to = denied.status === 200 ? new URL(denied.body.redirectTo) : null
    expect(to?.searchParams.get('error')).toBe('access_denied')
    expect(to?.searchParams.has('code')).toBe(false)
    const deniedLine = (await journal())[0]
    expect([deniedLine?.type, deniedLine?.builder]).toEqual(['consent_denied', builder.id])
  })

  it("names who cut another builder's connection, and whose it was", async () => {
    await connect(builder)
    const { docs } = await payload.find({
      collection: 'mcp-connections',
      where: { builder: { equals: builder.id } },
      sort: '-id',
      limit: 1,
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'mcp-connections',
      id: docs[0]?.id as number,
      user: other,
      overrideAccess: false,
    })
    const line = (await journal())[0]
    expect(line?.builder).toBe(other.id)
    expect((line?.details as { owner?: unknown } | undefined)?.owner).toBe(builder.id)
  })

  it('issues no token to a locked builder, by code or by refresh', async () => {
    const { refresh_token } = await connect(other)
    const code = await consent(other)
    const lock = (until: string | null) =>
      payload.update({
        collection: 'builders',
        id: other.id,
        data: { lockUntil: until },
        overrideAccess: true,
        context: { [TRUSTED_LOADER]: true },
      })
    await lock(new Date(Date.now() + 60_000).toISOString())
    try {
      expect((await token({ grant_type: 'refresh_token', refresh_token })).body).toEqual({
        error: 'invalid_grant',
      })
      expect((await exchange(code)).body).toEqual({ error: 'invalid_grant' })
    } finally {
      await lock(null)
    }
  })
})
