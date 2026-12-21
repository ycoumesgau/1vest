// A client message's attachment (D2 v214 state 1) in the viewer (D2 v213 PAR-visionneuse): the
// viewer reads it with `?voir`, which answers a refusal by its bare status; the file passes as an
// attachment under its own name; a download never ends on an error page.
import { afterEach, describe, expect, it, vi } from 'vitest'

const attachment = vi.hoisted(() => vi.fn())
vi.mock('@1vest/portal/server', () => ({ PATHS: { signIn: '/connexion' } }))
vi.mock('../../../../../../../lib/core', () => ({
  partner: { clientMessageAttachment: attachment },
}))

const { GET } = await import('./route')
const call = (query = '') =>
  GET(new Request(`http://p.test/clients/h-1/messages/piece/m-1${query}`), {
    params: Promise.resolve({ id: 'h-1', message: 'm-1' }),
  })

afterEach(() => {
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

describe('GET /clients/{id}/messages/piece/{message}', () => {
  it('passes the file on as an attachment, under its name, for the message asked', async () => {
    attachment.mockResolvedValueOnce({
      status: 200,
      body: { url: 'https://store.test/f', name: 'courrier.pdf', mimeType: 'application/pdf' },
    })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('%PDF', { headers: { 'content-type': 'application/pdf' } })),
    )
    const file = await call('?voir')
    expect(attachment).toHaveBeenCalledWith('h-1', 'm-1')
    expect(file.status).toBe(200)
    expect(file.headers.get('content-disposition')).toContain('attachment; filename="courrier.pdf"')
    expect(file.headers.get('content-type')).toBe('application/pdf')
  })

  it('answers the viewer with the bare status', async () => {
    attachment.mockResolvedValueOnce({ status: 404, body: {} })
    expect((await call('?voir')).status).toBe(404)
    attachment.mockResolvedValueOnce({ status: 503, body: {} })
    expect((await call('?voir')).status).toBe(502)
  })

  it('sends a download that cannot be served where it is explained', async () => {
    const at = async (status: number) => {
      attachment.mockResolvedValueOnce({ status, body: {} })
      const answer = await call()
      return [answer.status, new URL(answer.headers.get('location') ?? '').pathname]
    }
    expect(await at(401)).toEqual([303, '/connexion'])
    expect(await at(404)).toEqual([303, '/introuvable'])
    expect(await at(503)).toEqual([303, '/indisponible'])
  })
})
