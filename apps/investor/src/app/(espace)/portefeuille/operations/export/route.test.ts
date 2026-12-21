import { beforeEach, describe, expect, it, vi } from 'vitest'

// `core` stood in for: who is signed in, and what the export answers (a file, null, a throw).
let holder: string | null = 'h-1'
let exported: unknown = null
const asked: unknown[][] = []
vi.mock('@/lib/core', () => ({
  holderId: async () => {
    if (holder === 'throw') throw new Error('core answered 503 to a read')
    return holder
  },
  api: {
    operationsExport: async (...args: unknown[]) => {
      asked.push(args)
      if (exported instanceof Error) throw exported
      return exported
    },
  },
}))
vi.mock('@/lib/text', () => ({ sayer: async () => ({ l: 'fr' }) }))
vi.mock('@1vest/portal/server', () => ({ locale: async () => 'fr' }))

const { GET } = await import('./route')

beforeEach(() => {
  holder = 'h-1'
  exported = null
  asked.length = 0
})

const get = (query: string) =>
  GET(new Request(`https://investor.example/portefeuille/operations/export?${query}`))
const back = (response: Response) => {
  const to = new URL(response.headers.get('location') ?? '')
  return `${to.pathname}?${to.searchParams}`
}

describe('INV-23 the exports (D1 v221 `OperationsExportEchec`)', () => {
  it('serves the file core built, from her filters, as an attachment never sniffed', async () => {
    exported = {
      bytes: new Uint8Array([37, 80, 68, 70]),
      type: 'application/pdf',
      name: 'Releve-operations-2026-11-30.pdf',
    }
    const response = await get('fonds=f-vce&annee=2025&format=pdf&other=x')
    expect(response.status).toBe(200)
    expect(asked).toEqual([['h-1', { fund: 'f-vce', year: '2025' }, 'pdf', 'fr']])
    expect(response.headers.get('content-disposition')).toBe(
      'attachment; filename="Releve-operations-2026-11-30.pdf"',
    )
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(response.headers.get('cache-control')).toBe('private, no-store')
  })

  it('sends a refusal back to the list with its filters, the format and the banner', async () => {
    const response = await get('fonds=f-vce&type=distribution&format=xlsx')
    expect(response.status).toBe(307)
    expect(back(response)).toBe(
      '/portefeuille/operations?fonds=f-vce&type=distribution&export=failed&format=xlsx',
    )
  })

  it('does the same when core fails or cannot be reached, never a page of error', async () => {
    exported = new Error('fetch failed')
    expect(back(await get('format=pdf'))).toBe('/portefeuille/operations?export=failed&format=pdf')
    holder = 'throw'
    expect(back(await get('format=xlsx'))).toBe(
      '/portefeuille/operations?export=failed&format=xlsx',
    )
  })

  it('asks core nothing for a format it does not make, or without a holder', async () => {
    expect(back(await get('format=csv&annee=2025'))).toBe(
      '/portefeuille/operations?annee=2025&export=failed',
    )
    holder = null
    expect(back(await get('format=pdf'))).toBe('/portefeuille/operations?export=failed&format=pdf')
    expect(asked).toEqual([])
  })
})
