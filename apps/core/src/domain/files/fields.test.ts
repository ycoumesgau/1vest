import { describe, expect, it } from 'vitest'
import { SOURCES_OF_FUNDS } from '../subscriptions/service'
import { blockingFields, fileCompleteness } from './completeness'
import {
  addMonths,
  bicOf,
  checkBlock,
  completeBlock,
  documentsOf,
  effectiveExpiry,
  ibanValid,
  type PersonBlockKind,
  parisDay,
  parseBlock,
  WEALTH_ORIGINS,
} from './fields'
import { wholePersonBlocks } from './fixtures'
import { BANDS_PARAMETER, FILE_CHECKS, FILE_DEFAULTS, SECTORS_PARAMETER } from './parameters'

const ctx = { today: '2026-11-30', newFile: true }
const shape = (kind: Parameters<typeof parseBlock>[0], data: Record<string, unknown>) => {
  const parsed = parseBlock(kind, data)
  if ('refused' in parsed) throw new Error(JSON.stringify(parsed.refused))
  return parsed.data
}

describe('the shape of a block (parseBlock)', () => {
  it('refuses a key no map names, a wrong type, a choice outside its list', () => {
    expect(parseBlock('identity', { nickname: 'Cam' })).toEqual({
      refused: { nickname: 'unknown' },
    })
    expect(parseBlock('identity', { birthDate: 19660412 })).toEqual({
      refused: { birthDate: 'type' },
    })
    expect(parseBlock('identity', { civility: 'Dr' })).toEqual({
      refused: { civility: 'unknown_choice' },
    })
    expect(parseBlock('identity', { idDocument: { kind: 'card' } })).toEqual({
      refused: { 'idDocument.kind': 'unknown' },
    })
    expect(parseBlock('wealth_and_source_of_funds', { incomeBand: '100k_to_200k' })).toEqual({
      refused: { incomeBand: 'unknown_choice' },
    })
    expect(parseBlock('wealth_and_source_of_funds', { sector: 'industry' })).toEqual({
      refused: { sector: 'unknown_choice' },
    })
  })

  it('refuses an inherited key, a text too long and a list too long', () => {
    for (const body of ['{"__proto__":{}}', '{"constructor":"x"}', '{"toString":"x"}']) {
      const parsed = parseBlock('identity', JSON.parse(body))
      expect('refused' in parsed && Object.values(parsed.refused)).toEqual(['unknown'])
    }
    expect(parseBlock('identity', { lastName: 'x'.repeat(101) })).toEqual({
      refused: { lastName: 'too_long' },
    })
    expect(parseBlock('identity', { nationalities: ['FR', 'BE', 'IT', 'ES'] })).toEqual({
      refused: { nationalities: 'too_many' },
    })
    const row = { country: 'FR', tin: '0000000000001' }
    expect(parseBlock('tax_residence', { residences: Array(6).fill(row) })).toEqual({
      refused: { residences: 'too_many' },
    })
    expect('refused' in parseBlock('tax_residence', { residences: Array(5).fill(row) })).toBe(false)
  })

  it('refuses a country or a commune that does not exist', () => {
    expect(parseBlock('identity', { birthCountry: 'XX' })).toEqual({
      refused: { birthCountry: 'unknown_country' },
    })
    expect(parseBlock('identity', { nationalities: ['FR', 'ZZ'] })).toEqual({
      refused: { nationalities: 'unknown_country' },
    })
    expect(parseBlock('identity', { birthCommune: '69999' })).toEqual({
      refused: { birthCommune: 'unknown_commune' },
    })
    expect(shape('identity', { birthCommune: '74011' })).toEqual({ birthCommune: '74011' })
  })

  it('keeps a typed value that is only wrong, trims, and leaves a cleared field out', () => {
    expect(
      shape('identity', { birthDate: '31/02/1990', lastName: '  Vasseur ', birthName: '' }),
    ).toEqual({
      birthDate: '31/02/1990',
      lastName: 'Vasseur',
    })
    expect(shape('bank_details', { iban: 'fr76 3000 6000 0112 3456 7890 189' })).toEqual({
      iban: 'FR7630006000011234567890189',
    })
    expect(shape('contact', { phone: '+33 6 12 34 56 78' })).toEqual({ phone: '+33612345678' })
  })

  it('leaves out what core computes, so that a block read and sent back is taken', () => {
    expect(
      shape('identity', {
        birthDepartment: '69',
        idDocument: { type: 'passport', effectiveExpiresOn: '2040-01-01' },
      }),
    ).toEqual({ idDocument: { type: 'passport' } })
    expect(shape('contact', { email: 'x@example.org', phone: '+33612345678' })).toEqual({
      phone: '+33612345678',
    })
  })

  it('takes the codes of the origin of funds the declarations offer', () => {
    expect([...WEALTH_ORIGINS]).toEqual([...SOURCES_OF_FUNDS])
  })
})

