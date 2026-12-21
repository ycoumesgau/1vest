import { pluralCountry, theCountry } from '@1vest/i18n'
import { countryOf } from '@1vest/places'
import { describe, expect, it } from 'vitest'
import {
  addressIn,
  addressText,
  adviserCallable,
  ENTRIES,
  enterable,
  enterBody,
  entriesOf,
  entryOf,
  type Posted,
  prefilled,
  type Residence,
  readCount,
  readingState,
  startOf,
  TYPED_KEYS,
  type Typed,
  taxCountryOf,
  withChoices,
} from './enter'

const posted = {
  entry: 'residence',
  source: 'email',
  documentId: 'd1',
  received: '12/11/2026',
  reason: '  Changement d’adresse.  ',
  fields: {
    line1: ' 8 rue des Tanneurs ',
    line2: '',
    postalCode: '69005',
    city: 'Lyon',
    country: 'FR',
  } as Record<string, string>,
  origins: [] as string[],
}
/** The form posted, with these fields typed. */
const typing = (fields: Record<string, string>, over: Partial<typeof posted> = {}) => ({
  ...posted,
  ...over,
  fields: { ...posted.fields, ...fields },
})
const today = '2026-11-30'
const all = entriesOf(['contact', 'wealth_and_source_of_funds', 'tax_residence'])

