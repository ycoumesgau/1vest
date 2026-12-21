import { beforeEach, describe, expect, it, vi } from 'vitest'

// `core`'s answer to a firm's history export stood in for: what BO-51 « Exporter » hands over.
const core = vi.hoisted(() => ({ firms: { historyExport: vi.fn() } }))
vi.mock('../../../../../../lib/core', () => core)
vi.mock('@1vest/portal/server', () => ({
  PATHS: { signIn: '/connexion' },
  locale: async () => 'en',
}))

const { GET, POST } = await import('./route')
const ID = 'f1'
const URL_ = `https://bo.test/partenaires/${ID}/historique/export`
const TAB = `https://bo.test/partenaires/${ID}/historique`
const params = { params: Promise.resolve({ id: ID }) }
const ask = (url = URL_) =>
  POST(
    new Request(url, {
      method: 'POST',
      headers: { 'sec-fetch-site': 'same-origin', origin: 'https://bo.test' },
    }),
    params,
  )

beforeEach(() => {
  core.firms.historyExport.mockReset()
})

describe('BO-51 « Historique » → « Exporter »', () => {
  it('hands over the workbook as `core` wrote it, whatever the tab shows', async () => {
    core.firms.historyExport.mockResolvedValue(
      new Response(new Uint8Array([80, 75, 3, 4]), {
        status: 200,
        headers: {
          'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'content-disposition': 'attachment; filename="history.xlsx"',
        },
      }),
    )
    const response = await ask(`${URL_}?evenement=statements&q=hel`)
    // The tab's filters are not passed: the file holds every line (D3 v201, state 9).
    expect(core.firms.historyExport).toHaveBeenCalledWith(ID, { locale: 'en' })
    expect(response.status).toBe(200)
    expect(response.headers.get('content-disposition')).toBe('attachment; filename="history.xlsx"')
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([80, 75, 3, 4])
  })

  it('exports by POST alone: opened as a link, the tab, and nothing written', async () => {
    const response = await GET(new Request(URL_), params)
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe(TAB)
    expect(core.firms.historyExport).not.toHaveBeenCalled()
  })

  it('starts no export from another site', async () => {
    for (const headers of <Record<string, string>[]>[
      { 'sec-fetch-site': 'cross-site' },
      { 'sec-fetch-site': 'same-site' },
      { origin: 'https://evil.test' },
    ]) {
      const response = await POST(new Request(URL_, { method: 'POST', headers }), params)
      expect(response.headers.get('location')).toBe(TAB)
    }
    expect(core.firms.historyExport).not.toHaveBeenCalled()
  })

  it('sends a signed-out reader to the sign-in', async () => {
    core.firms.historyExport.mockResolvedValue(new Response(null, { status: 401 }))
    const response = await ask()
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('https://bo.test/connexion')
  })

  it('brings the tab back with what failed, refused or `core` down', async () => {
    core.firms.historyExport.mockResolvedValue(new Response(null, { status: 404 }))
    expect((await ask()).headers.get('location')).toBe(`${TAB}?erreur=export`)
    core.firms.historyExport.mockImplementation(async () => {
      throw new Error('down')
    })
    expect((await ask()).headers.get('location')).toBe(`${TAB}?erreur=export`)
  })
})