describe('the effective expiry of an identity document (decree 2013-1188)', () => {
  const card = { type: 'identity_card', issuingCountry: 'FR', expiresOn: '2023-06-01' }
  it('gives five more years to a French card issued to an adult from 2004 to 2013', () => {
    expect(effectiveExpiry({ ...card, issuedOn: '2013-06-02' }, '1980-01-01')).toBe('2028-06-01')
    expect(effectiveExpiry({ ...card, issuedOn: '2004-01-02' }, '1980-01-01')).toBe('2028-06-01')
  })
  it('keeps the printed date otherwise', () => {
    // Issued to a minor, before or after the window, abroad, or a passport.
    expect(effectiveExpiry({ ...card, issuedOn: '2013-06-02' }, '2000-01-01')).toBe('2023-06-01')
    expect(effectiveExpiry({ ...card, issuedOn: '2004-01-01' }, '1980-01-01')).toBe('2023-06-01')
    expect(effectiveExpiry({ ...card, issuedOn: '2014-01-01' }, '1980-01-01')).toBe('2023-06-01')
    expect(
      effectiveExpiry({ ...card, issuingCountry: 'BE', issuedOn: '2010-01-01' }, '1980-01-01'),
    ).toBe('2023-06-01')
    expect(
      effectiveExpiry({ ...card, type: 'passport', issuedOn: '2010-01-01' }, '1980-01-01'),
    ).toBe('2023-06-01')
    expect(effectiveExpiry({ type: 'passport' }, null)).toBeNull()
  })
  it('counts months to the end of a shorter month', () => {
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28')
    expect(addMonths('2024-02-29', 60)).toBe('2029-02-28')
  })
})

describe('the IBAN', () => {
  it('checks the format and the check digits, and takes the demo’s fictitious account', () => {
    expect(ibanValid('FR76 3000 6000 0112 3456 7890 189')).toBe(true)
    expect(ibanValid('FR76 3000 6000 0112 3456 7890 188')).toBe(false)
    // Mod 97 gives 0 here, not 1.
    expect(ibanValid('FR75 3000 6000 0112 3456 7890 189')).toBe(false)
    expect(ibanValid('FR00 0000 0000 0000 0000 0000 000')).toBe(true)
    expect(ibanValid('FR76 3000 6000')).toBe(false)
    expect(ibanValid('DE89370400440532013000')).toBe(true)
    // Its country's length (ISO 13616's registry): a German one typed halfway has check digits
    // that hold, and is still not one; a country with no IBAN has none.
    expect(ibanValid('DE40 3704 0044 053')).toBe(false)
    expect(ibanValid('US40 3704 0044 053')).toBe(false)
    // The demo's zeros typed halfway are not its account either.
    expect(ibanValid('FR00 0000 0000 0000')).toBe(false)
  })

  it('derives the BIC from the IBAN where core knows the bank (PAR-24, #709)', () => {
    expect(bicOf('FR00 0000 0000 0000 0000 0000 000')).toBe('DEMOFRPP')
    expect(bicOf('FR76 3000 4000 0312 3456 7890 143')).toBe('BNPAFRPP')
    // A bank not in the list, an IBAN of another country, an invalid one: none derived.
    expect(bicOf('FR91 9999 9000 0312 3456 7890 143')).toBeNull()
    expect(bicOf('DE89370400440532013000')).toBeNull()
    expect(bicOf('MC58 1122 2000 0101 2345 6789 030')).toBeNull()
    expect(bicOf('FR76 3000 4000 0312 3456 7890 144')).toBeNull()
    // A block saved with no BIC gets the derived one; a BIC sent is kept as sent.
    const parsed = (data: Record<string, unknown>) => {
      const shape = completeBlock('bank_details', data, {
        previous: null,
        onBehalf: true,
        email: null,
        birthDate: null,
        today: '2026-12-12',
      })
      return 'data' in shape ? shape.data.bic : shape
    }
    expect(parsed({ iban: 'FR00 0000 0000 0000 0000 0000 000' })).toBe('DEMOFRPP')
    expect(parsed({ iban: 'FR76 3000 4000 0312 3456 7890 143', bic: 'AGRIFRPP' })).toBe('AGRIFRPP')
    expect(parsed({ iban: 'FR91 9999 9000 0312 3456 7890 143' })).toBeUndefined()
  })
})

