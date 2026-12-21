// A client's or the firm's stored document (D2 v213 PAR-visionneuse): the viewer reads it with
// `?voir`, which answers a refusal by its bare status; a download asked from a row never ends on
// an error page: signed out, the sign-in; refused, « introuvable »; `core` or the store down,
// « Réessayer ».
import { afterEach, describe, expect, it, vi } from 'vitest'

const download = vi.hoisted(() => vi.fn())
vi.mock('@1vest/portal/server', () => ({ PATHS: { signIn: '/connexion' } }))
vi.mock('../../../lib/core', () => ({ partner: { download } }))

const { GET } = await import('./route')
const call = (query = '') =>
  GET(new Request(`http://p.test/telecharger/d-1${query}`), {
    params: Promise.resolve({ id: 'd-1' }),
  })

afterEach(() => vi.clearAllMocks())

describe('GET /telecharger/{id}', () => {
  it('answers the viewer with the bare status', async () => {
    download.mockResolvedValueOnce({ status: 403, body: {} })
    expect((await call('?voir')).status).toBe(404)
    download.mockResolvedValueOnce({ status: 503, body: {} })
    expect((await call('?voir')).status).toBe(502)
    download.mockResolvedValueOnce({ status: 401, body: {} })
    expect((await call('?voir')).status).toBe(401)
  })

  it('sends a download that cannot be served where it is explained', async () => {
    const at = async (status: number) => {
      download.mockResolvedValueOnce({ status, body: {} })
      const answer = await call()
      return [answer.status, new URL(answer.headers.get('location') ?? '').pathname]
    }
    expect(await at(401)).toEqual([303, '/connexion'])
    expect(await at(403)).toEqual([303, '/introuvable'])
    expect(await at(404)).toEqual([303, '/introuvable'])
    expect(await at(503)).toEqual([303, '/indisponible'])
  })
})
