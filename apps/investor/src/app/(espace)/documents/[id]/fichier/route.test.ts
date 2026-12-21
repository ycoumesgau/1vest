import { afterEach, describe, expect, it, vi } from 'vitest'

const asked: string[] = []
let link: { url: string } | null = null
vi.mock('@/lib/core', () => ({
  api: {
    download: async (id: string) => {
      asked.push(id)
      return link
    },
  },
}))

const { GET } = await import('./route')
const call = (id: string) => GET(new Request('https://x/'), { params: Promise.resolve({ id }) })

describe('a stored document’s bytes for the viewer (#692)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    asked.length = 0
    link = null
  })

  it('passes the PDF through from the address `core` gives, as a PDF never sniffed', async () => {
    link = { url: 'https://storage/signed' }
    const fetched: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      fetched.push(url)
      return new Response('%PDF-1.7 bytes', { headers: { 'content-length': '14' } })
    })
    const res = await call('d-1')
    expect([
      res.status,
      res.headers.get('content-type'),
      res.headers.get('x-content-type-options'),
      res.headers.get('cache-control'),
      await res.text(),
      asked,
      fetched,
    ]).toEqual([
      200,
      'application/pdf',
      'nosniff',
      'private, no-store',
      '%PDF-1.7 bytes',
      ['d-1'],
      ['https://storage/signed'],
    ])
  })

  it('says a photographed piece as the JPEG or PNG it is, anything else as a PDF (16/12)', async () => {
    link = { url: 'https://storage/signed' }
    const typeOf = async (stored: string) => {
      vi.stubGlobal('fetch', async () => new Response('x', { headers: { 'content-type': stored } }))
      const res = await call('d-3')
      return [res.headers.get('content-type'), res.headers.get('x-content-type-options')]
    }
    expect(await typeOf('image/jpeg')).toEqual(['image/jpeg', 'nosniff'])
    expect(await typeOf('image/png; charset=binary')).toEqual(['image/png', 'nosniff'])
    expect(await typeOf('text/html')).toEqual(['application/pdf', 'nosniff'])
    expect(await typeOf('image/svg+xml')).toEqual(['application/pdf', 'nosniff'])
  })

  it('is a 404 when `core` refuses the read, and fetches nothing', async () => {
    const fetched = vi.fn()
    vi.stubGlobal('fetch', fetched)
    const res = await call('d-2')
    expect([res.status, fetched.mock.calls.length]).toEqual([404, 0])
  })

  it('is a 502 when the store does not give the file', async () => {
    link = { url: 'https://storage/signed' }
    vi.stubGlobal('fetch', async () => new Response('Object not found', { status: 400 }))
    expect((await call('d-3')).status).toBe(502)
  })

  it('is a 502 when the store cannot be reached, and asks it fresh, with a time limit', async () => {
    link = { url: 'https://storage/signed' }
    const options: RequestInit[] = []
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      options.push(init)
      throw new TypeError('fetch failed')
    })
    expect((await call('d-4')).status).toBe(502)
    expect([options[0]?.cache, options[0]?.signal instanceof AbortSignal]).toEqual([
      'no-store',
      true,
    ])
  })

  it('limits the wait for the store’s answer, never the transfer that follows', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      link = { url: 'https://storage/signed' }
      let signal: AbortSignal | undefined
      vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
        signal = init.signal ?? undefined
        return new Response('%PDF-1.7 bytes')
      })
      const res = await call('d-5')
      await vi.advanceTimersByTimeAsync(60_000)
      expect([res.status, signal?.aborted]).toEqual([200, false])
      // A store that does not answer is let go at the limit.
      vi.stubGlobal(
        'fetch',
        (_url: string, init: RequestInit) =>
          new Promise((_, refuse) =>
            init.signal?.addEventListener('abort', () => refuse(new Error('aborted'))),
          ),
      )
      const waiting = call('d-6')
      await vi.advanceTimersByTimeAsync(30_000)
      expect((await waiting).status).toBe(502)
    } finally {
      vi.useRealTimers()
    }
  })
})