describe('what a block lacks and its points (checkBlock)', () => {
  it('says what is missing, the commune for a birth in France and the city elsewhere', () => {
    expect(
      checkBlock('identity', { birthCountry: 'FR' }, ctx).missing.includes('birthCommune'),
    ).toBe(true)
    expect(checkBlock('identity', { birthCountry: 'CH' }, ctx).missing.includes('birthPlace')).toBe(
      true,
    )
    // A commune that no list holds is typed by hand (PRD 1.14), and the middle office sees it.
    const byHand = checkBlock('identity', { birthCountry: 'FR', birthPlace: 'Ancien lieu' }, ctx)
    expect([byHand.missing.includes('birthCommune'), byHand.points]).toEqual([
      false,
      [{ field: 'birthPlace', code: 'commune_by_hand', level: 'warning' }],
    ])
    expect(
      checkBlock('pep_status', { isPep: true, closeToPep: false }, ctx).missing.includes(
        'details.function',
      ),
    ).toBe(true)
    const tax = checkBlock('tax_residence', { residences: [{ country: 'FR' }] }, ctx).missing
    expect([tax.includes('residences.0.tin'), tax.includes('residences.0.country')]).toEqual([
      true,
      false,
    ])
  })

  it('blocks an expired document and a proof too old for a new file, and warns for an update', () => {
    const identity = {
      birthDate: '1980-01-01',
      idDocument: {
        type: 'passport',
        issuingCountry: 'FR',
        issuedOn: '2015-01-01',
        expiresOn: '2025-01-01',
      },
    }
    expect(checkBlock('identity', identity, ctx).points).toEqual([
      { field: 'idDocument.expiresOn', code: 'expired', level: 'blocking' },
    ])
    expect(checkBlock('identity', identity, { ...ctx, newFile: false }).points).toEqual([
      { field: 'idDocument.expiresOn', code: 'expired', level: 'warning' },
    ])
    const proof = { proof: { type: 'energy_bill', date: '2026-08-29' } }
    expect(checkBlock('contact', proof, ctx).points.map((p) => p.code)).toEqual(['too_old'])
    expect(
      checkBlock('contact', { proof: { type: 'energy_bill', date: '2026-08-30' } }, ctx).points,
    ).toEqual([])
    // A home insurance certificate is held to its own row of « Validité des pièces » (BO-94),
    // a bill to the bills' months whatever insurance's.
    const longer = { ...ctx, validity: { homeInsuranceMonths: 12 } }
    const insured = { proof: { type: 'home_insurance', date: '2026-08-29' } }
    expect([
      checkBlock('contact', insured, longer).points,
      checkBlock('contact', insured, ctx).points.map((p) => p.code),
      checkBlock('contact', proof, longer).points.map((p) => p.code),
    ]).toEqual([[], ['too_old'], ['too_old']])
    // A host's proof is held to the bills' months, whatever the holder's own proof was.
    const atHost = { hosted: true, host: { proofDate: '2026-08-29' }, proof: insured.proof }
    expect(checkBlock('contact', atHost, longer).points.some((p) => p.code === 'too_old')).toBe(
      true,
    )
    // Counted at its reception when the back office's entry says it (D3 v138): fresh then, too
    // old after; a day received after its date only; a reception to come is not one: today
    // counts. The holder's or the adviser's own `receivedOn` moves nothing: today counts.
    const staff = { ...ctx, staffEntry: true }
    const received = (
      receivedOn: string,
      date = '2026-08-29',
      at: Parameters<typeof checkBlock>[2] = staff,
    ) =>
      checkBlock('contact', { proof: { type: 'energy_bill', date, receivedOn } }, at).points.map(
        (p) => `${p.field}:${p.code}`,
      )
    expect([
      received('2026-09-15'),
      received('2026-11-30', '2026-08-01'),
      received('2026-09-15', '2026-10-01'),
      received('2099-01-01', '2026-12-15'),
      received('2026-09-15', '2026-08-29', ctx),
      received('2026-02-10', '2026-02-01', { ...ctx, staffEntry: false }),
    ]).toEqual([
      [],
      ['proof.date:too_old'],
      ['proof.date:in_future'],
      ['proof.date:in_future'],
      ['proof.date:too_old'],
      ['proof.date:too_old'],
    ])
    // A person hosted proves the address by the host's documents, held to the same age.
    const hosted = checkBlock(
      'contact',
      { hosted: true, host: { name: 'Jean Martin', proofDate: '2026-08-29' } },
      ctx,
    )
    expect([
      hosted.missing.includes('host.attestationDocumentId'),
      hosted.missing.includes('proof.type'),
      hosted.points.map((p) => `${p.field}:${p.code}`),
    ]).toEqual([true, false, ['host.proofDate:too_old']])
    // The host's proof, counted at its reception too.
    expect(
      checkBlock(
        'contact',
        {
          hosted: true,
          host: { name: 'Jean Martin', proofDate: '2026-08-29', receivedOn: '2026-09-15' },
        },
        staff,
      ).points,
    ).toEqual([])
    // The latest tax notice counts whatever its date.
    expect(
      checkBlock('contact', { proof: { type: 'tax_notice', date: '2025-09-01' } }, ctx).points,
    ).toEqual([])
  })

  it('blocks a minor and a wrong number; warns of a United States person, an account outside the EEA', () => {
    const level = (kind: Parameters<typeof checkBlock>[0], data: Record<string, unknown>) =>
      checkBlock(kind, data, ctx).points.map((p) => `${p.code}:${p.level}`)
    expect(level('identity', { nationalities: ['US'] })).toEqual(['us_person:warning'])
    expect(level('tax_residence', { usPerson: true })).toEqual(['us_person:warning'])
    expect(level('bank_details', { iban: 'CH9300762011623852957' })).toEqual([
      'outside_eea:warning',
    ])
    expect(level('identity', { birthDate: '2009-01-01' })).toEqual(['minor:blocking'])
    expect(checkBlock('identity', { birthDate: '2009-01-01' }, ctx).points[0]?.code).toBe('minor')
    // Eighteen on the day is an adult.
    expect(checkBlock('identity', { birthDate: '2008-11-30' }, ctx).points).toEqual([])
    expect(checkBlock('identity', { birthDate: '2008-12-01' }, ctx).points[0]?.code).toBe('minor')
    expect(
      checkBlock('tax_residence', { residences: [{ country: 'US', tin: '1' }] }, ctx).points.map(
        (p) => `${p.field}:${p.code}`,
      ),
    ).toEqual(['residences.0.country:us_person'])
    expect(checkBlock('tax_residence', { selfCertification: false }, ctx).points).toEqual([
      { field: 'selfCertification', code: 'not_certified', level: 'blocking' },
    ])
    expect(checkBlock('bank_details', { bic: 'BNPAFRPP' }, ctx).points).toEqual([])
    expect(checkBlock('bank_details', { bic: 'BNPAFRP' }, ctx).points[0]?.code).toBe('bic_format')
    // INV-45: a BIC of another country than the IBAN's is a warning; overseas France is France.
    const fr = 'FR7600000000000000000000000'
    expect(checkBlock('bank_details', { iban: fr, bic: 'DEMOFRPP' }, ctx).points).toEqual([])
    expect(checkBlock('bank_details', { iban: fr, bic: 'DEMOGPGX' }, ctx).points).toEqual([])
    expect(checkBlock('bank_details', { iban: fr, bic: 'DEMODEFF' }, ctx).points).toEqual([
      { field: 'bic', code: 'bic_country', level: 'warning' },
    ])
    // A Jersey bank's account has a British IBAN; an IBAN that fails its check is that point only.
    expect(
      checkBlock('bank_details', { iban: 'GB33BUKB20201555555555', bic: 'DEMOJESH' }, ctx).points,
    ).toEqual([{ field: 'iban', code: 'outside_eea', level: 'warning' }])
    expect(
      checkBlock('bank_details', { iban: 'FR1234', bic: 'DEMODEFF' }, ctx).points.map(
        (p) => p.code,
      ),
    ).toEqual(['iban_check'])
    // A French IBAN has 27 characters.
    expect(ibanValid('FR760000000000000000000000')).toBe(false)
    expect(checkBlock('identity', { nationalities: ['FR', 'US'] }, ctx).points[0]?.code).toBe(
      'us_person',
    )
    expect(checkBlock('tax_residence', { usPerson: true }, ctx).points[0]?.code).toBe('us_person')
    expect(checkBlock('bank_details', { iban: 'CH9300762011623852957' }, ctx).points[0]?.code).toBe(
      'outside_eea',
    )
    expect(
      checkBlock('bank_details', { iban: 'FR7630006000011234567890188' }, ctx).points[0]?.code,
    ).toBe('iban_check')
    // INV-45, rule 4: an account in another name than the holder's is a point.
    const named = { ...ctx, holderNames: ['Rouvière'] }
    expect(
      checkBlock('bank_details', { accountHolder: 'M. Etienne ROUVIERE' }, named).points,
    ).toEqual([])
    expect(checkBlock('bank_details', { accountHolder: 'Jean Martin' }, named).points).toEqual([
      { field: 'accountHolder', code: 'holder_name', level: 'warning' },
    ])
    // Rule 2, PAR-24-etapes-etats state 6: his company's account blocks, his own name in it or not.
    for (const company of [
      'Rouvière Conseil SAS',
      'SARL Rouvière',
      'S.A.S. Rouvière & Fils',
      'Société civile Rouvière',
      'Rouvière Holding',
      'Rouviere GmbH',
    ]) {
      expect(checkBlock('bank_details', { accountHolder: company }, named).points).toEqual([
        { field: 'accountHolder', code: 'company_account', level: 'blocking' },
      ])
    }
    // Not a word inside a name: « Sasha », « Salomé », « Scarlett » are people.
    for (const person of ['Sasha Rouvière', 'Salomé Rouvière', 'M. et Mme Rouvière']) {
      expect(checkBlock('bank_details', { accountHolder: person }, named).points).toEqual([])
    }
    // Nor a word of the holder's own names, which a legal form may spell: her own account.
    expect(
      checkBlock('bank_details', { accountHolder: 'Ana de Sá' }, { ...ctx, holderNames: ['de Sá'] })
        .points,
    ).toEqual([])
    expect(
      checkBlock(
        'bank_details',
        { accountHolder: 'Earl Martin' },
        { ...ctx, holderNames: ['Martin'], holderFirstNames: 'Earl' },
      ).points,
    ).toEqual([])
    // Her own name in the account of her company still blocks.
    expect(
      checkBlock(
        'bank_details',
        { accountHolder: 'Sá Conseil SAS' },
        { ...ctx, holderNames: ['de Sá'] },
      ).points,
    ).toEqual([{ field: 'accountHolder', code: 'company_account', level: 'blocking' }])
    expect(
      checkBlock('tax_residence', { residences: [{ country: 'FR', tin: '12345' }] }, ctx).points[0]
        ?.code,
    ).toBe('tin_format')
    expect(checkBlock('identity', { birthDate: '1990-02-31' }, ctx).points[0]?.code).toBe(
      'invalid_date',
    )
    for (const path of ['startedOn', 'endedOn']) {
      expect(checkBlock('pep_status', { relative: { [path]: '2020-02-31' } }, ctx).points).toEqual([
        { field: `relative.${path}`, code: 'invalid_date', level: 'blocking' },
      ])
    }
  })
})

