import { beforeEach, describe, expect, it, vi } from 'vitest'

// `core`'s answer to the register's export stood in for: what BO-91 « Exporter » hands the reader.
const audit = vi.hoisted(() => ({ registerExport: vi.fn() }))
vi.mock('../../../../../lib/audit', () => audit)
vi.mock('@1vest/portal/server', () => ({
  PATHS: { signIn: '/connexion' },
  locale: async () => 'en',
}))

const { GET, POST } = await import('./route')
const URL_ = 'https://bo.test/administration/journal-d-audit/export'
const ask = () =>
  POST(
    new Request(URL_, {
      method: 'POST',
      headers: { 'sec-fetch-site': 'same-origin', origin: 'https://bo.test' },
    }),
  )

beforeEach(() => {
  audit.registerExport.mockReset()
})

describe('BO-91 « Exporter »', () => {
  it('hands over the workbook as `core` wrote it, in the reader’s language', async () => {
    audit.registerExport.mockResolvedValue(
      new Response(new Uint8Array([80, 75, 3, 4]), {
        status: 200,
        headers: {
          'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'content-disposition': 'attachment; filename="register.xlsx"',
        },
      }),
    )
    const response = await ask()
    expect(audit.registerExport).toHaveBeenCalledWith('en')
    expect(response.status).toBe(200)
    expect(response.headers.get('content-disposition')).toBe('attachment; filename="register.xlsx"')
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([80, 75, 3, 4])
  })

  it('exports by POST alone: opened as a link, the log, and nothing written', async () => {
    const response = GET(new Request(URL_))
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('https://bo.test/administration/journal-d-audit')
    expect(audit.registerExport).not.toHaveBeenCalled()
  })

  it('starts no export from another site', async () => {
    for (const headers of <Record<string, string>[]>[
      { 'sec-fetch-site': 'cross-site' },
      { 'sec-fetch-site': 'same-site' },
      { origin: 'https://evil.test' },
    ]) {
      const response = await POST(new Request(URL_, { method: 'POST', headers }))
      expect(response.headers.get('location')).toBe(
        'https://bo.test/administration/journal-d-audit',
      )
    }
    expect(audit.registerExport).not.toHaveBeenCalled()
  })

  it('sends a signed-out reader to the sign-in', async () => {
    audit.registerExport.mockResolvedValue(new Response(null, { status: 401 }))
    const response = await ask()
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('https://bo.test/connexion')
  })

  it('brings the log back with what failed, refused or `core` down', async () => {
    audit.registerExport.mockResolvedValue(new Response(null, { status: 403 }))
    expect((await ask()).headers.get('location')).toBe(
      'https://bo.test/administration/journal-d-audit?erreur=export',
    )
    audit.registerExport.mockImplementation(async () => {
      throw new Error('down')
    })
    expect((await ask()).headers.get('location')).toBe(
      'https://bo.test/administration/journal-d-audit?erreur=export',
    )
  })
})
