import { afterEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage, storageHeaders, supabaseStorage, WRITE_TIMEOUT_MS } from './storage'

describe('the Storage headers', () => {
  it('send a secret key as the apikey only, and a legacy JWT key as the bearer too', () => {
    expect(storageHeaders('sb_secret_example')).toEqual({ apikey: 'sb_secret_example' })
    expect(storageHeaders('eyJexample')).toEqual({
      authorization: 'Bearer eyJexample',
      apikey: 'eyJexample',
    })
  })
})

describe('a document core writes itself', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('is posted to its key in the bucket, never over an object that exists', async () => {
    const calls: { url: string; init: RequestInit }[] = []
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push({ url, init })
      return new Response('{}', { status: calls.length === 1 ? 200 : 409 })
    })
    const store = supabaseStorage({
      SUPABASE_URL: 'https://example.supabase.co/',
      SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_example',
    })
    await store.write('holders/h 1/d', Buffer.from('%PDF-'))
    expect(calls[0]?.url).toBe(
      'https://example.supabase.co/storage/v1/object/documents/holders/h%201/d',
    )
    expect([calls[0]?.init.method, calls[0]?.init.headers]).toEqual([
      'POST',
      { apikey: 'sb_secret_example', 'content-type': 'application/pdf', 'x-upsert': 'false' },
    ])
    // A write that never ends is cut, so a slow store does not hold the caller's locks.
    expect(calls[0]?.init.signal instanceof AbortSignal).toBe(true)
    // A refused write fails the call, so its transaction rolls back.
    await expect(store.write('holders/h/d', Buffer.from('%PDF-'))).rejects.toThrow(
      'storage: write 409',
    )
  })

  it('replaces an object only when asked: a demo checkpoint’s own key', async () => {
    const calls: RequestInit[] = []
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      calls.push(init)
      return new Response('{}', { status: 200 })
    })
    const store = supabaseStorage({
      SUPABASE_URL: 'https://example.supabase.co/',
      SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_example',
    })
    await store.write('demo/checkpoints/f.pdf', Buffer.from('%PDF-'), 'application/pdf', true)
    expect((calls[0]?.headers as Record<string, string> | undefined)?.['x-upsert']).toBe('true')
    const memory = memoryStorage()
    await memory.write('demo/k', Buffer.from('a'))
    await memory.write('demo/k', Buffer.from('b'), 'application/pdf', true)
    expect(memory.objects.get('demo/k')?.toString()).toBe('b')
  })

  it('gives up a write after the time it is given: a request’s, or a script’s longer one', async () => {
    vi.stubGlobal(
      'fetch',
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) =>
          init.signal?.addEventListener('abort', () => reject(init.signal?.reason)),
        ),
    )
    const env = {
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_example',
    }
    const started = Date.now()
    const outcome = await supabaseStorage(env, { writeTimeoutMs: 50 })
      .write('generic/F/a.pdf', Buffer.from('%PDF-'))
      .then(
        () => 'written',
        (e: Error) => e.name,
      )
    // A request's write keeps 10 s: a slow store must not hold the transaction's locks longer.
    expect([outcome, Date.now() - started < 2_000, WRITE_TIMEOUT_MS]).toEqual([
      'TimeoutError',
      true,
      10_000,
    ])
  })

  it('is refused in memory over an object that exists, as Supabase refuses it', async () => {
    const store = memoryStorage()
    await store.write('holders/h/d', Buffer.from('%PDF-'))
    await expect(store.write('holders/h/d', Buffer.from('%PDF-'))).rejects.toThrow(
      'storage: write 409',
    )
  })
})

describe('a document removed (PAR-23, read to pre-fill and never kept)', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('is deleted at its key; one already gone is no error, any other refusal is', async () => {
    const calls: { url: string; init: RequestInit }[] = []
    const statuses = [200, 404, 400, 500]
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push({ url, init })
      return new Response('{}', { status: statuses[calls.length - 1] })
    })
    const store = supabaseStorage({
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_example',
    })
    await store.remove('prefill/f/u/k')
    expect([calls[0]?.url, calls[0]?.init.method]).toEqual([
      'https://example.supabase.co/storage/v1/object/documents/prefill/f/u/k',
      'DELETE',
    ])
    await store.remove('prefill/f/u/k')
    await store.remove('prefill/f/u/k')
    await expect(store.remove('prefill/f/u/k')).rejects.toThrow('storage: remove 500')
    const memory = memoryStorage()
    await memory.write('prefill/k', Buffer.from('a'))
    await memory.remove('prefill/k')
    await memory.remove('prefill/k')
    expect(memory.objects.has('prefill/k')).toBe(false)
  })
})