describe('each branch of the field map, one case each (required, checkBlock)', () => {
  const today = parisDay(new Date())
  const whole = wholePersonBlocks('00000000-0000-4000-8000-000000000001')
  const at = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)
  type Case = {
    name: string
    kind: PersonBlockKind
    edit: Record<string, unknown>
    newFile?: boolean
    holderNames?: string[]
    /** Missing, and not missing. */
    missing?: string[]
    present?: string[]
    /** The block's points, exactly, as `field:code:level`. */
    points?: string[]
  }
  const cases: Case[] = [
    {
      name: 'a birth in France asks the commune, a name typed by hand stands in for it',
      kind: 'identity',
      edit: { birthCommune: undefined, birthPlace: undefined },
      missing: ['birthCommune'],
      present: ['birthPlace'],
    },
    {
      name: 'a birth abroad asks the city, not the commune',
      kind: 'identity',
      edit: { birthCountry: 'CH', birthCommune: undefined, birthPlace: undefined },
      missing: ['birthPlace'],
      present: ['birthCommune'],
    },
    {
      name: 'a birth date in the future is that, not a minor',
      kind: 'identity',
      edit: { birthDate: at(30) },
      points: ['birthDate:in_future:blocking'],
    },
    {
      name: 'a document issued in the future',
      kind: 'identity',
      edit: { idDocument: { ...(whole.identity?.idDocument as object), issuedOn: at(30) } },
      points: ['idDocument.issuedOn:in_future:blocking'],
    },
    {
      name: 'a phone without its country code',
      kind: 'contact',
      edit: { phone: '0639980001' },
      points: ['phone:international_format:blocking'],
    },
    {
      name: 'a phone written with spaces is in the format',
      kind: 'contact',
      edit: { phone: '+33 6 39 98 00 01' },
      points: [],
    },
    {
      name: 'a proof dated in the future',
      kind: 'contact',
      edit: { proof: { ...(whole.contact?.proof as object), date: at(3) } },
      points: ['proof.date:in_future:blocking'],
    },
    {
      name: 'a proof too old is a warning on an update',
      kind: 'contact',
      newFile: false,
      edit: { proof: { ...(whole.contact?.proof as object), date: at(-200) } },
      points: ['proof.date:too_old:warning'],
    },
    {
      name: 'a person hosted gives the host’s documents, not a proof of their own',
      kind: 'contact',
      edit: { hosted: true, proof: undefined },
      missing: ['host.attestationDocumentId', 'host.idDocumentId', 'host.proofDate'],
      present: ['proof.type', 'proof.documentId'],
    },
    {
      name: 'an executive names the company',
      kind: 'wealth_and_source_of_funds',
      edit: { professionalStatus: 'executive' },
      missing: ['company'],
    },
    {
      name: 'an employee does not name it',
      kind: 'wealth_and_source_of_funds',
      edit: {},
      present: ['company', 'sourceOfFundsDetail'],
      points: [],
    },
    {
      name: 'a student gives no sector, an employee does',
      kind: 'wealth_and_source_of_funds',
      edit: { professionalStatus: 'student', sector: undefined },
      present: ['sector'],
    },
    {
      name: 'an employee without a sector',
      kind: 'wealth_and_source_of_funds',
      edit: { sector: undefined },
      missing: ['sector'],
    },
    {
      name: 'an origin « other » says which',
      kind: 'wealth_and_source_of_funds',
      edit: { sourceOfFunds: ['savings', 'other'] },
      missing: ['sourceOfFundsDetail'],
    },
    {
      name: 'a residence without a number gives the reason, and « other » says which',
      kind: 'tax_residence',
      edit: { residences: [{ country: 'BE', noTinReason: 'other' }] },
      missing: ['residences.0.noTinOther'],
      present: ['residences.0.tin'],
    },
    {
      name: 'a reason other than « other » needs no text',
      kind: 'tax_residence',
      edit: { residences: [{ country: 'BE', noTinReason: 'not_issued' }] },
      present: ['residences.0.tin', 'residences.0.noTinOther'],
    },
    {
      name: 'another tax address is given whole',
      kind: 'tax_residence',
      edit: { sameAddress: false },
      missing: [
        'taxAddress.line1',
        'taxAddress.postalCode',
        'taxAddress.city',
        'taxAddress.country',
      ],
    },
    {
      name: 'the same address asks none',
      kind: 'tax_residence',
      edit: { sameAddress: true },
      present: ['taxAddress.line1'],
      points: [],
    },
    {
      name: 'residences the holder is unsure of are a warning',
      kind: 'tax_residence',
      edit: { uncertain: true },
      points: ['residences:uncertain:warning'],
    },
    {
      name: 'residences changed on behalf wait for the holder’s certification, on an update too',
      kind: 'tax_residence',
      newFile: false,
      edit: { selfCertification: undefined, certificationDue: true },
      points: ['selfCertification:certification_due:blocking'],
    },
    {
      name: 'a certification given again clears it',
      kind: 'tax_residence',
      newFile: false,
      edit: { certificationDue: true },
      points: [],
    },
    {
      name: 'a politically exposed person describes the function, not a relative',
      kind: 'pep_status',
      edit: { isPep: true },
      missing: ['details.function', 'details.country', 'details.startedOn'],
      present: ['relative.name', 'relative.link'],
    },
    {
      name: 'a person close to one names the relative, the link and the relative’s function',
      kind: 'pep_status',
      edit: { closeToPep: true },
      missing: [
        'relative.name',
        'relative.link',
        'relative.function',
        'relative.country',
        'relative.startedOn',
      ],
      present: ['details.function'],
    },
    {
      name: 'both « Oui » ask for both blocks, hers and the relative’s',
      kind: 'pep_status',
      edit: { isPep: true, closeToPep: true },
      missing: ['details.function', 'relative.name', 'relative.function'],
    },
    {
      name: 'an identity card has two sides',
      kind: 'identity',
      edit: { idDocument: { type: 'identity_card', documentId: 'd' } },
      missing: ['idDocument.backDocumentId'],
    },
    {
      name: 'a residence permit has two sides',
      kind: 'identity',
      edit: { idDocument: { type: 'residence_permit', documentId: 'd' } },
      missing: ['idDocument.backDocumentId'],
    },
    {
      name: 'a passport has one page',
      kind: 'identity',
      edit: { idDocument: { type: 'passport', documentId: 'd' } },
      present: ['idDocument.backDocumentId'],
    },
    {
      name: 'an account names its holder, its IBAN, its BIC and its statement',
      kind: 'bank_details',
      edit: { iban: undefined, bic: undefined, accountHolder: undefined, documentId: undefined },
      missing: ['iban', 'bic', 'accountHolder', 'documentId'],
    },
    {
      name: 'a holder’s name is found as a word, not inside another',
      kind: 'bank_details',
      holderNames: ['Li'],
      edit: { accountHolder: 'Olivier Martin' },
      points: ['accountHolder:holder_name:warning'],
    },
  ]

  it.each(cases)('$name', (c) => {
    const data: Record<string, unknown> = { ...whole[c.kind], ...c.edit }
    for (const [k, v] of Object.entries(data)) if (v === undefined) delete data[k]
    const check = checkBlock(c.kind, data, {
      today,
      newFile: c.newFile ?? true,
      holderNames: c.holderNames,
    })
    for (const path of c.missing ?? []) expect(check.missing.includes(path), path).toBe(true)
    for (const path of c.present ?? []) expect(check.missing.includes(path), path).toBe(false)
    if (c.points) {
      expect(check.points.map((p) => `${p.field}:${p.code}:${p.level}`)).toEqual(c.points)
    }
  })

  it('starts from whole blocks, with nothing missing and no point', () => {
    for (const kind of Object.keys(whole) as PersonBlockKind[]) {
      expect(checkBlock(kind, whole[kind] ?? {}, { today, newFile: true }), kind).toEqual({
        missing: [],
        points: [],
      })
    }
  })
})