describe('« Saisir pour le compte de » (D3 v114, v127)', () => {
  it('offers, in D3’s order, the entries built whose block core lets the session enter', () => {
    expect(all.map((e) => e.key)).toEqual([
      'residence',
      'tax_address',
      'phone',
      'work',
      'means',
      'origin',
      'tax',
      'piece',
    ])
    // Without the contact block, no residence address; without any block, nothing at all, not
    // even the piece alone (D3 v136 `-piece`), which writes no block.
    expect(entriesOf(['tax_residence']).map((e) => e.key)).toEqual(['tax_address', 'tax', 'piece'])
    expect(entriesOf([])).toEqual([])
    // The identity first and the bank details last, as D3 lists them (v133), with their blocks.
    expect(entriesOf(['identity', 'contact', 'bank_details']).map((e) => e.key)).toEqual([
      'identity',
      'residence',
      'phone',
      'bank',
      'piece',
    ])
    expect(ENTRIES.map((e) => e.key)).toHaveLength(10)
    expect([
      entryOf('tax_address', all)?.key,
      entryOf(undefined, all)?.key,
      entryOf('identity', entriesOf(['tax_residence']))?.key,
      entryOf(undefined, []),
    ]).toEqual(['tax_address', 'residence', 'tax_address', null])
  })

  it('merges the address into the block’s data, the rest kept, and sends source, day, reason', () => {
    const contact = { phone: '+33600000000', address: { line1: '21 quai Pierre Scize' } }
    expect(enterBody(posted, all, contact, today)).toEqual({
      kind: 'contact',
      body: {
        data: {
          phone: '+33600000000',
          address: {
            line1: '8 rue des Tanneurs',
            postalCode: '69005',
            city: 'Lyon',
            country: 'FR',
          },
        },
        source: 'email',
        receivedAt: '2026-11-12',
        reason: 'Changement d’adresse.',
        // The piece the save publishes (#344).
        documentId: 'd1',
      },
    })
    // A tax address is no longer the residence's.
    const tax = enterBody(
      typing({ line2: 'Bât. B' }, { entry: 'tax_address' }),
      all,
      { residences: [{ country: 'FR' }], sameAddress: true },
      today,
    )
    expect(tax).toMatchObject({
      kind: 'tax_residence',
      body: {
        data: {
          residences: [{ country: 'FR' }],
          sameAddress: false,
          taxAddress: { line1: '8 rue des Tanneurs', line2: 'Bât. B' },
        },
      },
    })
  })

  it('sends the piece alone with the title she reads, and no block (D3 v136 `-piece`)', () => {
    const piece = { ...posted, entry: 'piece', fields: {} }
    expect(enterBody({ ...piece, title: '  Lettre du 10/11/2026 ' }, all, null, today)).toEqual({
      kind: null,
      body: {
        data: {},
        source: 'email',
        receivedAt: '2026-11-12',
        reason: 'Changement d’adresse.',
        documentId: 'd1',
        title: 'Lettre du 10/11/2026',
      },
    })
    // A title is required; a piece comes by e-mail or post, never by phone.
    expect([
      enterBody({ ...piece, title: ' ' }, all, null, today),
      enterBody(piece, all, null, today),
      enterBody({ ...piece, title: 'Lettre', source: 'phone' }, all, null, today),
      enterBody({ ...piece, title: 'Lettre', documentId: '' }, all, null, today),
    ]).toEqual([
      { error: 'invalid.title.required' },
      { error: 'invalid.title.required' },
      { error: 'invalid.source.required' },
      { error: 'invalid.document.required' },
    ])
    // Another entry sends no title.
    const address = enterBody({ ...posted, title: 'Lettre' }, all, {}, today)
    expect('body' in address && 'title' in address.body).toBe(false)
  })

  it('says the save took the reading of the piece it names, never of another (`readingOf`)', () => {
    const body = (over: Partial<Posted>) => {
      const made = enterBody({ ...posted, ...over }, all, {}, today)
      return 'body' in made ? made.body : null
    }
    expect(body({ readingOf: 'd1' })?.readingOf).toBe('d1')
    expect(body({ readingOf: 'd2' }) && 'readingOf' in (body({ readingOf: 'd2' }) ?? {})).toBe(
      false,
    )
    expect('readingOf' in (body({}) ?? { readingOf: 1 })).toBe(false)
    // A call reads no piece.
    const call = body({
      source: 'phone',
      documentId: '',
      readingOf: 'd1',
      fields: { ...posted.fields, callee: 'client', calledAt: '09:40' },
    })
    expect(call !== null && !('readingOf' in call)).toBe(true)
    // An entry the dialog never reads takes no reading: the mobile is typed (D3 v137).
    const mobile = enterBody(
      {
        ...posted,
        entry: 'phone',
        readingOf: 'd1',
        fields: { ...posted.fields, phone: '+33600000042' },
      },
      all,
      {},
      today,
    )
    expect('body' in mobile && !('readingOf' in mobile.body)).toBe(true)
  })
  it('names what the form misses before core is asked', () => {
    const missing = (over: Partial<typeof posted>) =>
      enterBody({ ...posted, ...over }, all, null, today)
    expect([
      missing({ entry: 'bank' }),
      missing({ source: 'fax' }),
      missing({ documentId: '' }),
      missing({ received: '' }),
      missing({ received: '31/02/2026' }),
      missing({ received: '01/12/2026' }),
      enterBody(typing({ line1: ' ' }), all, null, today),
      enterBody(typing({ country: '' }), all, null, today),
      missing({ reason: ' ' }),
      missing({ reason: 'x'.repeat(1001) }),
    ]).toEqual([
      { error: 'invalid' },
      { error: 'invalid.source.required' },
      { error: 'invalid.document.required' },
      { error: 'invalid.receivedAt.required' },
      { error: 'invalid.receivedAt.invalid' },
      { error: 'invalid.receivedAt.future' },
      { error: 'invalid.line1.required' },
      { error: 'invalid.country.required' },
      { error: 'invalid.reason_required' },
      { error: 'invalid.reason.too_long' },
    ])
    // A call names whom and when, and no piece (D3 v127 `-telephone`).
    const call = (fields: Record<string, string>) =>
      missing({ source: 'phone', documentId: '', fields: { ...posted.fields, ...fields } })
    expect(call({ callee: 'adviser', calledAt: '09:40' })).toMatchObject({
      body: { source: 'phone', receivedAt: '2026-11-12', callee: 'adviser', calledAt: '09:40' },
    })
    // A piece left from before the source changed is never named by a call: none to publish.
    const leftOver = missing({
      source: 'phone',
      documentId: 'd1',
      fields: { ...posted.fields, callee: 'client', calledAt: '09:40' },
    })
    expect('body' in leftOver).toBe(true)
    expect('body' in leftOver && 'documentId' in leftOver.body).toBe(false)
    expect([
      call({ callee: '', calledAt: '09:40' }),
      call({ callee: 'notary', calledAt: '09:40' }),
      call({ callee: 'client', calledAt: '' }),
      call({ callee: 'client', calledAt: '9h40' }),
      call({ callee: 'client', calledAt: '24:00' }),
    ]).toEqual([
      { error: 'invalid.callee.required' },
      { error: 'invalid.callee.required' },
      { error: 'invalid.calledAt.required' },
      { error: 'invalid.calledAt.invalid' },
      { error: 'invalid.calledAt.invalid' },
    ])
    // On a call the day is « Appel du », and its refusals name it; an hour today not to come.
    const client = { callee: 'client', calledAt: '09:40' }
    const onCall = (received: string, now?: string) =>
      enterBody(
        {
          ...posted,
          source: 'phone',
          documentId: '',
          received,
          fields: { ...posted.fields, ...client },
        },
        all,
        null,
        today,
        now,
      )
    expect([
      onCall(''),
      onCall('31/02/2026'),
      onCall('01/12/2026'),
      onCall('30/11/2026', '09:39'),
      'body' in onCall('30/11/2026', '09:40'),
      'body' in onCall('29/11/2026', '00:00'),
    ]).toEqual([
      { error: 'invalid.calledOn.required' },
      { error: 'invalid.calledOn.invalid' },
      { error: 'invalid.calledOn.future' },
      { error: 'invalid.calledAt.future' },
      true,
      true,
    ])
    // « Son conseiller » only on an order an adviser follows, not a direct one naming one.
    expect([
      adviserCallable({ channel: 'advised', adviserUserId: 'u9' }),
      adviserCallable({ channel: 'direct', adviserUserId: 'u9' }),
      adviserCallable({ channel: 'advised', adviserUserId: null }),
    ]).toEqual([true, false, false])
    // An e-mail says no call, whatever the form holds.
    const mail = missing({ fields: { ...posted.fields, callee: 'client', calledAt: '09:40' } })
    expect('body' in mail ? ['callee' in mail.body, 'calledAt' in mail.body] : null).toEqual([
      false,
      false,
    ])
    // A piece received today, and a reason of 1,000 characters, are taken.
    expect([
      'error' in missing({ received: '30/11/2026' }),
      'error' in missing({ reason: 'x'.repeat(1000) }),
    ]).toEqual([false, false])
  })

  it('sends the mobile, the situation, the bands and the origins, the rest of the block kept', () => {
    const wealth = {
      professionalStatus: 'executive',
      profession: 'Dirigeante',
      sector: 'naf_q',
      company: 'Aubrac SAS',
      incomeBand: '100k_to_150k',
      sourceOfFunds: ['savings'],
      sourceOfFundsDetail: 'x',
    }
    const body = (entry: string, fields: Record<string, string>, origins: string[] = []) =>
      enterBody({ ...posted, entry, fields, origins }, all, wealth, today)
    expect(body('phone', { phone: ' +33 6 00.00-00 42 ' })).toMatchObject({
      kind: 'contact',
      body: { data: { phone: '+33600000042', ...wealth } },
    })
    // Retired: the sector stays, the company goes; without activity, the sector goes too.
    const retired = body('work', {
      professionalStatus: 'retired',
      profession: 'Pharmacienne',
      sector: 'naf_q',
    })
    expect(retired).toMatchObject({
      kind: 'wealth_and_source_of_funds',
      body: {
        data: { professionalStatus: 'retired', profession: 'Pharmacienne', sector: 'naf_q' },
      },
    })
    const student = body('work', { professionalStatus: 'student', profession: 'Étudiante' })
    const idle = body('work', { professionalStatus: 'not_working', profession: 'Sans' })
    expect(
      'body' in retired && 'body' in student && 'body' in idle
        ? [
            'company' in retired.body.data,
            'sector' in student.body.data,
            'sector' in idle.body.data,
          ]
        : null,
    ).toEqual([false, false, false])
    const bands = {
      incomeBand: '50k_to_100k',
      netWealthBand: '300k_to_1m',
      financialAssetsBand: '150k_to_300k',
      debtServiceBand: 'none',
    }
    expect(body('means', bands)).toMatchObject({
      body: { data: { ...bands, profession: 'Dirigeante' } },
    })
    // The origins posted in D1's order; « Autre » keeps its detail, its absence drops it.
    expect(
      body('origin', { sourceOfFundsDetail: 'Un prix' }, ['other', 'inheritance_or_gift', 'x']),
    ).toMatchObject({
      body: {
        data: { sourceOfFunds: ['inheritance_or_gift', 'other'], sourceOfFundsDetail: 'Un prix' },
      },
    })
    const saved = body('origin', {}, ['savings', 'inheritance_or_gift'])
    expect('body' in saved ? 'sourceOfFundsDetail' in saved.body.data : 'refused').toBe(false)
    expect([
      body('phone', { phone: ' ' }),
      body('work', { professionalStatus: 'pilot', profession: 'x' }),
      body('work', { professionalStatus: 'employee', profession: ' ' }),
      body('work', { professionalStatus: 'employee', profession: 'x' }),
      body('work', { professionalStatus: 'executive', profession: 'x', sector: 'naf_q' }),
      body('phone', { phone: '06 39 98 41 07' }),
      body('phone', { phone: '+33 1 23 45 67 89' }),
      body('phone', { phone: '+33 6 12 34' }),
      body('phone', { phone: '•••07' }),
      ...Object.keys(bands).map((band) => body('means', { ...bands, [band]: ' ' })),
      body('origin', {}, []),
      body('origin', {}, ['other']),
    ]).toEqual([
      { error: 'invalid.phone.required' },
      { error: 'invalid.professionalStatus.required' },
      { error: 'invalid.profession.required' },
      { error: 'invalid.sector.required' },
      { error: 'invalid.company.required' },
      { error: 'invalid.phone.invalid' },
      { error: 'invalid.phone.invalid' },
      { error: 'invalid.phone.invalid' },
      { error: 'invalid.phone.invalid' },
      { error: 'invalid.incomeBand.required' },
      { error: 'invalid.netWealthBand.required' },
      { error: 'invalid.financialAssetsBand.required' },
      { error: 'invalid.debtServiceBand.required' },
      { error: 'invalid.sourceOfFunds.required' },
      { error: 'invalid.sourceOfFundsDetail.required' },
    ])
  })

  it('offers the situation and the bands only with BO-94’s lists read', () => {
    const keys = (choices: unknown) => withChoices(ENTRIES, choices).map((e) => e.key)
    expect(keys({ bands: {}, sectors: [] })).toEqual(ENTRIES.map((e) => e.key))
    expect(keys(null)).toEqual(
      ENTRIES.map((e) => e.key).filter((k) => k !== 'work' && k !== 'means'),
    )
  })

  it('sends every country of tax residence, with its number or why there is none', () => {
    const block = { residences: [{ country: 'FR' }], sameAddress: true, usPerson: false }
    const row = (over: Partial<Residence>): Residence => ({
      country: 'FR',
      mode: 'tin',
      tin: '',
      reason: '',
      other: '',
      ...over,
    })
    const body = (residences: Residence[]) =>
      enterBody({ ...posted, entry: 'tax', fields: {}, origins: [], residences }, all, block, today)
    expect(
      body([
        row({ tin: '1 23 45 678 901 23' }),
        row({ country: 'BE', mode: 'none', reason: 'other', other: ' Égaré. ', tin: 'x' }),
        row({ country: 'PT', mode: 'none', reason: 'not_issued', other: 'gardé' }),
      ]),
    ).toEqual({
      kind: 'tax_residence',
      body: {
        data: {
          residences: [
            { country: 'FR', tin: '1234567890123' },
            { country: 'BE', noTinReason: 'other', noTinOther: 'Égaré.' },
            { country: 'PT', noTinReason: 'not_issued' },
          ],
          sameAddress: true,
          usPerson: false,
        },
        source: 'email',
        receivedAt: '2026-11-12',
        reason: 'Changement d’adresse.',
        // The piece the save publishes (#344).
        documentId: 'd1',
      },
    })
    expect([
      body([]),
      body(Array.from({ length: 6 }, (_, i) => row({ country: `C${i}`, tin: '1' }))),
      body([row({ country: ' ', tin: '1' })]),
      body([row({ tin: '1234567890123' }), row({ tin: '1234567890123' })]),
      body([row({ tin: ' ' })]),
      body([row({ tin: '123 456' })]),
      body([row({ mode: 'none', reason: 'lost' })]),
      body([row({ mode: 'none', reason: 'other', other: ' ' })]),
    ]).toEqual([
      { error: 'invalid.residences.required' },
      { error: 'invalid.residences.too_many' },
      { error: 'invalid.residence.country.required' },
      { error: 'invalid.residence.country.duplicate' },
      { error: 'invalid.residence.tin.required' },
      { error: 'invalid.residence.tin.format' },
      { error: 'invalid.residence.reason.required' },
      { error: 'invalid.residence.other.required' },
    ])
    // Another country's number keeps its own form, its spaces with it.
    expect(body([row({ country: 'GB', tin: ' AB 12 34 56 C ' })])).toMatchObject({
      body: { data: { residences: [{ country: 'GB', tin: 'AB 12 34 56 C' }] } },
    })
    // The country of the tax address: its own when apart, else the residence's (rule 8).
    const at = (country: string) => ({ line1: '1 rue', city: 'Ville', country })
    expect([
      taxCountryOf({ sameAddress: false, taxAddress: at('BE') }, { address: at('FR') }),
      taxCountryOf({ sameAddress: true, taxAddress: at('BE') }, { address: at('FR') }),
      taxCountryOf(null, { address: at('FR') }),
      taxCountryOf({ sameAddress: false }, { address: at('FR') }),
      taxCountryOf(null, null),
    ]).toEqual(['BE', 'FR', 'FR', null, null])
    // The tax entry starts from every country of the file, as the dialog holds them.
    expect(
      startOf(
        { form: 'tax' },
        {
          residences: [
            { country: 'FR', tin: '1234567890123' },
            { country: 'BE', noTinReason: 'other', noTinOther: 'Égaré.' },
          ],
        },
      ).residences,
    ).toEqual([
      row({ tin: '1234567890123' }),
      row({ country: 'BE', mode: 'none', reason: 'other', other: 'Égaré.' }),
    ])
  })

  it('starts a set of answers from the file’s, a new address or number from nothing', () => {
    const data = {
      phone: '+33600000000',
      professionalStatus: 'employee',
      profession: 'Pharmacienne',
      incomeBand: '100k_to_150k',
      sourceOfFunds: ['savings', 'professional_income', 'x'],
    }
    expect([
      startOf({ form: 'work' }, data),
      startOf({ form: 'means' }, data),
      startOf({ form: 'origin' }, data),
      startOf({ form: 'phone' }, data),
      startOf({ form: 'origin' }, null),
    ]).toEqual([
      { fields: { professionalStatus: 'employee', profession: 'Pharmacienne' }, origins: [] },
      { fields: { incomeBand: '100k_to_150k' }, origins: [] },
      { fields: {}, origins: ['professional_income', 'savings'] },
      { fields: {}, origins: [] },
      { fields: {}, origins: [] },
    ])
  })

  it('reads the address of the file today, and what the reading gave', () => {
    const residence = all[0]
    if (!residence) throw new Error('no residence entry')
    expect(
      addressIn(residence, {
        address: {
          line1: '21 quai Pierre Scize',
          postalCode: '69009',
          city: 'Lyon',
          country: 'FR',
        },
      }),
    ).toEqual({
      line1: '21 quai Pierre Scize',
      line2: undefined,
      postalCode: '69009',
      city: 'Lyon',
      country: 'FR',
    })
    expect([
      addressIn(residence, { address: { country: 'FR' } }),
      addressIn(residence, null),
    ]).toEqual([null, null])
    const address = {
      line1: '8 rue des Tanneurs',
      line2: null,
      postalCode: '69005',
      city: 'Lyon',
      country: 'FR',
    }
    const body = { documentId: 'd1', receivedAt: null, sentOn: '2026-11-12', address, read: 5 }
    expect([
      readingState({ status: 200, body }).state,
      readingState({ status: 200, body: { ...body, address: null, sentOn: null, read: 0 } }).state,
      readingState({ status: 503, body: { error: 'reading_unavailable' } }).state,
      readingState({ status: 429, body: { error: 'daily_cap' } }).state,
      readingState(null).state,
    ]).toEqual(['read', 'empty', 'unavailable', 'unavailable', 'unavailable'])
  })

  it('is offered on an order sent and not ended, with an entry the file takes', () => {
    expect([
      enterable('under_review', all),
      enterable('awaiting_signature', all),
      enterable('draft', all),
      enterable('cancelled', all),
      enterable('units_issued', all),
      enterable('under_review', []),
    ]).toEqual([true, true, false, false, false, false])
  })

  it('fills from the reading only what is still empty, and words what it read', () => {
    const empty = Object.fromEntries(TYPED_KEYS.map((k) => [k, ''])) as Typed
    const address = {
      line1: '8 rue des Tanneurs',
      line2: null,
      postalCode: '69005',
      city: 'Lyon',
      country: 'FR',
    }
    const reading = { documentId: 'd1', receivedAt: null, sentOn: '2026-11-12', address, read: 5 }
    expect(prefilled(empty, reading, 'email')).toEqual({
      ...empty,
      line1: '8 rue des Tanneurs',
      line2: '',
      postalCode: '69005',
      city: 'Lyon',
      country: 'FR',
      received: '12/11/2026',
    })
    // What was typed while the reading ran stays.
    expect(
      prefilled({ ...empty, city: 'Villeurbanne', received: '13/11/2026' }, reading, 'email'),
    ).toMatchObject({
      line1: '8 rue des Tanneurs',
      city: 'Villeurbanne',
      received: '13/11/2026',
    })
    expect(prefilled(empty, { ...reading, address: null, sentOn: null }, 'email')).toEqual(empty)
    // A letter's date is not the day it came: « Reçu le » stays empty.
    expect(prefilled(empty, reading, 'post').received).toBe('')
    // « Pays » opens at France: the country read replaces it, unless the address was typed.
    const abroad = { ...reading, address: { ...address, country: 'BE' } }
    expect([
      prefilled({ ...empty, country: 'FR' }, abroad, 'email').country,
      prefilled({ ...empty, country: 'FR', city: 'Lille' }, abroad, 'email').country,
    ]).toEqual(['BE', 'FR'])
    expect([
      readCount(reading),
      readCount({ address, sentOn: null }),
      readCount({ address: null, sentOn: '2026-11-12' }),
    ]).toEqual(['both', 'address', 'date'])
    expect(addressText(address, (c) => (c === 'FR' ? 'France' : c))).toBe(
      '8 rue des Tanneurs, 69005 Lyon, France',
    )
  })
})

