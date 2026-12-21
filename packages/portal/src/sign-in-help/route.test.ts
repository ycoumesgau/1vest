import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { authRoutes } from '../routes'

// « Envoyer le message » of « Aide à la connexion » (#1242): the portal's route against a `core`
// that answers what each test says.
type Call = { url: string; headers: Headers; body: string }
let calls: Call[] = []
let answer: { status: number; body?: unknown } = { status: 202, body: { status: 'sent' } }

beforeEach(() => {
  calls = []
  vi.stubEnv('CORE_URL', 'http://core.test')
  vi.stubEnv('PORTAL_KEY', 'k'.repeat(40))
  vi.stubEnv('PARTNER_URL', 'https://partner.test')
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    calls.push({
      url,
      headers: new Headers(init.headers),
      body: typeof init.body === 'string' ? init.body : '',
    })
    return new Response(answer.body === undefined ? null : JSON.stringify(answer.body), {
      status: answer.status,
    })
  })
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  answer = { status: 202, body: { status: 'sent' } }
})

const route = authRoutes('partner').signInHelp
const post = (body: unknown, origin: string | null = 'https://partner.test') => {
  const headers = new Headers({
    'content-type': 'application/json',
    'x-forwarded-for': '203.0.113.7',
  })
  if (origin !== null) headers.set('origin', origin)
  return new Request('https://partner.test/auth/aide', {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}
const result = async (response: Response) => ((await response.json()) as { result: string }).result

describe('« Aide à la connexion », the message', () => {
  it('goes to core anonymously, under the portal’s audience, with the visitor’s address', async () => {
    const response = await route(post({ email: ' a@b.test ', message: 'Rien ne marche.' }))
    expect(await result(response)).toBe('sent')
    expect(calls).toHaveLength(1)
    expect(calls[0]?.url).toBe('http://core.test/v1/auth/partner/help')
    expect(JSON.parse(calls[0]?.body ?? '')).toEqual({
      email: 'a@b.test',
      message: 'Rien ne marche.',
    })
    expect(calls[0]?.headers.has('authorization')).toBe(false)
  })

  it('is refused from another site’s page, or without its two fields, before core', async () => {
    expect(
      (await route(post({ email: 'a@b.test', message: 'x' }, 'https://evil.test'))).status,
    ).toBe(403)
    expect(await result(await route(post({ email: 'a@b.test' })))).toBe('down')
    expect(await result(await route(post('{not json')))).toBe('down')
    expect(calls).toHaveLength(0)
  })

  it('carries back core’s refusals: the fields, the day’s cap, anything else as down', async () => {
    answer = { status: 400, body: { error: 'invalid', fields: { email: 'invalid' } } }
    const fields = (await (await route(post({ email: 'x', message: 'y' }))).json()) as {
      result: string
      fields: Record<string, string>
    }
    expect(fields).toEqual({ result: 'fields', fields: { email: 'invalid' } })
    answer = { status: 429, body: { error: 'daily_cap', feature: 'sign_in_help' } }
    expect(await result(await route(post({ email: 'a@b.test', message: 'y' })))).toBe('capped')
    answer = { status: 409, body: { error: 'gate', gate: 'no_mailbox' } }
    expect(await result(await route(post({ email: 'a@b.test', message: 'y' })))).toBe('down')
  })
})