describe('a block made whole before it is written (completeBlock)', () => {
  const base = {
    previous: null,
    onBehalf: false,
    email: null,
    birthDate: null,
    today: '2026-11-30',
  }

  it('keeps the phone the back office read masked, when an entry sends it back (#160, BO-21)', () => {
    const previous = { phone: '+33 6 12 34 56 78', address: { line1: '21 quai Pierre Scize' } }
    const onBehalf = { ...base, onBehalf: true, previous }
    const address = {
      line1: '8 rue des Tanneurs',
      postalCode: '69005',
      city: 'Lyon',
      country: 'FR',
    }
    expect(completeBlock('contact', { phone: '•••78', address }, onBehalf)).toEqual({
      data: { phone: '+33 6 12 34 56 78', address },
    })
    // The mask of another number, or with no number before, is no number.
    expect([
      completeBlock('contact', { phone: '•••00', address }, onBehalf),
      completeBlock('contact', { phone: '•••78', address }, { ...onBehalf, previous: null }),
    ]).toEqual([{ refused: { phone: 'masked' } }, { refused: { phone: 'masked' } }])
    // A number typed in clear is written as typed.
    expect(completeBlock('contact', { phone: '+33700000000', address }, onBehalf)).toEqual({
      data: { phone: '+33700000000', address },
    })
  })

  it('leaves the old proof behind when an address is entered on behalf (D3 v130, INV-42)', () => {
    const proof = { type: 'energy_bill', date: '2026-10-01', documentId: 'p1', source: 'email' }
    const host = { name: 'Paul Aubrac', attestationDocumentId: 'a1' }
    const old = { line1: '21 quai Pierre Scize', postalCode: '69009', city: 'Lyon', country: 'FR' }
    const address = { ...old, line1: '8 rue des Tanneurs', postalCode: '69005' }
    const previous = { address: old, proof, hosted: true, host }
    const onBehalf = { ...base, onBehalf: true, previous }
    // The address changed, with the old proof sent back: the proof asked again.
    expect(completeBlock('contact', { address, proof, hosted: true, host }, onBehalf)).toEqual({
      data: { address },
    })
    // A new proof with it is kept; the same address keeps its proof.
    const fresh = { ...proof, documentId: 'p2', date: '2026-11-03' }
    expect([
      completeBlock('contact', { address, proof: fresh }, onBehalf),
      completeBlock('contact', { address: old, proof }, onBehalf),
    ]).toEqual([{ data: { address, proof: fresh } }, { data: { address: old, proof } }])
    // The holder's own change is hers: what she sends stays.
    expect(completeBlock('contact', { address, proof }, { ...base, previous })).toMatchObject({
      data: { address, proof: { documentId: 'p1' } },
    })
  })

  it('never writes a holder-only answer on behalf, and keeps the holder’s own', () => {
    expect(completeBlock('pep_status', { isPep: false }, { ...base, onBehalf: true })).toEqual({
      refused: { isPep: 'holder_only' },
    })
    expect(
      completeBlock(
        'pep_status',
        { isPep: false, details: { function: 'x' } },
        { ...base, onBehalf: true, previous: { isPep: false, closeToPep: true } },
      ),
    ).toEqual({ data: { isPep: false, closeToPep: true, details: { function: 'x' } } })
    expect(completeBlock('pep_status', { isPep: true }, base)).toEqual({ data: { isPep: true } })
    // Residences changed on their behalf need the holder's certification again (INV-44, 5).
    const certified = {
      residences: [{ country: 'FR', tin: '0000000000001' }],
      usPerson: false,
      selfCertification: true,
    }
    const onBehalf = { ...base, onBehalf: true, previous: certified }
    expect(completeBlock('tax_residence', { residences: certified.residences }, onBehalf)).toEqual({
      data: certified,
    })
    const changed = completeBlock(
      'tax_residence',
      { residences: [{ country: 'BE', tin: '1' }] },
      onBehalf,
    )
    const due = {
      residences: [{ country: 'BE', tin: '1' }],
      usPerson: false,
      certificationDue: true,
    }
    expect(changed).toEqual({ data: due })
    // Asked again until the holder gives it: a later save on behalf keeps it asked, the holder's
    // own save without it too, and their certification clears it.
    const later = { ...base, onBehalf: true, previous: due }
    expect(completeBlock('tax_residence', { residences: due.residences }, later)).toEqual({
      data: due,
    })
    expect(
      completeBlock('tax_residence', { residences: due.residences }, { ...base, previous: due }),
    ).toEqual({ data: { residences: due.residences, certificationDue: true } })
    expect(
      completeBlock(
        'tax_residence',
        { residences: due.residences, usPerson: false, selfCertification: true },
        { ...base, previous: due },
      ),
    ).toEqual({ data: { residences: due.residences, usPerson: false, selfCertification: true } })
    // Sent back in a body, the marker is `core`'s and is left out.
    expect(parseBlock('tax_residence', { certificationDue: false })).toEqual({ data: {} })
  })

  it('keeps another tax address only when the holder says it differs', () => {
    const taxAddress = {
      line1: '2 rue Exemple',
      postalCode: '1000',
      city: 'Bruxelles',
      country: 'BE',
    }
    expect(completeBlock('tax_residence', { sameAddress: true, taxAddress }, base)).toEqual({
      data: { sameAddress: true },
    })
    expect(completeBlock('tax_residence', { taxAddress }, base)).toEqual({ data: {} })
    expect(completeBlock('tax_residence', { sameAddress: false, taxAddress }, base)).toEqual({
      data: { sameAddress: false, taxAddress },
    })
  })

  it('fills the department and the name of the commune, and the effective expiry', () => {
    const made = completeBlock(
      'identity',
      {
        birthCountry: 'FR',
        birthCommune: '74010',
        birthDate: '1970-01-01',
        idDocument: {
          type: 'identity_card',
          issuingCountry: 'FR',
          issuedOn: '2012-01-01',
          expiresOn: '2022-01-01',
        },
      },
      { ...base, birthDate: '1970-01-01' },
    )
    expect(made).toMatchObject({
      data: {
        birthPlace: 'Annecy',
        birthDepartment: '74',
        idDocument: { effectiveExpiresOn: '2027-01-01' },
      },
    })
    expect(completeBlock('identity', { birthCountry: 'CH', birthCommune: '74010' }, base)).toEqual({
      refused: { birthCommune: 'france_only' },
    })
  })

  it('takes the birth name from the last name, and dates a document the holder deposits', () => {
    expect(completeBlock('identity', { lastName: 'Rouvière' }, base)).toEqual({
      data: { lastName: 'Rouvière', birthName: 'Rouvière' },
    })
    expect(completeBlock('identity', { lastName: 'Rouvière', birthName: 'Martin' }, base)).toEqual({
      data: { lastName: 'Rouvière', birthName: 'Martin' },
    })
    const doc = '00000000-0000-4000-8000-000000000001'
    expect(completeBlock('bank_details', { documentId: doc }, base)).toEqual({
      data: { documentId: doc, source: 'client_upload', receivedOn: '2026-11-30' },
    })
    // On the holder's behalf, the adviser says how and when it came (PAR-24).
    expect(completeBlock('bank_details', { documentId: doc }, { ...base, onBehalf: true })).toEqual(
      { data: { documentId: doc } },
    )
    expect(
      checkBlock('bank_details', { documentId: doc }, ctx).missing.filter((m) =>
        ['source', 'receivedOn'].includes(m),
      ),
    ).toEqual(['source', 'receivedOn'])
    // Every document a block names, the host's three and the tax notice among them.
    const host = { hosted: true, host: { attestationDocumentId: doc } }
    expect(
      checkBlock('contact', host, ctx).missing.filter((m) => m.startsWith('host.source')),
    ).toEqual(['host.source'])
    expect(completeBlock('contact', host, base)).toMatchObject({
      data: { host: { source: 'client_upload', receivedOn: '2026-11-30' } },
    })
    expect(
      checkBlock('tax_residence', { noticeDocumentId: doc }, ctx).missing.includes(
        'noticeReceivedOn',
      ),
    ).toBe(true)
    // The back side of an identity card, deposited first, carries the origin of both sides.
    const back = { idDocument: { backDocumentId: doc } }
    expect(
      checkBlock('identity', back, ctx).missing.filter((m) =>
        ['idDocument.source', 'idDocument.receivedOn'].includes(m),
      ),
    ).toEqual(['idDocument.source', 'idDocument.receivedOn'])
    expect(completeBlock('identity', back, base)).toMatchObject({
      data: { idDocument: { source: 'client_upload', receivedOn: '2026-11-30' } },
    })
  })

  it('writes the account’s address into the contact block', () => {
    expect(
      completeBlock('contact', { phone: '+33612345678' }, { ...base, email: 'a@b.fr' }),
    ).toEqual({
      data: { phone: '+33612345678', email: 'a@b.fr' },
    })
  })
})

