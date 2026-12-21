import { describe, expect, it } from 'vitest'
import { ReadingUnavailable } from '../domain/subscriptions/paper-reading'
import {
  HOLDINGS_MAX_LINES,
  HOLDINGS_PAGE_LIMIT,
  mistralHoldingsEngine,
  PRINTED_MAX,
} from './holdings'
import { READING_BASE_URL, READING_MODEL } from './mistral'
import { mistralTranslator, TranslationUnavailable } from './translation'

const PDF = Buffer.from('%PDF-1.7\n% demonstration\n')

/** A provider of the test: it answers `content` (JSON, or text as is) and keeps what it was sent. */
function provider(content: unknown, status = 200) {
  const sent: { url: string; body: Record<string, unknown> }[] = []
  const fetch = (async (url: string | URL, init?: RequestInit) => {
    sent.push({ url: String(url), body: JSON.parse(String(init?.body)) })
    const body =
      status === 200
        ? {
            id: 'demo',
            object: 'chat.completion',
            created: 0,
            model: READING_MODEL,
            choices: [
              {
                index: 0,
                message: {
                  role: 'assistant',
                  content: typeof content === 'string' ? content : JSON.stringify(content),
                },
                finish_reason: 'stop',
              },
            ],
            usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
          }
        : { message: 'the report said: Wilavald, 18,5 %' }
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    })
  }) as typeof globalThis.fetch
  return { fetch, sent }
}

const KEY = 'k'.repeat(32)

describe('the reading of a report by Mistral (BO-63 import)', () => {
  it('sends the report inline to the EU endpoint, reading its long pages, and gives basis points', async () => {
    const p = provider({
      asOf: '2026-06-30',
      basis: 'portfolio_value',
      basisPage: '2',
      basisText: ' en % de la  valeur du portefeuille ',
      lines: [
        {
          name: ' Wilavald ',
          sector: 'Smart City',
          country: 'Allemagne',
          weightPercent: '18,5',
          activity: 'Technologies de véhicules autonomes',
          page: 3,
          pageLast: 4,
          doubt: 'weight_chart',
        },
        { name: 'Agrivane', sector: 'Marketplace', page: '3', doubt: 'unsure' },
      ],
    })
    const read = await mistralHoldingsEngine({ apiKey: KEY, fetch: p.fetch }).report({
      bytes: PDF,
      mimeType: 'application/pdf',
    })
    expect(read).toEqual({
      asOf: '2026-06-30',
      basis: 'portfolio_value',
      basisPage: 2,
      basisText: 'en % de la valeur du portefeuille',
      lines: [
        {
          name: 'Wilavald',
          sector: 'Smart City',
          country: 'Allemagne',
          weightBp: 1850,
          activity: 'Technologies de véhicules autonomes',
          page: 3,
          pageLast: 4,
          doubt: 'weight_chart',
        },
        // What the report does not print stays null; a doubt outside the codes is none.
        {
          name: 'Agrivane',
          sector: 'Marketplace',
          country: null,
          weightBp: null,
          activity: null,
          page: 3,
          pageLast: null,
          doubt: null,
        },
      ],
    })
    const [call] = p.sent
    expect(call?.url).toBe(`${READING_BASE_URL}/chat/completions`)
    expect(call?.body.model).toBe(READING_MODEL)
    expect(call?.body.document_page_limit).toBe(HOLDINGS_PAGE_LIMIT)
    const parts = (
      (call?.body.messages ?? []) as { content: { type: string; document_url?: string }[] }[]
    ).flatMap((m) => m.content)
    expect(parts.find((x) => x.type === 'document_url')?.document_url).toBe(
      `data:application/pdf;base64,${PDF.toString('base64')}`,
    )
  })

  it('keeps a date, a basis, weights and pages only within their bounds, and so many lines', async () => {
    const p = provider({
      asOf: '30/06/2026',
      basis: 'cost',
      lines: [
        { name: 'A', weightPercent: 120, page: 0, pageLast: 2 },
        { name: 'B', weightPercent: -1, page: 5, pageLast: 4 },
        { name: '  ', weightPercent: 1 },
        ...Array.from({ length: HOLDINGS_MAX_LINES + 5 }, (_, i) => ({ name: `L${i}` })),
      ],
    })
    const read = await mistralHoldingsEngine({ apiKey: KEY, fetch: p.fetch }).report({
      bytes: PDF,
      mimeType: 'application/pdf',
    })
    expect(read.asOf).toBeNull()
    expect(read.basis).toBeNull()
    expect(read.lines[0]).toMatchObject({ name: 'A', weightBp: null, page: null, pageLast: null })
    expect(read.lines[1]).toMatchObject({ name: 'B', weightBp: null, page: 5, pageLast: null })
    // The nameless line is dropped; the table is read to its cap.
    expect(read.lines.length).toBe(HOLDINGS_MAX_LINES - 1)
  })

  it('never cuts a printed text: one too long is dropped and the line said to check', async () => {
    const long = `${'Plateforme '.repeat(60)}`.trim()
    expect(long.length > PRINTED_MAX).toBe(true)
    const published = 'x'.repeat(PRINTED_MAX)
    const p = provider({
      asOf: '2026-02-30',
      basis: 'nav',
      basisPage: 1,
      basisText: 'en % de l’actif net',
      lines: [
        { name: 'A', activity: long, sector: 'Fintech', doubt: 'name' },
        { name: 'B', activity: published },
        { name: 'N'.repeat(PRINTED_MAX + 1) },
      ],
    })
    const read = await mistralHoldingsEngine({ apiKey: KEY, fetch: p.fetch }).report({
      bytes: PDF,
      mimeType: 'application/pdf',
    })
    // A day the calendar does not have is no date.
    expect(read.asOf).toBeNull()
    expect(read.basis).toBe('nav')
    expect(read.lines[0]).toMatchObject({ activity: null, sector: 'Fintech', doubt: 'activity' })
    // A text at the ceiling is kept whole; a name too long, the line is not read.
    expect(read.lines[1]?.activity).toBe(published)
    expect(read.lines.length).toBe(2)
  })

  it('keeps a basis only with the page and the words that say it (D3 v158)', async () => {
    const read = (r: Record<string, unknown>) =>
      mistralHoldingsEngine({ apiKey: KEY, fetch: provider({ lines: [], ...r }).fetch }).report({
        bytes: PDF,
        mimeType: 'application/pdf',
      })
    const words = 'en % de l’actif net'
    expect(await read({ basis: 'nav', basisPage: 3, basisText: words })).toMatchObject({
      basis: 'nav',
      basisPage: 3,
      basisText: words,
    })
    const none = { basis: null, basisPage: null, basisText: null }
    expect(await read({ basis: 'nav', basisPage: null, basisText: words })).toMatchObject(none)
    expect(await read({ basis: 'nav', basisPage: 0, basisText: words })).toMatchObject(none)
    expect(await read({ basis: 'nav', basisPage: 3, basisText: '  ' })).toMatchObject(none)
    expect(
      await read({ basis: 'nav', basisPage: 3, basisText: 'x'.repeat(PRINTED_MAX + 1) }),
    ).toMatchObject(none)
    // Words and a page without a basis among the codes are not kept either.
    expect(await read({ basis: 'cost', basisPage: 3, basisText: words })).toMatchObject(none)
  })

  it('fails without a word of the provider’s message', async () => {
    const error = await mistralHoldingsEngine({ apiKey: KEY, fetch: provider({}, 500).fetch })
      .report({ bytes: PDF, mimeType: 'application/pdf' })
      .catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ReadingUnavailable)
    expect(String((error as Error).message).includes('Wilavald')).toBe(false)
  })
})

