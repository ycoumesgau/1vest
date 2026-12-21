import { describe, expect, it } from 'vitest'
import { identityStart } from './enter-identity'
import {
  communeNamed,
  filledBank,
  filledIdentity,
  filledOrigins,
  filledResidences,
  filledTyped,
  type Held,
  heldValues,
  proposalOf,
  proposedSlice,
  proposedValues,
  type Reading,
  type ReadLabels,
  type ReadWords,
  readSentence,
  readTitle,
  readValues,
  spacedIban,
} from './enter-reading'
import { PIECE_FIELDS, type PieceField } from './enter-sides'
import { formatsOf } from './formats'

const base: Reading = { documentId: 'd1', receivedAt: null, sentOn: null, address: null, read: 0 }
const situation = {
  professionalStatus: null,
  profession: null,
  sector: null,
  company: null,
  incomeBand: null,
  netWealthBand: null,
  financialAssetsBand: null,
  debtServiceBand: null,
  sourceOfFunds: [] as string[],
  sourceOfFundsDetail: null,
}
const identity = {
  type: 'identity_card',
  number: 'X4RT7HQ29',
  issuedOn: '2026-10-21',
  expiresOn: '2036-10-20',
  issuingCountry: 'FR',
  civility: 'Mme',
  lastName: 'Aubrac',
  firstNames: 'Mathilde, Claire',
  birthDate: '1981-06-03',
  birthPlace: 'Rodez',
  birthCountry: 'FR',
  nationality: 'FR',
}

/** The page's words, from the catalogue as the page says them. */
function wordsOf(locale: 'fr' | 'en'): ReadWords {
  const say = formatsOf(locale).say
  const two = (key: string) => ({ f: say(`${key}.f`), m: say(`${key}.m`) })
  return {
    means: {
      incomeBand: say('bo.enter.read.means.incomeBand'),
      netWealthBand: say('bo.enter.read.means.netWealthBand'),
      financialAssetsBand: say('bo.enter.read.means.financialAssetsBand'),
      debtServiceBand: say('bo.enter.read.means.debtServiceBand'),
    },
    debtNone: say('bo.enter.read.means.debt.none'),
    quote: say('bo.enter.read.quote'),
    tax: say('bo.enter.read.tax'),
    taxNoTin: say('bo.enter.read.tax.none'),
    taxNotice: say('bo.enter.read.tax.notice'),
    idPiece: say('bo.enter.read.id.piece'),
    idIssued: two('bo.enter.read.id.issued'),
    idOn: say('bo.enter.read.id.on'),
    idIssuedOn: two('bo.enter.read.id.issued.on'),
    idExpires: say('bo.enter.read.id.expires'),
    idOther: {
      front: Object.fromEntries(
        PIECE_FIELDS.map((k) => [k, say(`bo.enter.read.id.other.front.${k}`)]),
      ) as Record<PieceField, string>,
      back: Object.fromEntries(
        PIECE_FIELDS.map((k) => [k, say(`bo.enter.read.id.other.back.${k}`)]),
      ) as Record<PieceField, string>,
    },
    idBorn: two('bo.enter.read.id.born'),
    idAt: say('bo.enter.read.id.at'),
    idNationality: say('bo.enter.read.id.nationality'),
    iban: say('bo.enter.read.iban'),
    bic: say('bo.enter.read.bic'),
    holder: say('bo.enter.read.holder'),
    sent: say('bo.enter.read.sent.email'),
    sentAt: say('bo.enter.read.sent.at.email'),
    dated: say('bo.enter.read.sent.post'),
  }
}
const BAND_LABELS: Record<string, string> = {
  '50k_to_100k': 'De 50 000 à 100 000 €',
  '300k_to_1m': 'De 300 000 à 1 000 000 €',
  '150k_to_300k': 'De 150 000 à 300 000 €',
}
const labels: ReadLabels = {
  band: (_, code) => BAND_LABELS[code] ?? code,
  idType: (code) =>
    ({ identity_card: 'Carte nationale d’identité', passport: 'Passeport' })[code] ?? code,
  theCountry: (iso2) => (iso2 === 'FR' ? 'la France' : iso2),
  inCountry: (iso2) => (iso2 === 'FR' ? 'en France' : iso2 === 'PT' ? 'au Portugal' : iso2),
  countryName: (iso2) => (iso2 === 'FR' ? 'France' : iso2),
  nationality: () => 'française',
  time: () => '09:02',
  civility: '',
}
const fr = wordsOf('fr')
const en = wordsOf('en')