describe('a file’s completeness', () => {
  it('holds an update by its blocking points only, not by a missing field', () => {
    const blocks = [{ kind: 'identity', data: { civility: 'Mme' } }]
    const now = new Date('2026-11-30T12:00:00Z')
    expect(fileCompleteness(blocks, { status: 'update_due', now }).blocking).toBe(false)
    const minor = [{ kind: 'identity', data: { birthDate: '2010-01-01' } }]
    const held = fileCompleteness(minor, { status: 'update_due', now })
    expect([held.blocking, blockingFields(held)]).toEqual([true, { 'identity.birthDate': 'minor' }])
  })

  it('reads the account against the identity block’s names, first names included (INV-45)', () => {
    const now = new Date('2026-11-30T12:00:00Z')
    const pointsOf = (accountHolder: string) =>
      fileCompleteness(
        [
          { kind: 'identity', data: { firstNames: 'Earl', lastName: 'de Sá' } },
          { kind: 'bank_details', data: { accountHolder } },
        ],
        { status: 'update_due', now },
      ).checks.bank_details?.points.map((p) => p.code)
    expect(pointsOf('Earl de Sá')).toEqual([])
    expect(pointsOf('Sá Conseil SARL')).toEqual(['company_account'])
  })

  it('ages a proof at its reception only on a version the back office entered', () => {
    const now = new Date('2026-11-30T12:00:00Z')
    const contact = { proof: { type: 'energy_bill', date: '2026-08-01', receivedOn: '2026-09-15' } }
    const pointsOf = (source: string) =>
      fileCompleteness([{ kind: 'contact', data: contact, source }], {
        status: 'draft',
        now,
      }).checks.contact?.points.map((p) => p.code)
    expect([
      pointsOf('backoffice_from_post'),
      pointsOf('backoffice_from_email'),
      pointsOf('holder'),
      pointsOf('adviser_on_behalf'),
    ]).toEqual([[], [], ['too_old'], ['too_old']])
  })

  it('names the absent blocks and the first missing field of each, as a refusal', () => {
    const result = fileCompleteness([{ kind: 'identity', data: { civility: 'Mme' } }], {
      status: 'draft',
      now: new Date('2026-11-30T12:00:00Z'),
    })
    expect(result.blocking).toBe(true)
    expect(result.absent).toEqual([
      'contact',
      'wealth_and_source_of_funds',
      'tax_residence',
      'pep_status',
      'bank_details',
    ])
    expect(blockingFields(result)).toMatchObject({
      'identity.lastName': 'required',
      contact: 'absent',
    })
  })

  it('takes a whole file, as the tests’ fixture fills it', () => {
    const blocks = Object.entries(wholePersonBlocks('00000000-0000-4000-8000-000000000001'))
    for (const [kind, data] of blocks) {
      expect(parseBlock(kind as Parameters<typeof parseBlock>[0], data)).not.toHaveProperty(
        'refused',
      )
    }
    const result = fileCompleteness(
      blocks.map(([kind, data]) => ({ kind, data })),
      { status: 'draft', now: new Date() },
    )
    expect([result.blocking, blockingFields(result)]).toEqual([false, {}])
  })
})

