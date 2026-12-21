import { describe, expect, it } from 'vitest'
import { bracketOf, proposedFields } from '../domain/clients/prefill'
import { DEFAULT_LISTS } from '../domain/subscriptions/received-reading'
import { mistralPaperEngine, READING_MODEL } from './mistral'

const PDF = Buffer.from('%PDF-1.7\n% demonstration\n')

/** A provider of the test: it answers `content` and keeps what it was sent. */
function provider(content: unknown) {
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
    return new Response(JSON.stringify(body), {
      status: 200,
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

describe('a client form read to pre-fill a new client (PAR-23)', () => {
  it('gives each value with its page and clearness, a civility from the sex', async () => {
    const p = provider({
      sex: at('M', 1),
      lastName: at('ROUVIÈRE', 1),
      firstNames: at('Étienne', 1),
      birthDate: at('1981-07-22', 1, false),
      birthPlace: at('Annecy', 1),
      birthCountry: at('FR', 1),
      nationality: null,
      profession: at('chirurgien-dentiste', 1),
      address: at(
        {
          line1: "8 rue de l'Exemple",
          line2: null,
          postalCode: '69001',
          city: 'Lyon',
          country: 'FR',
        },
        2,
      ),
      email: at('Etienne.Rouviere@exemple-demo.fr', 2),
      mobilePhone: at('06 00 00 00 0?', 2, false),
      income: at({ from: 180000, to: null, written: '180 000 €' }, 3),
      // A range across two brackets proposes nothing.
      netWealth: at({ from: 900000, to: 1200000, written: '900 000 à 1 200 000 €' }, 3),
      financialAssets: at(
        { from: 420000, to: null, written: '420 000 €', handwritten: true },
        3,
        // Read clearly, yet by hand: still « Lecture incertaine ».
        true,
      ),
      origins: at(
        {
          codes: ['savings', 'lottery', 'professional_income', 'savings'],
          written: 'revenus professionnels, épargne, loto',
        },
        3,
      ),
      pageCount: 4,
      pages: [
        { page: 1, title: 'Identité' },
        { page: 2, title: 'Coordonnées' },
        { page: 0, title: 'nowhere' },
      ],
    })
    const engine = mistralPaperEngine({ apiKey: 'k'.repeat(32), fetch: p.fetch })
    const read = await engine.clientForm({ bytes: PDF, mimeType: 'application/pdf' }, DEFAULT_LISTS)
    // The situation is asked in the file's own bands and origins.
    const asked = JSON.stringify(p.sent[0])
    expect(asked.includes('inheritance_or_gift')).toBe(true)
    expect(read.civility).toEqual({ value: 'M.', page: 1, clear: true })
    expect(read.nationality).toBe(null)
    // A page that is no page is dropped.
    expect(read.pages).toEqual([
      { page: 1, title: 'Identité' },
      { page: 2, title: 'Coordonnées' },
    ])
    const fields = proposedFields(read)
    expect(fields.birthDate).toEqual({ value: '1981-07-22', page: 1, confidence: 'uncertain' })
    // A name in capitals is proposed as names are written; a mixed one as it is.
    expect(fields.lastName).toEqual({ value: 'Rouvière', page: 1, confidence: 'clear' })
    expect(fields.firstNames?.value).toBe('Étienne')
    expect(fields.email?.value).toBe('etienne.rouviere@exemple-demo.fr')
    expect(fields.address?.value).toEqual({
      line1: "8 rue de l'Exemple",
      line2: null,
      postalCode: '69001',
      city: 'Lyon',
      country: 'FR',
    })
    // The situation: a band of the list, none out of it, each known origin once.
    expect(fields.incomeBand).toEqual({
      value: '150k_to_300k',
      page: 3,
      confidence: 'clear',
      written: '180 000 €',
    })
    expect(fields.netWealthBand).toBe(null)
    expect(fields.financialAssetsBand?.value).toBe('300k_to_1m')
    expect(fields.financialAssetsBand?.confidence).toBe('uncertain')
    // « Lu page 3 : 420 000 €, manuscrit » (D2 v208): the hand is said, the income's print is not.
    expect(fields.financialAssetsBand?.handwritten).toBe(true)
    expect(fields.financialAssetsBand?.confidence).toBe('uncertain')
    expect('handwritten' in (fields.incomeBand ?? {})).toBe(false)
    // In the file's order, each once; a word that answers none is « Autre ».
    expect(fields.sourceOfFunds?.value).toEqual(['professional_income', 'savings', 'other'])
    expect(fields.sourceOfFunds?.written).toBe('revenus professionnels, épargne, loto')
  })

  it('writes a name in capitals as a name: hyphens, apostrophes and particles', () => {
    const base = proposedFields({
      civility: null,
      lastName: at("D'ARTAGNAN-LE GALL", 1),
      firstNames: at('JEAN-PIERRE', 1),
      birthDate: null,
      birthPlace: null,
      birthCountry: null,
      nationality: null,
      profession: null,
      address: null,
      email: null,
      mobilePhone: null,
      pageCount: 1,
      pages: [],
    })
    expect([base.lastName?.value, base.firstNames?.value]).toEqual([
      "D'Artagnan-Le Gall",
      'Jean-Pierre',
    ])
  })

  it('keeps nothing it cannot use: a false day, an unknown country, no e-mail, a page past the end', () => {
    const fields = proposedFields({
      civility: at('Dr', 1),
      lastName: at('   ', 1),
      firstNames: at('Étienne', 9),
      birthDate: at('1981-02-30', 1),
      birthPlace: null,
      birthCountry: at('XX', 1),
      nationality: at('fr', 1),
      profession: null,
      address: at({ line1: null, line2: null, postalCode: null, city: null, country: 'FR' }, 2),
      email: at('not an address', 2),
      mobilePhone: null,
      pageCount: 4,
      pages: [],
    })
    expect(fields).toEqual({
      civility: null,
      lastName: null,
      // Page 9 of a document of 4: the value stays, its page does not.
      firstNames: { value: 'Étienne', page: null, confidence: 'clear' },
      birthDate: null,
      birthPlace: null,
      birthCountry: null,
      nationality: { value: 'FR', page: 1, confidence: 'clear' },
      profession: null,
      address: null,
      email: null,
      mobilePhone: null,
      incomeBand: null,
      netWealthBand: null,
      financialAssetsBand: null,
      sourceOfFunds: null,
    })
  })
})

describe('an amount read goes to its bracket (D2 v208 `PAR-23-situation`)', () => {
  it('puts an exact bound in the bracket above, past the last bound in the last', () => {
    const income = DEFAULT_LISTS.bands.income
    expect(bracketOf(24_999, income)).toBe('under_25k')
    expect(bracketOf(150_000, income)).toBe('150k_to_300k')
    expect(bracketOf(149_999, income)).toBe('100k_to_150k')
    expect(bracketOf(5_000_000, income)).toBe('over_300k')
    expect(bracketOf(1_000_000, DEFAULT_LISTS.bands.netWealth)).toBe('over_1m')
    // A list BO-94 accepts in its other spellings reads the same.
    const other = ['less_than_50k', '50k_100k', '1.5m_to_3m', 'more_than_3m']
    expect(bracketOf(49_999, other)).toBe('less_than_50k')
    expect(bracketOf(60_000, other)).toBe('50k_100k')
    expect(bracketOf(2_000_000, other)).toBe('1.5m_to_3m')
    expect(bracketOf(3_000_000, other)).toBe('more_than_3m')
  })

  it('reads a high end alone, a low end alone and a range, either way round', () => {
    const amount = (from: number | null, to: number | null, above?: boolean) =>
      proposedFields({
        civility: null,
        lastName: null,
        firstNames: null,
        birthDate: null,
        birthPlace: null,
        birthCountry: null,
        nationality: null,
        profession: null,
        address: null,
        email: null,
        mobilePhone: null,
        income: at({ from, to, written: 'x', above }, 1),
        pageCount: 1,
        pages: [],
      }).incomeBand?.value ?? null
    // « Moins de 25 000 € » is the first bracket; « Moins de 40 000 € » spans two.
    expect(amount(null, 25_000)).toBe('under_25k')
    expect(amount(null, 40_000)).toBe(null)
    // « Plus de 200 000 € » may be 500 000 €: only the open bracket holds it all.
    expect(amount(200_000, null, true)).toBe(null)
    expect(amount(300_000, null, true)).toBe('over_300k')
    expect(amount(450_000, null, true)).toBe('over_300k')
    // A range's high end is its own: « de 50 000 à 150 000 € » stays below 150 000 €.
    expect(amount(100_000, 150_000)).toBe('100k_to_150k')
    expect(amount(150_000, null)).toBe('150k_to_300k')
    // A range written high to low is the same range: across two brackets, nothing.
    expect(amount(320_000, 200_000)).toBe(null)
    expect(amount(200_000, 160_000)).toBe('150k_to_300k')
  })
})
