import { describe, expect, it } from 'vitest'
import { ReadingUnavailable } from '../domain/subscriptions/paper-reading'
import { DEFAULT_LISTS } from '../domain/subscriptions/received-reading'
import { mistralPaperEngine, READING_BASE_URL, READING_MODEL } from './mistral'

const PDF = Buffer.from('%PDF-1.7\n% demonstration\n')

/** A provider of the test: it answers `content` and keeps what it was sent. */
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
                message: { role: 'assistant', content: JSON.stringify(content) },
                finish_reason: 'stop',
              },
            ],
            usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
          }
        : { message: 'the scan said: Thibault Lescure' }
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    })
  }) as typeof globalThis.fetch
  return { fetch, sent }
}

describe('the reading by Mistral', () => {
  it('sends the scan inline to the EU endpoint, and gives cents, basis points and days', async () => {
    const p = provider({
      subscriber: 'LESCURE Thibault',
      fund: 'VCE 3',
      shareClass: 'A',
      amountEuros: 35000.5,
      entryFeePercent: 3,
      signed: true,
      signedOn: '2026-11-29',
      receivedOn: '30/11/2026',
      pageCount: 4,
      pages: { subscriber: 1, fundAndClass: 1, amountAndFees: 2, signature: 4, receivedOn: 4 },
    })
    const engine = mistralPaperEngine({ apiKey: 'k'.repeat(32), fetch: p.fetch })
    expect(await engine.form({ bytes: PDF, mimeType: 'application/pdf' })).toEqual({
      subscriber: 'LESCURE Thibault',
      fund: 'VCE 3',
      shareClass: 'A',
      amount: 3_500_050,
      entryFeeBp: 300,
      signed: true,
      signedOn: '2026-11-29',
      // Not a day as asked: left to the adviser.
      receivedOn: null,
      pageCount: 4,
      pages: { subscriber: 1, fundAndClass: 1, amountAndFees: 2, signature: 4, receivedOn: 4 },
    })
    const [call] = p.sent
    expect(call?.url).toBe(`${READING_BASE_URL}/chat/completions`)
    // The dictation's EU host, and no other (inference ADR).
    expect(READING_BASE_URL).toBe('https://api.eu.mistral.ai/v1')
    expect(call?.body.model).toBe(READING_MODEL)
    const parts = (
      (call?.body.messages ?? []) as { content: { type: string; document_url?: string }[] }[]
    ).flatMap((m) => m.content)
    const doc = parts.find((x) => x.type === 'document_url')
    expect(doc?.document_url).toBe(`data:application/pdf;base64,${PDF.toString('base64')}`)
  })

  it('reads a mandate', async () => {
    const p = provider({
      holder: 'Thibault Lescure',
      iban: 'FR76 3000 4000',
      signed: null,
      signedOn: '2026-11-29',
      pageCount: 1,
    })
    const engine = mistralPaperEngine({ apiKey: 'k'.repeat(32), fetch: p.fetch })
    expect(await engine.mandate({ bytes: PDF, mimeType: 'application/pdf' })).toEqual({
      holder: 'Thibault Lescure',
      iban: 'FR76 3000 4000',
      signed: null,
      signedOn: '2026-11-29',
      pageCount: 1,
    })
  })

  it('names the kind of an evidence only among the codes, and keeps the rest of it (#336)', async () => {
    const p = provider({
      kind: 'facture',
      sourceOfFunds: ['property_sale', 'loterie'],
      sourceOfFundsDetail: 'Vente d’un appartement.',
    })
    const engine = mistralPaperEngine({ apiKey: 'k'.repeat(32), fetch: p.fetch })
    expect(await engine.evidence({ bytes: PDF, mimeType: 'application/pdf' })).toEqual({
      kind: null,
      sourceOfFunds: ['property_sale'],
      sourceOfFundsDetail: 'Vente d’un appartement.',
    })
  })

  it('reads an evidence of the origin of the funds', async () => {
    const p = provider({
      kind: 'sale_certificate',
      sourceOfFunds: ['property_sale'],
      sourceOfFundsDetail: 'Vente d’un appartement.',
    })
    const engine = mistralPaperEngine({ apiKey: 'k'.repeat(32), fetch: p.fetch })
    expect(await engine.evidence({ bytes: PDF, mimeType: 'application/pdf' })).toEqual({
      kind: 'sale_certificate',
      sourceOfFunds: ['property_sale'],
      sourceOfFundsDetail: 'Vente d’un appartement.',
    })
  })

  it('reads the message the middle office filed: its day, and the address as written', async () => {
    const address = {
      line1: '12 rue des Lilas',
      line2: null,
      postalCode: '69003',
      city: 'Lyon',
      country: 'FR',
    }
    const p = provider({
      sentOn: '28/11/2026',
      address,
      phone: null,
      situation: null,
      proof: null,
    })
    const engine = mistralPaperEngine({ apiKey: 'k'.repeat(32), fetch: p.fetch })
    // A day not written as `YYYY-MM-DD` is no day.
    expect(
      await engine.received({ bytes: PDF, mimeType: 'application/pdf' }, DEFAULT_LISTS),
    ).toEqual({
      sentOn: null,
      address,
      phone: null,
      situation: null,
      proof: null,
      residences: null,
      identity: null,
      rib: null,
      sentTime: null,
      sentOffset: null,
      quotes: null,
      taxNotice: null,
      contents: null,
    })
    const dated = provider({
      sentOn: '2026-11-28',
      address: null,
      phone: null,
      situation: null,
      proof: null,
    })
    expect(
      await mistralPaperEngine({ apiKey: 'k'.repeat(32), fetch: dated.fetch }).received(
        { bytes: PDF, mimeType: 'application/pdf' },
        DEFAULT_LISTS,
      ),
    ).toMatchObject({ sentOn: '2026-11-28', address: null })
    const failing = provider({}, 500)
    const error = await mistralPaperEngine({ apiKey: 'k'.repeat(32), fetch: failing.fetch })
      .received({ bytes: PDF, mimeType: 'application/pdf' }, DEFAULT_LISTS)
      .catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ReadingUnavailable)
    expect(String((error as Error).message).includes('Lescure')).toBe(false)
  })

  it('reads the mobile and the situation, among the codes the blocks accept now', async () => {
    const situation = {
      professionalStatus: 'executive',
      profession: 'Directrice financière',
      sector: 'naf_k',
      company: 'Brasserie Vasseur',
      incomeBand: '100k_to_150k',
      netWealthBand: '300k_to_1m',
      financialAssetsBand: '150k_to_300k',
      debtServiceBand: 'none',
      sourceOfFunds: ['professional_income', 'savings'],
      sourceOfFundsDetail: 'Revenus de son activité et épargne.',
    }
    const proof = {
      type: 'energy_bill',
      date: '05/11/2026',
      name: 'Mme Camille Vasseur',
      line1: '12 rue des Lilas',
      postalCode: '69003',
      city: 'Lyon',
    }
    const p = provider({
      sentOn: '2026-11-28',
      address: null,
      phone: '06 12 34 56 78',
      situation,
      proof,
    })
    const engine = mistralPaperEngine({ apiKey: 'k'.repeat(32), fetch: p.fetch })
    // BO-94 may change a band: the codes asked are the lists given, not the defaults.
    const lists = {
      ...DEFAULT_LISTS,
      bands: { ...DEFAULT_LISTS.bands, income: ['under_40k', '100k_to_150k'] },
    }
    expect(await engine.received({ bytes: PDF, mimeType: 'application/pdf' }, lists)).toEqual({
      sentOn: '2026-11-28',
      address: null,
      phone: '06 12 34 56 78',
      situation,
      // A date not written as asked is none.
      proof: { ...proof, date: null },
      // No residence, piece or RIB given by the provider: none.
      residences: null,
      identity: null,
      rib: null,
      sentTime: null,
      sentOffset: null,
      quotes: null,
      taxNotice: null,
      contents: null,
    })
    const asked = JSON.stringify(p.sent[0]?.body)
    expect([asked.includes('under_40k'), asked.includes('under_25k')]).toEqual([true, false])
  })

  it('keeps the reading when the model answers a code out of the lists, or no origin', async () => {
    // The provider does not hold the model to the codes: one word out of them must not lose the
    // day and the address (the reading keeps a code of the list only, `received-reading.ts`).
    const p = provider({
      sentOn: '2026-11-28',
      address: {
        line1: '12 rue des Lilas',
        line2: null,
        postalCode: '69003',
        city: 'Lyon',
        country: 'FR',
      },
      phone: null,
      situation: {
        professionalStatus: 'astronaut',
        profession: null,
        sector: null,
        company: null,
        incomeBand: null,
        netWealthBand: 'a lot',
        financialAssetsBand: null,
        debtServiceBand: null,
        sourceOfFunds: null,
        sourceOfFundsDetail: null,
      },
      proof: {
        type: 'a postcard',
        date: null,
        name: null,
        line1: null,
        postalCode: null,
        city: null,
      },
    })
    const engine = mistralPaperEngine({ apiKey: 'k'.repeat(32), fetch: p.fetch })
    const read = await engine.received({ bytes: PDF, mimeType: 'application/pdf' }, DEFAULT_LISTS)
    expect([read.sentOn, read.address?.city]).toEqual(['2026-11-28', 'Lyon'])
    expect([read.situation?.netWealthBand, read.situation?.sourceOfFunds]).toEqual(['a lot', []])
  })

  it('reads an identity piece and a RIB received, its sex as a civility (D3 v133)', async () => {
    const identity = {
      type: 'passport',
      number: '19AB12345',
      issuedOn: '15/03/2021',
      expiresOn: '2031-03-14',
      issuingCountry: 'FR',
      sex: 'F',
      lastName: 'VASSEUR',
      firstNames: 'Camille',
      birthDate: '1979-06-02',
      birthPlace: 'Lyon',
      birthCountry: 'FR',
      nationality: 'FR',
    }
    const rib = {
      iban: 'FR76 3000 6000 0112 3456 7890 189',
      bic: 'AGRIFRPP',
      accountHolder: 'C. Vasseur',
    }
    const p = provider({
      sentOn: null,
      address: null,
      phone: null,
      situation: null,
      proof: null,
      identity,
      rib,
    })
    const engine = mistralPaperEngine({ apiKey: 'k'.repeat(32), fetch: p.fetch })
    const read = await engine.received({ bytes: PDF, mimeType: 'application/pdf' }, DEFAULT_LISTS)
    const { sex: _sex, ...rest } = identity
    expect([read.identity, read.rib]).toEqual([
      // A day not written as asked is none.
      { ...rest, issuedOn: null, civility: 'Mme', sides: null },
      rib,
    ])
  })

  it('reads the hour, the sentences quoted, a tax notice’s years and what the piece holds', async () => {
    const p = provider({
      sentOn: '2026-11-12',
      sentTime: '09:02',
      sentOffset: '+01:00',
      address: null,
      phone: null,
      situation: null,
      proof: null,
      identity: { type: 'identity_card', sides: 'both' },
      quotes: { situation: 'Je suis à la retraite depuis le 1er novembre.' },
      // A year or a count written as digits is the number.
      taxNotice: { noticeYear: '2026', incomeYear: 2025 },
      contents: { pageCount: '2', parts: ['letter', 'tax_notice'] },
    })
    const engine = mistralPaperEngine({ apiKey: 'k'.repeat(32), fetch: p.fetch })
    const read = await engine.received({ bytes: PDF, mimeType: 'application/pdf' }, DEFAULT_LISTS)
    expect([read.sentTime, read.sentOffset, read.identity?.sides, read.quotes]).toEqual([
      '09:02',
      '+01:00',
      'both',
      { situation: 'Je suis à la retraite depuis le 1er novembre.', origin: null },
    ])
    expect([read.taxNotice, read.contents]).toEqual([
      { noticeYear: 2026, incomeYear: 2025 },
      { pageCount: 2, parts: ['letter', 'tax_notice'] },
    ])
    // A count that is no whole number is none; the parts left out are none.
    const odd = provider({
      sentOn: null,
      address: null,
      phone: null,
      situation: null,
      proof: null,
      taxNotice: { noticeYear: 'deux mille' },
      contents: { pageCount: 1.5 },
    })
    const again = await mistralPaperEngine({ apiKey: 'k'.repeat(32), fetch: odd.fetch }).received(
      { bytes: PDF, mimeType: 'application/pdf' },
      DEFAULT_LISTS,
    )
    expect([again.taxNotice, again.contents, again.sentTime]).toEqual([
      { noticeYear: null, incomeYear: null },
      { pageCount: null, parts: [] },
      null,
    ])
    // The ask names the parts the piece may hold.
    expect(JSON.stringify(odd.sent[0]?.body).includes('tax_notice')).toBe(true)
  })

  it('keeps the reading when what only helps check comes in the wrong type', async () => {
    const p = provider({
      sentOn: '2026-11-12',
      sentTime: 902,
      sentOffset: 1,
      address: null,
      phone: null,
      situation: null,
      proof: null,
      identity: { type: 'identity_card', sides: ['front', 'back'] },
      quotes: { situation: ['Je suis à la retraite.'] },
      taxNotice: { noticeYear: { year: 2026 } },
      contents: { pageCount: 2, parts: ['letter', null, 3] },
    })
    const read = await mistralPaperEngine({ apiKey: 'k'.repeat(32), fetch: p.fetch }).received(
      { bytes: PDF, mimeType: 'application/pdf' },
      DEFAULT_LISTS,
    )
    expect([read.sentOn, read.identity?.type, read.sentTime, read.sentOffset]).toEqual([
      '2026-11-12',
      'identity_card',
      null,
      null,
    ])
    expect([read.identity?.sides, read.quotes, read.taxNotice, read.contents]).toEqual([
      null,
      { situation: null, origin: null },
      { noticeYear: null, incomeYear: null },
      { pageCount: 2, parts: ['letter'] },
    ])
    // A whole object of the wrong type is none too.
    const odd = provider({
      sentOn: '2026-11-12',
      address: null,
      phone: null,
      situation: null,
      proof: null,
      quotes: 'Je suis à la retraite.',
      taxNotice: 2026,
      contents: { parts: 'letter' },
    })
    const again = await mistralPaperEngine({ apiKey: 'k'.repeat(32), fetch: odd.fetch }).received(
      { bytes: PDF, mimeType: 'application/pdf' },
      DEFAULT_LISTS,
    )
    expect([again.sentOn, again.quotes, again.taxNotice, again.contents]).toEqual([
      '2026-11-12',
      null,
      null,
      { pageCount: null, parts: [] },
    ])
  })

  it('reads the countries of tax residence and their numbers, as written (#340)', async () => {
    const residences = [
      { country: 'FR', tin: '12 34 567 890 123' },
      { country: null, tin: null },
    ]
    const p = provider({
      sentOn: null,
      address: null,
      phone: null,
      situation: null,
      proof: null,
      residences,
    })
    const engine = mistralPaperEngine({ apiKey: 'k'.repeat(32), fetch: p.fetch })
    const read = await engine.received({ bytes: PDF, mimeType: 'application/pdf' }, DEFAULT_LISTS)
    // As written; the reading keeps a country the file knows (`received-reading.ts`).
    expect(read.residences).toEqual([
      { country: 'FR', tin: '12 34 567 890 123' },
      { country: '', tin: null },
    ])
  })

  it('keeps the reading when an answer leaves a nested key out, or writes a number as digits', async () => {
    const p = provider({
      sentOn: '2026-11-28',
      address: null,
      phone: null,
      situation: null,
      proof: null,
      residences: [{ country: 'FR' }, { country: 'BE', tin: 12345678901 }],
      identity: { type: 'passport', number: '19AB12345' },
      rib: { iban: 'FR76 3000 6000 0112 3456 7890 189' },
    })
    const engine = mistralPaperEngine({ apiKey: 'k'.repeat(32), fetch: p.fetch })
    const read = await engine.received({ bytes: PDF, mimeType: 'application/pdf' }, DEFAULT_LISTS)
    expect([read.sentOn, read.residences, read.identity?.issuedOn]).toEqual([
      '2026-11-28',
      [
        { country: 'FR', tin: null },
        { country: 'BE', tin: '12345678901' },
      ],
      null,
    ])
    expect([read.identity?.civility, read.identity?.number, read.rib]).toEqual([
      null,
      '19AB12345',
      { iban: 'FR76 3000 6000 0112 3456 7890 189', bic: null, accountHolder: null },
    ])
  })

  it('reads a RIB: its IBAN, BIC and holder as written', async () => {
    const p = provider({
      iban: 'FR29 0000 0000 0000 0000 0001 234',
      bic: null,
      accountHolder: 'C. Vasseur',
    })
    const engine = mistralPaperEngine({ apiKey: 'k'.repeat(32), fetch: p.fetch })
    expect(await engine.rib({ bytes: PDF, mimeType: 'application/pdf' })).toEqual({
      iban: 'FR29 0000 0000 0000 0000 0001 234',
      bic: null,
      accountHolder: 'C. Vasseur',
    })
    expect(JSON.stringify(p.sent[0]?.body).includes('RIB')).toBe(true)
  })

  it('reads an identity piece: the sex written gives the civility, a day not as asked gives none', async () => {
    const piece = {
      type: 'passport',
      number: 'DEMO00123',
      issuedOn: '2026-11-02',
      expiresOn: '01/11/2036',
      issuingCountry: 'FR',
      sex: 'F',
      lastName: 'MORVAN',
      firstNames: 'Élise Anne',
      birthDate: '1984-04-03',
      birthPlace: 'Rennes',
      birthCountry: 'FR',
      nationality: 'FR',
    }
    const p = provider(piece)
    const engine = mistralPaperEngine({ apiKey: 'k'.repeat(32), fetch: p.fetch })
    const scan = { bytes: PDF, mimeType: 'application/pdf' }
    const { sex: _, ...rest } = piece
    expect(await engine.identity(scan)).toEqual({
      ...rest,
      expiresOn: null,
      civility: 'Mme',
      sides: null,
    })
    // The face the image shows (D2 v184 `PAR-26-aide` 18 b); a word out of the list gives none.
    const back = provider({ ...piece, sides: 'back' })
    expect(
      (await mistralPaperEngine({ apiKey: 'k'.repeat(32), fetch: back.fetch }).identity(scan))
        .sides,
    ).toBe('back')
    const odd = provider({ ...piece, sides: 'verso' })
    expect(
      (await mistralPaperEngine({ apiKey: 'k'.repeat(32), fetch: odd.fetch }).identity(scan)).sides,
    ).toBe(null)
    const male = provider({ ...piece, sex: 'M' })
    expect(
      (await mistralPaperEngine({ apiKey: 'k'.repeat(32), fetch: male.fetch }).identity(scan))
        .civility,
    ).toBe('M.')
    const none = provider({ ...piece, sex: null })
    expect(
      (await mistralPaperEngine({ apiKey: 'k'.repeat(32), fetch: none.fetch }).identity(scan))
        .civility,
    ).toBe(null)
  })

  it('reads a proof of residence: its kind among the codes, a day not as asked gives none', async () => {
    const proof = {
      type: 'residence_certificate',
      country: 'BE',
      name: 'Albane Ravier',
      date: '2026-11-14',
    }
    const p = provider(proof)
    const scan = { bytes: PDF, mimeType: 'application/pdf' }
    expect(
      await mistralPaperEngine({ apiKey: 'k'.repeat(32), fetch: p.fetch }).residence(scan),
    ).toEqual(proof)
    // The proof's kinds are the drop zone's (D2 v173 `PAR-26-suite` state 4), asked by their codes.
    expect(JSON.stringify(p.sent[0]?.body).includes('tax_notice')).toBe(true)
    const odd = provider({ ...proof, date: '14/11/2026' })
    expect(
      (await mistralPaperEngine({ apiKey: 'k'.repeat(32), fetch: odd.fetch }).residence(scan)).date,
    ).toBe(null)
  })

  it('reads a piece of a file: its kind among the codes, its name and its days', async () => {
    const piece = {
      legible: true,
      complete: false,
      type: 'passport',
      name: 'Camille Durand',
      birthDate: '1980-05-04',
      issuingCountry: 'FR',
      issuedOn: '2020-01-10',
      expiresOn: '09/01/2030',
      documentDate: null,
      postalCode: null,
    }
    const p = provider(piece)
    const engine = mistralPaperEngine({ apiKey: 'k'.repeat(32), fetch: p.fetch })
    expect(await engine.piece({ bytes: PDF, mimeType: 'application/pdf' })).toEqual({
      ...piece,
      // A day not written as `YYYY-MM-DD` is no day.
      expiresOn: null,
      incomeYear: null,
    })
    // A tax notice's year of income, as a number, written so or not.
    const notice = provider({ ...piece, type: 'tax_notice', incomeYear: '2025' })
    const read = await mistralPaperEngine({ apiKey: 'k'.repeat(32), fetch: notice.fetch }).piece({
      bytes: PDF,
      mimeType: 'application/pdf',
    })
    expect(read.incomeYear).toBe(2025)
    expect(p.sent[0]?.url.startsWith(READING_BASE_URL)).toBe(true)
    const odd = provider({ ...piece, type: 'carte_vitale' })
    const error = await mistralPaperEngine({ apiKey: 'k'.repeat(32), fetch: odd.fetch })
      .piece({ bytes: PDF, mimeType: 'application/pdf' })
      .catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ReadingUnavailable)
  })

  it('says only that it could not read, never what the provider answered', async () => {
    const failing = provider({}, 500)
    const engine = mistralPaperEngine({ apiKey: 'k'.repeat(32), fetch: failing.fetch })
    const error = await engine
      .form({ bytes: PDF, mimeType: 'application/pdf' })
      .catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ReadingUnavailable)
    expect(String((error as Error).message).includes('Lescure')).toBe(false)
    // One retry, no more.
    expect(failing.sent.length).toBe(2)
  })
})
