import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GET as file, HEAD as fileHead } from './[file]/route'
import { GET as code, HEAD as codeHead } from './code/[token]/route'
import CodeGone from './code/not-found'
import CodeGonePage from './code/page'

// « Ajouter à mon agenda » (lot 7, #439 step 1c): this portal serves its own audience's feed and
// no other, and the QR code's address sends the phone to webcal:// (calendar feed ADR).

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }))

const TOKEN = `${'a'.repeat(22)}.${'b'.repeat(43)}`
const LINK = 'e'.repeat(43)
let fetch: ReturnType<typeof vi.fn>
beforeEach(() => {
  fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  vi.stubEnv('CORE_URL', 'https://core.test')
  vi.stubEnv('PORTAL_KEY', 'k'.repeat(40))
  vi.stubEnv('INVESTOR_URL', 'https://investisseur.test')
  vi.stubEnv('PARTNER_URL', 'https://conseiller.test')
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

const request = () => new Request('https://portal.test/flux-agenda/x')
const feed = (audience: string) =>
  new Response('BEGIN:VCALENDAR', { headers: { 'x-feed-audience': audience } })

describe('the investor portal’s calendar addresses', () => {
  it('serves its own audience’s feed, and no other', async () => {
    fetch.mockResolvedValueOnce(feed('investor'))
    const own = await file(request(), { params: Promise.resolve({ file: `${TOKEN}.ics` }) })
    expect(own.status).toBe(200)
    const [, init] = fetch.mock.calls[0] as unknown as [string, { headers: Record<string, string> }]
    expect(init.headers['x-feed-audience']).toBe('investor')
    fetch.mockResolvedValueOnce(feed('partner'))
    const other = await file(request(), { params: Promise.resolve({ file: `${TOKEN}.ics` }) })
    expect(other.status).toBe(404)
  })

  it('the QR code’s address spends the link and sends the phone to webcal://', async () => {
    fetch.mockResolvedValueOnce(Response.json({ token: TOKEN, audience: 'investor' }))
    const answer = await code(request(), { params: Promise.resolve({ token: LINK }) })
    expect(answer.status).toBe(302)
    expect(answer.headers.get('location')?.startsWith('webcal://')).toBe(true)
  })

  it('a HEAD on either address asks nothing of core', async () => {
    expect((await fileHead()).status).toBe(405)
    expect((await codeHead()).status).toBe(405)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('the page a link that leads nowhere is sent to answers 404, and draws this portal’s words', () => {
    let digest: unknown
    try {
      CodeGonePage()
    } catch (error) {
      digest = (error as { digest?: unknown }).digest
    }
    expect(digest).toBe('NEXT_HTTP_ERROR_FALLBACK;404')
    expect(CodeGone().props.audience).toBe('investor')
  })
})
