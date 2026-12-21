// A piece (D3 BO-41-visionneuse): the viewer reads it with `?voir` and gets the bare status; a
// download that cannot be served (a link marked `download`, a click for a tab) never ends on a
// blank page: signed out, the sign-in; otherwise the page it was asked from.
import { afterEach, describe, expect, it, vi } from 'vitest'

const document = vi.hoisted(() => vi.fn())
vi.mock('@1vest/portal/server', () => ({ PATHS: { signIn: '/connexion' } }))
vi.mock('../../../lib/core', () => ({ document }))

const { GET } = await import('./route')
const call = (query = '', referer?: string) =>
  GET(new Request(`http://b.test/piece/p-1${query}`, referer ? { headers: { referer } } : {}), {
    params: Promise.resolve({ id: 'p-1' }),
  })
const where = (answer: Response) => {
  const to = new URL(answer.headers.get('location') ?? '')
  return [answer.status, `${to.pathname}${to.search}`]
}

afterEach(() => vi.clearAllMocks())

describe('GET /piece/{id}', () => {
  it('answers the viewer with the bare status, a refusal like an absence', async () => {
    document.mockResolvedValueOnce({ status: 403, body: {} })
    expect((await call('?voir')).status).toBe(404)
    document.mockResolvedValueOnce({ status: 502, body: {} })
    expect((await call('?voir')).status).toBe(502)
  })

  it('sends a download that fails back to its page, or to the sign-in', async () => {
    document.mockResolvedValueOnce({ status: 401, body: {} })
    expect(where(await call())).toEqual([303, '/connexion'])
    document.mockResolvedValueOnce({ status: 404, body: {} })
    expect(where(await call('', 'http://b.test/documents?etat=tous'))).toEqual([
      303,
      '/documents?etat=tous',
    ])
    // Another site, or the file's own address, is never where it goes back to.
    document.mockResolvedValueOnce({ status: 404, body: {} })
    expect(where(await call('', 'https://elsewhere.test/x'))).toEqual([303, '/'])
    document.mockResolvedValueOnce({ status: 503, body: {} })
    expect(where(await call('', 'http://b.test/piece/p-2'))).toEqual([303, '/'])
  })
})
