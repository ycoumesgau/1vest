// #185: a document goes from the browser to core's signed URL, never through the portal's
// function (Vercel refuses a body above 4.5 MB); the server files it by its key.
import { describe, expect, it, vi } from 'vitest'
import { uploadedIn } from '../lib/documents'
import { carry, type Put, sendToCore } from './send-to-core'

vi.mock('../lib/core', () => ({ partner: {} }))

const place = { holderId: 'h1', subscriptionId: 'o1' }
// Above the 4.5 MB a function takes: the case the browser upload is for.
const big = () =>
  new File([new Uint8Array(6 * 1024 * 1024)], 'declaration.pdf', { type: 'application/pdf' })
const putting = (answer: Awaited<ReturnType<Put>>) =>
  vi.fn<Put>(async (_url, _file, _type, on) => {
    on.progress(100)
    return answer
  })

describe('sendToCore', () => {
  it('asks core for the URL, puts the bytes there with their progress, and keeps the key', async () => {
    const prepare = vi.fn(async () => ({ key: 'holders/h1/k', url: 'https://bucket/k?sig' }))
    const put = putting('ok')
    const progress = vi.fn()
    const file = big()
    const sent = { current: null }
    const uploaded = await sendToCore(file, place, prepare, sent, { progress, put })
    expect(uploaded).toEqual({
      key: 'holders/h1/k',
      mimeType: 'application/pdf',
      title: 'declaration.pdf',
    })
    expect(prepare).toHaveBeenCalledWith(place, {
      mimeType: 'application/pdf',
      sizeBytes: 6 * 1024 * 1024,
    })
    const [url, body, type] = put.mock.calls[0] ?? []
    expect([url, body === file, type]).toEqual(['https://bucket/k?sig', true, 'application/pdf'])
    expect(progress).toHaveBeenCalledWith(100)
    // A form refused before its filing sends the same file once only.
    await sendToCore(file, place, prepare, sent, { progress, put })
    expect([prepare.mock.calls.length, put.mock.calls.length]).toEqual([1, 1])
    // Another file is sent again.
    await sendToCore(big(), place, prepare, sent, { progress, put })
    expect(prepare.mock.calls.length).toBe(2)
  })

  it('says why when core refuses the file, and puts nothing', async () => {
    const put = putting('ok')
    const refused = await sendToCore(
      big(),
      place,
      async () => ({ error: 'too_large' }),
      { current: null },
      { progress: () => undefined, put },
    )
    expect([refused, put.mock.calls.length]).toEqual([{ error: 'too_large' }, 0])
  })

  it('keeps no key when the bytes did not arrive, or were cancelled', async () => {
    for (const [answer, error] of [
      ['failed', 'unavailable'],
      ['cancelled', 'cancelled'],
    ] as const) {
      const sent = { current: null }
      const result = await sendToCore(
        big(),
        place,
        async () => ({ key: 'k', url: 'https://bucket/k' }),
        sent,
        { progress: () => undefined, put: putting(answer) },
      )
      expect([result, sent.current]).toEqual([{ error }, null])
    }
  })
})

describe('the key a form carries', () => {
  it('goes in place of the file, and is read back whole or not at all', () => {
    const form = new FormData()
    form.set('report', big())
    carry(form, 'report', { key: 'k', mimeType: 'application/pdf', title: 'd.pdf' })
    expect(form.has('report')).toBe(false)
    expect(uploadedIn(form, 'report')).toEqual({
      key: 'k',
      mimeType: 'application/pdf',
      title: 'd.pdf',
    })
    form.delete('reportTitle')
    expect(uploadedIn(form, 'report')).toBe(null)
  })
})