describe('the documents a block names', () => {
  it('finds each by its path, in objects and lists', () => {
    expect(
      documentsOf({
        idDocument: { type: 'passport', documentId: 'a' },
        residences: [{ country: 'FR', noticeDocumentId: 'b' }],
        documentId: 'c',
        document: 'not one',
      }),
    ).toEqual([
      { path: 'idDocument.documentId', id: 'a' },
      { path: 'residences.0.noticeDocumentId', id: 'b' },
      { path: 'documentId', id: 'c' },
    ])
  })
})

describe('the parameters of a file (BO-94)', () => {
  const check = (key: string, v: unknown) => FILE_CHECKS[key]?.(v) ?? null
  it('takes the defaults, and bands whose codes tell their bounds', () => {
    for (const [key, v] of [
      [BANDS_PARAMETER, FILE_DEFAULTS.bands],
      [SECTORS_PARAMETER, FILE_DEFAULTS.sectors],
      ['file.proof_max_months', 3],
      ['file.id_card_extension', true],
    ] as const) {
      expect(check(key, v)).toBe(null)
    }
    expect(check(BANDS_PARAMETER, { ...FILE_DEFAULTS.bands, income: ['low', 'high'] })).toEqual({
      value: 'bands_by_kind',
    })
    expect(check(SECTORS_PARAMETER, { codes: ['naf_a'], atRisk: ['weapons'] })).toEqual({
      value: 'codes_and_those_at_risk',
    })
    expect(check('file.proof_max_months', 0)).toEqual({ value: 'months_1_to_24' })
  })

  it('checks a block against the lists given, and the extension rule when on', () => {
    const lists = { bands: { ...FILE_DEFAULTS.bands, income: ['over_1m'] }, sectors: ['naf_a'] }
    expect(parseBlock('wealth_and_source_of_funds', { incomeBand: 'over_1m' }, lists)).toEqual({
      data: { incomeBand: 'over_1m' },
    })
    expect(parseBlock('wealth_and_source_of_funds', { sector: 'naf_b' }, lists)).toEqual({
      refused: { sector: 'unknown_choice' },
    })
    const card = {
      type: 'identity_card',
      issuingCountry: 'FR',
      issuedOn: '2012-01-01',
      expiresOn: '2022-01-01',
    }
    expect([
      effectiveExpiry(card, '1970-01-01'),
      effectiveExpiry(card, '1970-01-01', false),
    ]).toEqual(['2027-01-01', '2022-01-01'])
  })
})
