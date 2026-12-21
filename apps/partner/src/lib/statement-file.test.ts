// The firm's statements and agreements (PAR-51, PAR-53) as the viewer reads them (D2 v213
// PAR-visionneuse): `core` answers `inline`; the portal always passes an attachment, so
// « Télécharger » saves the file and the page stays.
import { describe, expect, it, vi } from 'vitest'

vi.mock('@1vest/portal/server', () => ({ PATHS: { signIn: '/connexion' } }))
const { statementFile } = await import('./statement-file')

const request = new Request('http://p.test/cabinet/remuneration/s-1/pdf')
const call = (answer: () => Promise<Response>) =>
  statementFile(request, 's-1', '/cabinet/remuneration/s-1/pdf', answer)

describe('statementFile', () => {
  it('passes the PDF core serves inline as an attachment, never sniffed', async () => {
    const answer = await call(
      async () =>
        new Response('%PDF', {
          headers: {
            'content-type': 'application/pdf',
            'content-disposition': 'inline; filename="releve-T3.pdf"',
          },
        }),
    )
    expect([
      answer.status,
      answer.headers.get('content-disposition'),
      answer.headers.get('x-content-type-options'),
      answer.headers.get('cache-control'),
    ]).toEqual([200, 'attachment; filename="releve-T3.pdf"', 'nosniff', 'private, no-store'])
  })

  it('sends each refusal where it is explained', async () => {
    const at = async (status: number) => {
      const answer = await call(async () => new Response(null, { status }))
      return new URL(answer.headers.get('location') ?? '').pathname
    }
    expect(await at(401)).toBe('/connexion')
    expect(await at(403)).toBe('/cabinet/remuneration/s-1')
    expect(await at(404)).toBe('/introuvable')
    expect(await at(503)).toBe('/indisponible')
  })
})