describe('the machine translation of an activity by Mistral', () => {
  it('asks the EU endpoint with the French alone, and gives the English on one line', async () => {
    const p = provider('« Autonomous vehicle\n technologies »')
    const english = await mistralTranslator({ apiKey: KEY, fetch: p.fetch }).translate(
      'Technologies de véhicules autonomes',
    )
    expect(english).toBe('Autonomous vehicle technologies')
    const [call] = p.sent
    expect(call?.url).toBe(`${READING_BASE_URL}/chat/completions`)
    expect(call?.body.model).toBe(READING_MODEL)
    const messages = (call?.body.messages ?? []) as { role: string; content: unknown }[]
    expect(JSON.stringify(messages.find((m) => m.role === 'user')?.content)).toBe(
      JSON.stringify([{ type: 'text', text: 'Technologies de véhicules autonomes' }]),
    )
    expect(messages.some((m) => m.role === 'system')).toBe(true)
  })

  it('gives the English of a long published French, up to twice its length', async () => {
    const french = 'Plateforme de gestion de la relation client '.repeat(6).trim()
    const english = 'Customer relationship management platform '.repeat(6).trim()
    expect(english.length > 200).toBe(true)
    const p = provider(english)
    expect(await mistralTranslator({ apiKey: KEY, fetch: p.fetch }).translate(french)).toBe(english)
    const twice = provider('x'.repeat(2 * french.length + 1))
    const error = await mistralTranslator({ apiKey: KEY, fetch: twice.fetch })
      .translate(french)
      .catch((e: unknown) => e)
    expect(error).toBeInstanceOf(TranslationUnavailable)
  })

  it('fails on a provider’s error, an empty answer or one longer than the English may be', async () => {
    for (const p of [provider('', 500), provider('  '), provider('x'.repeat(201))]) {
      const error = await mistralTranslator({ apiKey: KEY, fetch: p.fetch })
        .translate('Logiciels')
        .catch((e: unknown) => e)
      expect(error).toBeInstanceOf(TranslationUnavailable)
    }
  })
})
