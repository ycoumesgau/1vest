import { describe, expect, it } from 'vitest'
import { ReadingUnavailable } from '../domain/subscriptions/paper-reading'
import { mistralLibraryEngine } from './library'
import { READING_MODEL } from './mistral'

const PDF = Buffer.from('%PDF-1.7\n% demonstration\n')

/** A provider of the test: it answers `content` (or `status`) and keeps what it was sent. */
function provider(content: unknown, status = 200) {
  const sent: Record<string, unknown>[] = []
  const fetch = (async (_url: string | URL, init?: RequestInit) => {
    sent.push(JSON.parse(String(init?.body)))
    const body = {
      id: 'demo',
      object: 'chat.completion',
      created: 0,
      model: READING_MODEL,
      choices: [
        {
          index: 0,
          message: { role: 'assistant', content: JSON.stringify(content) },
          finish_reason: 'stop',
        },
      ],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    }
    return new Response(JSON.stringify(status === 200 ? body : { message: 'the scan said x' }), {
      status,
      headers: { 'content-type': 'application/json' },
    })
  }) as typeof globalThis.fetch
  return { fetch, sent }
}

const at = <T>(value: T, page: number | null, clear: boolean | null = true) => ({
  value,
  page,
  clear,
})

describe('a document dropped in the library, read (BO-70, BO-71)', () => {
  it('gives each value with its page and clearness, a category from the closed list', async () => {
    const p = provider({
      category: at('annual_report', 1),
      title: at('Rapport annuel 2025', 1),
      fund: at('1vest Capital Europe 3', 1),
      isin: null,
      holder: null,
      subscriptionReference: null,
      periodEnd: at('2025-12-31', 2, false),
      language: at('fr', 1),
      pageCount: 38,
    })
    const read = await mistralLibraryEngine({ apiKey: 'k', fetch: p.fetch }).library({
      bytes: PDF,
      mimeType: 'application/pdf',
    })
    expect(read).toMatchObject({
      category: { value: 'annual_report', page: 1, clear: true },
      fund: { value: '1vest Capital Europe 3', page: 1 },
      periodEnd: { value: '2025-12-31', page: 2, clear: false },
      isin: null,
      pageCount: 38,
    })
    // The model and the page limit of every reading, the scan inline, nothing kept.
    const body = p.sent[0] as { model: string; document_page_limit?: number; messages: unknown[] }
    expect(body.model).toBe(READING_MODEL)
    expect(body.document_page_limit).toBe(8)
    expect(JSON.stringify(body.messages)).toContain('data:application/pdf;base64,')
  })

  it('drops a category out of the list, and never one odd field the whole reading', async () => {
    const p = provider({
      category: at('identity_document', 1),
      title: { value: 12, page: 'one', clear: 'yes' },
      fund: null,
      isin: at('FR1V63091634', 3),
      holder: null,
      subscriptionReference: null,
      periodEnd: null,
      language: at('de', 1),
      pageCount: 3,
    })
    const read = await mistralLibraryEngine({ apiKey: 'k', fetch: p.fetch }).library({
      bytes: PDF,
      mimeType: 'application/pdf',
    })
    expect(read.category).toBe(null)
    expect(read.language).toBe(null)
    expect(read.isin).toMatchObject({ value: 'FR1V63091634', page: 3 })
  })

  it('fails as « reading unavailable », with nothing of the provider’s message', async () => {
    const p = provider(null, 500)
    const reading = mistralLibraryEngine({ apiKey: 'k', fetch: p.fetch }).library({
      bytes: PDF,
      mimeType: 'application/pdf',
    })
    await expect(reading).rejects.toThrow(ReadingUnavailable)
    await expect(reading).rejects.not.toThrow(/scan said/)
  })
})
