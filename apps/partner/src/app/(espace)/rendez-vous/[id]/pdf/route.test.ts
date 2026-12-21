// PAR-71 « Exporter en PDF »: the pack's PDF as `core` serves it, or where the adviser is sent
// when it cannot be: signed out, the sign-in; not read yet (409), the page; `core` down,
// « Réessayer »; anything else, « Introuvable ».
import { afterEach, describe, expect, it, vi } from 'vitest'

const pdf = vi.hoisted(() => vi.fn())
vi.mock('@1vest/portal/server', () => ({ PATHS: { signIn: '/connexion' } }))
vi.mock('../../../../../lib/meeting-pack', () => ({
  idOf: (id: string) => id,
  meetingPacks: { pdf },
}))

const { GET } = await import('./route')
const ID = '11111111-1111-4111-8111-111111111111'
const call = () =>
  GET(new Request(`http://p.test/rendez-vous/${ID}/pdf`), { params: Promise.resolve({ id: ID }) })
const where = async () => {
  const answer = await call()
  return [answer.status, new URL(answer.headers.get('location') ?? '', 'http://p.test').pathname]
}

afterEach(() => vi.clearAllMocks())

describe('GET /rendez-vous/{id}/pdf', () => {
  it('serves the PDF to download, never cached', async () => {
    pdf.mockResolvedValueOnce(
      new Response(new Uint8Array([37, 80, 68, 70]), {
        headers: { 'content-type': 'application/pdf', 'content-disposition': 'attachment; x.pdf' },
      }),
    )
    const answer = await call()
    expect([
      answer.status,
      answer.headers.get('content-type'),
      answer.headers.get('content-disposition'),
      answer.headers.get('cache-control'),
      (await answer.arrayBuffer()).byteLength,
    ]).toEqual([200, 'application/pdf', 'attachment; x.pdf', 'private, no-store', 4])
  })

  it('sends each refusal where it is explained', async () => {
    const cases: [number | 'throws', string][] = [
      [401, '/connexion'],
      [409, `/rendez-vous/${ID}`],
      [404, '/introuvable'],
      [403, '/introuvable'],
      [503, '/indisponible'],
      ['throws', '/indisponible'],
    ]
    for (const [status, path] of cases) {
      if (status === 'throws') pdf.mockRejectedValueOnce(new Error('down'))
      else pdf.mockResolvedValueOnce(new Response(null, { status }))
      expect([status, await where()]).toEqual([status, [303, path]])
    }
  })
})
