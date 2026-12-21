import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { GET } from '../app/v1/agreement-model/route'

/**
 * PAR-03 step 3's model of the agreement (D2 v174, #575): anonymous, but for a portal's server
 * only (auth ADR, the named list). Anyone else reads a 404; the PDF reads no data.
 */
const KEY = 'k'.repeat(40)
beforeAll(() => vi.stubEnv('PORTAL_KEY', KEY))
afterAll(() => vi.unstubAllEnvs())
const call = (key?: string, query = '') =>
  GET(
    new Request(`https://core.test/v1/agreement-model${query}`, {
      headers: key ? { 'x-portal-key': key } : {},
    }),
  )

describe('the model of the distribution agreement', () => {
  it('answers a portal’s server with the PDF, in its language', async () => {
    const fr = await call(KEY)
    expect(fr.status).toBe(200)
    expect(fr.headers.get('content-type')).toBe('application/pdf')
    expect(fr.headers.get('content-disposition')).toMatch(
      /^inline; filename="Convention-distribution-modele-\d{4}\.pdf"$/,
    )
    expect(new TextDecoder().decode(new Uint8Array(await fr.arrayBuffer()).slice(0, 5))).toBe(
      '%PDF-',
    )
    const en = await call(KEY, '?locale=en')
    expect(en.headers.get('content-disposition')).toMatch(/filename="Distribution-agreement-/)
  }, 30_000)

  it('is a 404 to any other caller', async () => {
    expect((await call()).status).toBe(404)
    expect((await call(`${KEY}x`)).status).toBe(404)
  })
})