describe('what the reading of a piece received gives each entry (D3 v137, core #344)', () => {
  it('counts the values each entry takes', () => {
    expect(
      readValues('means', {
        ...base,
        situation: { ...situation, incomeBand: '50k_to_100k', debtServiceBand: 'none' },
      }),
    ).toBe(2)
    expect(
      readValues('work', { ...base, situation: { ...situation, profession: 'Infirmière' } }),
    ).toBe(1)
    expect(
      readValues('origin', {
        ...base,
        situation: { ...situation, sourceOfFunds: ['inheritance_or_gift', 'savings'] },
      }),
    ).toBe(1)
    expect(
      readValues('tax', {
        ...base,
        residences: [
          { country: 'FR', tin: '1234567890123' },
          { country: 'PT', tin: null },
        ],
      }),
    ).toBe(3)
    // D3 v137 `-identite`: « 12 informations lues », the commune found; without it, the place
    // of birth cannot be filled and is not counted.
    expect(
      readValues('identity', { ...base, identity: { ...identity, birthCommune: '12202' } }),
    ).toBe(12)
    expect(readValues('identity', { ...base, identity })).toBe(11)
    // The fields the form shows: no sector for a retiree, a company for an executive only, the
    // origin's detail beside « Autre » only.
    const work = {
      ...situation,
      professionalStatus: 'retired',
      sector: 'naf_q',
      company: 'Pharmacie',
    }
    expect(readValues('work', { ...base, situation: work }, ['retired'])).toBe(1)
    expect(
      readValues('work', { ...base, situation: { ...work, professionalStatus: 'executive' } }, [
        'retired',
      ]),
    ).toBe(3)
    const detail = { ...situation, sourceOfFunds: ['savings'], sourceOfFundsDetail: 'Un prix' }
    expect(readValues('origin', { ...base, situation: detail })).toBe(1)
    expect(
      readValues('origin', { ...base, situation: { ...detail, sourceOfFunds: ['other'] } }),
    ).toBe(2)
    expect(
      readValues('bank', { ...base, rib: { iban: 'FR51', bic: 'DEMOFRPPXXX', accountHolder: '' } }),
    ).toBe(2)
    // An address read is nothing for the account, and a mobile is not read (no frame draws it).
    expect(readValues('bank', { ...base, address: { line1: 'x' } as Reading['address'] })).toBe(0)
    expect(readValues('phone', { ...base, phone: '+33612345678' })).toBe(0)
    expect(readValues('residence', { ...base, sentOn: '2026-11-12' })).toBe(1)
  })

  it('says where it read: the piece, the RIB, the tax notice once core names it, or the source', () => {
    expect(readTitle('identity', 'post', base)).toBe('piece')
    // A card read on one side: « Lu sur le recto », « Lu sur le verso » (D3 v137 `-identite-recto`).
    const card = (sides: string) =>
      ({ type: 'identity_card', sides }) as unknown as Reading['identity']
    expect([
      readTitle('identity', 'post', { identity: card('front') }),
      readTitle('identity', 'post', { identity: card('back') }),
      readTitle('identity', 'post', { identity: card('both') }),
    ]).toEqual(['front', 'back', 'piece'])
    expect(readTitle('bank', 'email', base)).toBe('rib')
    expect(readTitle('tax', 'post', base)).toBe('post')
    expect(readTitle('tax', 'post', { taxNotice: { noticeYear: 2026, incomeYear: 2025 } })).toBe(
      'notice',
    )
    expect(readTitle('work', 'email', base)).toBe('email')
  })

  it('replaces the file’s answers and the empty fields, never what the person typed', () => {
    const read = {
      ...base,
      sentOn: '2026-11-12',
      situation: { ...situation, incomeBand: '50k_to_100k', netWealthBand: '300k_to_1m' },
    }
    const typed = { incomeBand: '100k_to_150k', netWealthBand: 'over_1m', received: '' }
    // `incomeBand` is the file's; `netWealthBand` was changed by the person.
    expect(filledTyped('means', typed, read, 'email', { incomeBand: '100k_to_150k' })).toEqual({
      incomeBand: '50k_to_100k',
      netWealthBand: 'over_1m',
      received: '12/11/2026',
    })
    // A letter's date is not the day it came: « Reçu le » waits for the person.
    expect(filledTyped('means', typed, read, 'post').received).toBe('')
    // Another entry's values are never taken.
    expect(filledTyped('work', { incomeBand: '' }, read, 'post').incomeBand).toBe('')
    // The origin's detail, beside « Autre » only: the form asks it then.
    const detail = (sourceOfFunds: string[]) =>
      filledTyped(
        'origin',
        { sourceOfFundsDetail: '' },
        { ...base, situation: { ...situation, sourceOfFunds, sourceOfFundsDetail: 'Un prix' } },
        'email',
      ).sourceOfFundsDetail
    expect([detail(['other']), detail(['savings'])]).toEqual(['Un prix', ''])
    // The fields the status shows: no sector for a retiree, no company but for an executive.
    const work = { professionalStatus: '', sector: '', company: '', profession: '' }
    const retired = {
      ...base,
      situation: { ...situation, professionalStatus: 'retired', sector: 'naf_q', company: 'X' },
    }
    expect(filledTyped('work', work, retired, 'post', {}, ['retired'])).toEqual({
      professionalStatus: 'retired',
      sector: '',
      company: '',
      profession: '',
    })
    expect(
      filledOrigins(['savings'], {
        ...base,
        situation: { ...situation, sourceOfFunds: ['inheritance_or_gift', 'savings'] },
      }),
    ).toEqual(['savings', 'inheritance_or_gift'])
  })

  it('adds the countries read, a number to a country without one, up to five', () => {
    const row = (country: string, tin = '') => ({
      country,
      mode: 'tin' as const,
      tin,
      reason: '',
      other: '',
    })
    const read = {
      ...base,
      residences: [
        { country: 'FR', tin: '1234567890123' },
        { country: 'PT', tin: null },
      ],
    }
    expect(filledResidences([row('FR')], read, 5)).toEqual([row('FR', '1234567890123'), row('PT')])
    // A number typed stays; a country without a number keeps its reason.
    expect(filledResidences([row('FR', '999')], read, 5)[0]?.tin).toBe('999')
    const none = { ...row('FR'), mode: 'none' as const, reason: 'not_issued' }
    expect(filledResidences([none], read, 5)[0]).toEqual(none)
    // The file's own row, « Sans numéro, pas encore reçu », untouched: it takes the number read.
    const filed = { ...row('FR'), mode: 'none' as const, reason: 'not_yet_received' }
    expect(filledResidences([filed], read, 5, [filed])[0]).toEqual(row('FR', '1234567890123'))
    // Changed by the person since: kept.
    expect(filledResidences([none], read, 5, [filed])[0]).toEqual(none)
    // An empty first row takes the first country read; the most is five.
    expect(filledResidences([row('')], read, 5)[0]).toEqual(row('FR', '1234567890123'))
    expect(filledResidences([row('BE')], read, 1)).toEqual([row('BE')])
    // Full: a country not there is left out, and a country there still takes its number.
    const five = ['BE', 'IT', 'ES', 'DE', 'FR'].map((c) => row(c))
    const later = {
      ...base,
      residences: [
        { country: 'PT', tin: '1' },
        { country: 'FR', tin: '2' },
      ],
    }
    expect(filledResidences(five, later, 5).map((r) => r.tin)).toEqual(['', '', '', '', '2'])
    // An empty row taken by a country read keeps no reason of its own.
    const emptyNone = { ...row(''), mode: 'none' as const, reason: 'not_issued' }
    expect(filledResidences([emptyNone], read, 5)[0]).toEqual(row('FR', '1234567890123'))
  })

  it('counts the values read the form holds, and what a save takes as proposed', () => {
    const held = (over: Partial<Held> = {}): Held => ({
      typed: {},
      origins: [],
      rows: [],
      ident: identityStart(null),
      bank: { iban: '', bic: '', accountHolder: '', joint: '' },
      ...over,
    })
    const rib = {
      iban: 'FR5100000000000000000000741',
      bic: 'DEMOFRPPXXX',
      accountHolder: 'Mme Ana Roy',
    }
    const read = { ...base, rib }
    const asRead = {
      iban: 'FR51 0000 0000 0000 0000 0000 741',
      bic: 'DEMOFRPPXXX',
      accountHolder: 'Ana Roy',
      joint: '',
    }
    expect(heldValues('bank', read, held({ bank: asRead }))).toBe(3)
    expect(heldValues('bank', read, held({ bank: { ...asRead, bic: 'AGRIFRPP' } }))).toBe(2)
    // The tax: each country there, and each number as read.
    const tax = {
      ...base,
      residences: [
        { country: 'FR', tin: '12' },
        { country: 'PT', tin: null },
      ],
    }
    const rows = [
      { country: 'FR', mode: 'tin', tin: '12' },
      { country: 'PT', mode: 'none', tin: '' },
    ]
    expect(heldValues('tax', tax, held({ rows }))).toBe(3)
    expect(heldValues('tax', tax, held({ rows: [{ country: 'FR', mode: 'none', tin: '' }] }))).toBe(
      1,
    )
    // « Sans numéro » keeps a number typed before, which the save does not send: not held.
    const stale = [{ country: 'FR', mode: 'none', tin: '12' }]
    expect(heldValues('tax', tax, held({ rows: stale }))).toBe(1)
    // The address and its proof (D3 v137 `-justificatif`): each counts once held as read.
    const proofRead = {
      ...base,
      address: { line1: '8 rue', line2: null, postalCode: '69005', city: 'Lyon', country: 'FR' },
      proof: { type: 'energy_bill', date: '2026-11-05', nameMatches: true, addressMatches: true },
    }
    const addressHeld = { line1: '8 rue', postalCode: '69005', city: 'Lyon', country: 'FR' }
    const both = { ...addressHeld, proofType: 'energy_bill', proofDate: '05/11/2026' }
    expect([
      heldValues('residence', proofRead, held({ typed: both })),
      heldValues('residence', proofRead, held({ typed: { ...both, proofDate: '06/11/2026' } })),
      heldValues('residence', proofRead, held({ typed: { ...both, proofType: 'water_bill' } })),
      heldValues('residence', proofRead, held({ typed: addressHeld })),
      proposedValues('residence', proofRead),
      proposedValues('residence', { ...proofRead, proof: null }),
      readValues('residence', { ...proofRead, sentOn: '2026-11-12' }),
    ]).toEqual([2, 1, 1, 1, 2, 1, 3])
    // A proof changed after the reading makes the save hers: its fields are in the slice.
    expect(proposedSlice('residence', held({ typed: both }))).not.toBe(
      proposedSlice('residence', held({ typed: { ...both, proofDate: '06/11/2026' } })),
    )
    // The origins, all checked, and the detail beside « Autre ».
    const origin = {
      ...base,
      situation: {
        ...situation,
        sourceOfFunds: ['other', 'savings'],
        sourceOfFundsDetail: 'Un prix',
      },
    }
    expect(
      heldValues(
        'origin',
        origin,
        held({ origins: ['savings', 'other'], typed: { sourceOfFundsDetail: 'Un prix' } }),
      ),
    ).toBe(2)
    expect(heldValues('origin', origin, held({ origins: ['other'] }))).toBe(0)
    // The identity: the days as typed, the place as a whole.
    const ident = filledIdentity(identityStart(null), {
      ...base,
      identity: { ...identity, birthCommune: '12202' },
    })
    expect(
      heldValues(
        'identity',
        { ...base, identity: { ...identity, birthCommune: '12202' } },
        held({ ident }),
      ),
    ).toBe(12)
    expect(
      heldValues(
        'identity',
        { ...base, identity: { ...identity, birthCommune: '12202' } },
        held({ ident: { ...ident, birthCommune: '75056' } }),
      ),
    ).toBe(11)
    // An address read: held as a whole; its day is « Reçu le », no field of the block.
    const address = {
      line1: '8 rue des Tanneurs',
      line2: null,
      postalCode: '69005',
      city: 'Lyon',
      country: 'FR',
    }
    const lyon = { ...base, address, sentOn: '2026-11-12' }
    expect(
      heldValues(
        'residence',
        lyon,
        held({
          typed: {
            line1: '8 rue des Tanneurs',
            line2: '',
            postalCode: '69005',
            city: 'Lyon',
            country: 'FR',
          },
        }),
      ),
    ).toBe(1)
    expect([
      proposedValues('residence', lyon),
      proposedValues('residence', { ...lyon, address: null }),
      readValues('residence', lyon),
    ]).toEqual([1, 0, 2])
    // An address typed while only its day was read: no proposal, the save is the person's.
    const typedLyon = held({
      typed: { line1: '3 rue Neuve', line2: '', postalCode: '69001', city: 'Lyon', country: 'FR' },
    })
    expect(proposalOf('residence', { ...lyon, address: null }, typedLyon).agreed).toBe(false)
    expect(
      proposalOf(
        'residence',
        lyon,
        held({
          typed: {
            line1: '8 rue des Tanneurs',
            line2: '',
            postalCode: '69005',
            city: 'Lyon',
            country: 'FR',
          },
        }),
      ).agreed,
    ).toBe(true)
    // A field the reading did not give, typed by the person (not the file's): the save is hers.
    const account = {
      iban: 'FR51 0000 0000 0000 0000 0000 741',
      bic: 'DEMOFRPPXXX',
      accountHolder: 'Ana Roy',
      joint: '',
    }
    const ribOnly = { ...base, rib: { ...rib, accountHolder: null } }
    const fromFile = held({ bank: { ...account, accountHolder: '' } })
    expect(proposalOf('bank', ribOnly, held({ bank: account }), [], fromFile).agreed).toBe(false)
    expect(proposalOf('bank', ribOnly, fromFile, [], fromFile).agreed).toBe(true)
    // The status the form holds, for a reading that gives a company but no status.
    const company = { ...base, situation: { ...situation, company: 'Pharmacie Roy' } }
    expect([readValues('work', company), readValues('work', company, [], 'executive')]).toEqual([
      0, 1,
    ])
    // The block's fields only: « Reçu le » and « Motif » are typed after a reading.
    const typed = { incomeBand: '50k_to_100k', received: '', reason: '' }
    expect(proposedSlice('means', held({ typed }))).toBe(
      proposedSlice(
        'means',
        held({ typed: { ...typed, received: '12/11/2026', reason: 'Courrier' } }),
      ),
    )
    expect(proposedSlice('means', held({ typed }))).not.toBe(
      proposedSlice('means', held({ typed: { ...typed, incomeBand: 'over_300k' } })),
    )
  })

  it('fills the identity from the piece, its commune when found, else its place', () => {
    const start = identityStart(null)
    const filled = filledIdentity(start, {
      ...base,
      identity: { ...identity, birthCommune: '12202' },
    })
    expect([
      filled.type,
      filled.number,
      filled.issuedOn,
      filled.expiresOn,
      filled.civility,
      filled.firstNames,
      filled.birthDate,
      filled.birthCountry,
      filled.birthCommune,
      filled.birthPlace,
      filled.nationality,
      filled.other,
    ]).toEqual([
      'identity_card',
      'X4RT7HQ29',
      '21/10/2026',
      '20/10/2036',
      'Mme',
      'Mathilde, Claire',
      '03/06/1981',
      'FR',
      '12202',
      'Rodez',
      'FR',
      // Whether she has another nationality is hers to answer: no piece shows it.
      '',
    ])
    // In France with no commune found: the country only, the person chooses the commune.
    const notFound = filledIdentity(start, { ...base, identity })
    expect([notFound.birthCountry, notFound.birthCommune, notFound.birthPlace]).toEqual([
      'FR',
      '',
      '',
    ])
    const abroad = filledIdentity(start, {
      ...base,
      identity: { ...identity, birthCountry: 'PT', birthPlace: 'Porto' },
    })
    expect([abroad.birthCountry, abroad.birthPlace]).toEqual(['PT', 'Porto'])
    // The person as the file holds her stays when the piece gives another name, if she typed it.
    const typed = { ...start, lastName: 'Martin' }
    expect(filledIdentity(typed, { ...base, identity }, start).lastName).toBe('Martin')
    // The file's own value, untouched, takes the piece's.
    const file = { ...start, lastName: 'Aubrak' }
    expect(filledIdentity(file, { ...base, identity }, file).lastName).toBe('Aubrac')
  })

  it('replaces the place of birth of the file, never one typed nor a nationality it declares', () => {
    const file = {
      ...identityStart(null),
      birthCountry: 'FR',
      birthCommune: '49007',
      birthPlace: 'Angers',
      nationality: 'BE',
      other: 'yes',
    }
    const read = {
      ...base,
      identity: { ...identity, birthPlace: 'Rodez (12)', birthCommune: '12202' },
    }
    const filled = filledIdentity(file, read, file)
    // The town without the department printed beside it; the nationalities the file declares
    // stay, a piece showing one of hers.
    expect([filled.birthCommune, filled.birthPlace, filled.nationality, filled.other]).toEqual([
      '12202',
      'Rodez',
      'BE',
      'yes',
    ])
    // The town as the commune list writes it, when the server found it: never as printed.
    const listed = {
      ...read,
      identity: { ...read.identity, birthPlace: 'RODEZ (12)', birthTown: 'Rodez' },
    }
    expect(filledIdentity(file, listed, file).birthPlace).toBe('Rodez')
    // An empty nationality takes the one read.
    expect(filledIdentity({ ...file, nationality: '' }, read, file).nationality).toBe('FR')
    // Typed by the person: kept, the place as a whole.
    const typed = { ...file, birthCommune: '75056', birthPlace: 'Paris', nationality: 'IT' }
    const kept = filledIdentity(typed, read, file)
    expect([kept.birthCommune, kept.birthPlace, kept.nationality, kept.other]).toEqual([
      '75056',
      'Paris',
      'IT',
      'yes',
    ])
    // Born abroad on the piece: the file's commune goes with its country.
    const abroad = filledIdentity(
      file,
      { ...base, identity: { ...identity, birthCountry: 'PT', birthPlace: 'Porto' } },
      file,
    )
    expect([abroad.birthCountry, abroad.birthCommune, abroad.birthPlace]).toEqual([
      'PT',
      '',
      'Porto',
    ])
  })

  it('fills the account from the RIB, its IBAN in groups of four', () => {
    expect(spacedIban('fr5100000000000000000000741')).toBe('FR51 0000 0000 0000 0000 0000 741')
    expect(
      filledBank(
        { iban: '', bic: 'TYPED', accountHolder: '', joint: '' },
        {
          ...base,
          rib: { iban: 'FR5100000000000000000000741', bic: 'DEMOFRPPXXX', accountHolder: null },
        },
      ),
    ).toEqual({
      iban: 'FR51 0000 0000 0000 0000 0000 741',
      bic: 'TYPED',
      accountHolder: '',
      joint: '',
    })
    // The holder goes into the field without the civility the RIB writes before the name.
    const holder = (accountHolder: string) =>
      filledBank(
        { iban: '', bic: '', accountHolder: '', joint: '' },
        { ...base, rib: { iban: null, bic: null, accountHolder } },
      ).accountHolder
    expect([
      holder('Mme Mathilde Aubrac'),
      holder('M. Paul Aubrac'),
      holder('Mmeline Roy'),
    ]).toEqual(['Mathilde Aubrac', 'Paul Aubrac', 'Mmeline Roy'])
  })

  it('finds the commune of a birth in France by its name, only when one bears it', () => {
    const communes = [
      { code: '12202', name: 'Rodez' },
      { code: '42999', name: 'Saint-Étienne', former: true },
      { code: '42218', name: 'Saint-Étienne' },
      { code: '93066', name: 'Saint-Denis' },
      { code: '97411', name: 'Saint-Denis' },
      { code: '97209', name: 'Fort-de-France' },
      { code: '2A004', name: 'Ajaccio' },
    ]
    const code = (written: string) => communeNamed(written, communes)?.code ?? null
    // Its code, and its name as the list writes it.
    expect(communeNamed('RODEZ (12)', communes)).toEqual({ code: '12202', name: 'Rodez' })
    expect(code('Saint Etienne')).toBe('42218')
    expect(communeNamed('saint etienne', communes)?.name).toBe('Saint-Étienne')
    // Two communes of one name: the department printed beside it chooses, else none.
    expect([code('Saint-Denis'), code('Saint-Denis (93)'), code('Saint-Denis (974)')]).toEqual([
      null,
      '93066',
      '97411',
    ])
    expect([code('Fort-de-France (972)'), code('Ajaccio (2A)')]).toEqual(['97209', '2A004'])
    expect(code('Nulle Part')).toBe(null)
    // A former commune of another department is another place: the person chooses. One of the
    // same department is the commune nouvelle that kept its name.
    const elsewhere = [
      { code: '61001', name: 'Mortagne', former: true },
      { code: '88001', name: 'Mortagne' },
    ]
    const merged = [
      { code: '61001', name: 'Mortagne', former: true },
      { code: '61002', name: 'Mortagne' },
    ]
    expect([communeNamed('Mortagne', elsewhere), communeNamed('Mortagne', merged)?.code]).toEqual([
      null,
      '61002',
    ])
  })
})