describe('« Adresse de résidence » with its proof of address (D3 v137 `-justificatif`, v138)', () => {
  const proofTyped = { proofType: 'energy_bill', proofDate: '05/11/2026' }
  const contact = {
    address: { line1: '21 quai Pierre Scize' },
    proof: { type: 'energy_bill', date: '2026-09-01', documentId: 'old' },
  }

  it('sends the new proof with the address, named with the piece and its origin', () => {
    expect(enterBody(typing(proofTyped, { source: 'post' }), all, contact, today)).toMatchObject({
      kind: 'contact',
      body: {
        data: {
          address: { line1: '8 rue des Tanneurs' },
          proof: {
            type: 'energy_bill',
            date: '2026-11-05',
            documentId: 'd1',
            source: 'post',
            receivedOn: '2026-11-12',
          },
        },
        documentId: 'd1',
      },
    })
  })

  it('saves one older than BO-94’s months as without a new proof, and refuses one unfinished', () => {
    const old = enterBody(
      {
        ...typing({ ...proofTyped, proofDate: '02/07/2026' }),
        proofMonths: { bills: 3, homeInsurance: 12 },
      },
      all,
      contact,
      today,
    )
    expect(old).toMatchObject({ body: { data: { proof: { documentId: 'old' } } } })
    expect(
      enterBody(
        {
          ...typing({ ...proofTyped, proofDate: '02/07/2026' }),
          proofMonths: { bills: 6, homeInsurance: 12 },
        },
        all,
        contact,
        today,
      ),
    ).toMatchObject({ body: { data: { proof: { documentId: 'd1', date: '2026-07-02' } } } })
    expect(enterBody(typing({ proofType: 'energy_bill' }), all, contact, today)).toEqual({
      error: 'invalid.proof.date.required',
    })
    expect(enterBody(typing({ proofDate: '05/11/2026' }), all, contact, today)).toEqual({
      error: 'invalid.proof.type.required',
    })
    // A tax address takes no proof: its fields are not read.
    expect(
      enterBody(typing(proofTyped, { entry: 'tax_address' }), all, { residences: [] }, today),
    ).toMatchObject({ body: { data: { taxAddress: { line1: '8 rue des Tanneurs' } } } })
    const tax = enterBody(typing(proofTyped, { entry: 'tax_address' }), all, {}, today)
    expect('body' in tax && 'proof' in tax.body.data).toBe(false)
  })

  it('counts what the piece gave: an address, a proof, a date (v138 `-etats` 9)', () => {
    const address = { line1: 'x', line2: null, postalCode: '1', city: 'y', country: 'FR' }
    const proof = { type: 'energy_bill', date: null, nameMatches: null, addressMatches: null }
    expect([
      readCount({ address, sentOn: '2026-11-12', proof }),
      readCount({ address, sentOn: null, proof }),
      readCount({ address: null, sentOn: '2026-11-12', proof }),
      readCount({ address: null, sentOn: null, proof }),
      readCount({ address, sentOn: null, proof: { ...proof, type: null } }),
      readCount({ address: null, sentOn: null, proof: null }),
    ]).toEqual(['both.proof', 'address.proof', 'date.proof', 'proof', 'address', 'date'])
  })

  it('fills the proof’s fields from the reading, where still empty', () => {
    const empty = Object.fromEntries(TYPED_KEYS.map((k) => [k, ''])) as Typed
    const reading = {
      documentId: 'd1',
      receivedAt: null,
      sentOn: null,
      address: null,
      read: 2,
      proof: { type: 'water_bill', date: '2026-11-05', nameMatches: true, addressMatches: null },
    }
    expect([
      prefilled(empty, reading, 'post').proofType,
      prefilled(empty, reading, 'post').proofDate,
      prefilled({ ...empty, proofType: 'tax_notice' }, reading, 'post').proofType,
    ]).toEqual(['water_bill', '05/11/2026', 'tax_notice'])
  })
})

describe('theCountry (D3 v132 « La Belgique n’est pas le pays de son adresse fiscale »)', () => {
  it('names a country as a subject, with its article', () => {
    const name = (iso2: string) => countryOf(iso2)?.name ?? ''
    expect(
      ['BE', 'PT', 'IT', 'NL', 'MT', 'BB', 'CK', 'MX', 'KR'].map((c) =>
        theCountry(c, name(c), 'fr'),
      ),
    ).toEqual([
      'la Belgique',
      'le Portugal',
      'l’Italie',
      'les Pays-Bas',
      'Malte',
      'la Barbade',
      'les îles Cook',
      'le Mexique',
      'la Corée du Sud',
    ])
    // « Les Pays-Bas ne sont pas … »: a plural subject in French only.
    expect(
      [
        ['NL', 'fr'],
        ['CK', 'fr'],
        ['BE', 'fr'],
        ['NL', 'en'],
      ].map(([c, l]) => pluralCountry(c as string, l as 'fr' | 'en')),
    ).toEqual([true, true, false, false])
    expect([theCountry('BE', 'Belgium', 'en'), theCountry('NL', 'Netherlands', 'en')]).toEqual([
      'Belgium',
      'the Netherlands',
    ])
  })
})