describe('« Lu dans … » for each entry (D3 v137)', () => {
  it('says the bands and the letter’s date (`-revenus`)', () => {
    const read = {
      ...base,
      sentOn: '2026-11-08',
      situation: {
        ...situation,
        incomeBand: '50k_to_100k',
        netWealthBand: '300k_to_1m',
        financialAssetsBand: '150k_to_300k',
        debtServiceBand: 'none',
      },
    }
    expect(readSentence('means', read, 'post', fr, labels)).toBe(
      'Revenus du foyer de 50 000 à 100 000 €, patrimoine net de 300 000 à 1 000 000 €, dont placements financiers de 150 000 à 300 000 €, aucun emprunt. Daté du 08/11/2026.',
    )
    expect(readSentence('means', read, 'email', en, labels).startsWith('Household income')).toBe(
      true,
    )
  })

  it('quotes the sentence read for the situation and the origin, with the e-mail’s hour once served', () => {
    const read = {
      ...base,
      sentOn: '2026-11-12',
      sentAt: '2026-11-12T08:02:00Z',
      quotes: { situation: 'Je suis à la retraite depuis le 1er novembre.', origin: null },
    }
    expect(readSentence('work', read, 'email', fr, labels)).toBe(
      '« Je suis à la retraite depuis le 1er novembre. » Envoyé le 12/11/2026 à 09:02.',
    )
    // Today `core` serves neither: the day alone.
    expect(readSentence('origin', { ...base, sentOn: '2026-11-12' }, 'email', fr, labels)).toBe(
      'Envoyé le 12/11/2026.',
    )
  })

  it('says the countries and the tax notice (`-fiscal`)', () => {
    const read = {
      ...base,
      residences: [{ country: 'FR', tin: '1 23 45 678 901 23' }],
      taxNotice: { noticeYear: 2026, incomeYear: 2025 },
    }
    expect(readSentence('tax', read, 'post', fr, labels)).toBe(
      'Résidence fiscale en France, numéro fiscal 1 23 45 678 901 23. Avis de 2026 sur les revenus de 2025.',
    )
    expect(
      readSentence(
        'tax',
        { ...base, residences: [{ country: 'PT', tin: null }] },
        'post',
        fr,
        labels,
      ),
    ).toBe('Résidence fiscale au Portugal.')
  })

  it('says a permit in the masculine, and a person by the form’s civility when none is read', () => {
    const permit = {
      ...identity,
      type: 'residence_permit',
      civility: null,
      issuedOn: null,
      expiresOn: null,
    }
    const says = (civility: string) =>
      readSentence('identity', { ...base, identity: permit }, 'post', fr, { ...labels, civility })
    // « titre de séjour » is masculine: « délivré ».
    expect([
      says('M.').includes('délivré par la France.'),
      says('M.').includes('né le 03/06/1981'),
    ]).toEqual([true, true])
    expect(says('Mme')).toContain('née le 03/06/1981')
  })

  it('says the piece and the person (`-identite`), a passport in the masculine', () => {
    expect(readSentence('identity', { ...base, identity }, 'post', fr, labels)).toBe(
      'Carte nationale d’identité n° X4RT7HQ29, délivrée par la France le 21/10/2026, valable jusqu’au 20/10/2036. Mathilde, Claire Aubrac, née le 03/06/1981 à Rodez, France, de nationalité française.',
    )
    const passport = {
      ...identity,
      type: 'passport',
      issuedOn: null,
      civility: 'M.',
      expiresOn: null,
    }
    expect(readSentence('identity', { ...base, identity: passport }, 'post', fr, labels)).toBe(
      'Passeport n° X4RT7HQ29, délivré par la France. Mathilde, Claire Aubrac, né le 03/06/1981 à Rodez, France, de nationalité française.',
    )
  })

  it('says what the side not received carries (D3 v137 `-identite-recto`)', () => {
    const front = { ...identity, issuedOn: null, sides: 'front' }
    expect(readSentence('identity', { ...base, identity: front }, 'post', fr, labels)).toBe(
      'Carte nationale d’identité n° X4RT7HQ29, délivrée par la France, valable jusqu’au 20/10/2036. Mathilde, Claire Aubrac, née le 03/06/1981 à Rodez, France, de nationalité française. Date de délivrance : au verso.',
    )
    const back = { ...identity, number: null, expiresOn: null, sides: 'back' }
    expect(readSentence('identity', { ...base, identity: back }, 'post', fr, labels)).toContain(
      'française. Numéro : au recto, date d’expiration : au recto.',
    )
    // Both sides, or a passport: nothing is said missing.
    for (const one of [
      { ...identity, issuedOn: null, sides: 'both' },
      { ...identity, type: 'passport', issuedOn: null, sides: 'front' },
    ]) {
      expect(
        readSentence('identity', { ...base, identity: one }, 'post', fr, labels).includes(' : au '),
      ).toBe(false)
    }
  })

  it('says the account (`-banque`)', () => {
    const rib = {
      iban: 'FR5100000000000000000000741',
      bic: 'DEMOFRPPXXX',
      accountHolder: 'Mme Mathilde Aubrac',
    }
    expect(readSentence('bank', { ...base, rib }, 'post', fr, labels)).toBe(
      'IBAN FR51 0000 0000 0000 0000 0000 741, BIC DEMOFRPPXXX, au nom de Mme Mathilde Aubrac.',
    )
    expect(
      readSentence('bank', { ...base, rib }, 'post', en, labels).endsWith(
        'in the name of Mme Mathilde Aubrac.',
      ),
    ).toBe(true)
  })
})
