// PAR-24 (D2 v120): the steps' forms to the blocks of the client's file, and back.
import { describe, expect, it } from 'vitest'
import {
  bankValues,
  blockOf,
  contactValues,
  documentsOf,
  ibanValid,
  isoDay,
  mergeBlock,
  sameFaces,
  setAt,
  shownDocuments,
  taxValues,
  within,
} from './file-blocks'

function form(values: Record<string, string | string[]>) {
  const f = new FormData()
  for (const [k, v] of Object.entries(values)) {
    for (const one of Array.isArray(v) ? v : [v]) f.append(k, one)
  }
  return f
}

const today = new Date('2026-11-30T12:00:00Z')

describe('PAR-24, the days and the IBAN', () => {
  it('reads a French day, and refuses a day the calendar has not', () => {
    expect(isoDay('4/11/2026')).toBe('2026-11-04')
    expect(isoDay('31/02/2026')).toBeNull()
    expect(isoDay('2026-11-04')).toBeNull()
  })

  it('holds a proof of three months, not older', () => {
    expect(within('2026-08-30', 3, today)).toBe(true)
    expect(within('2026-08-29', 3, today)).toBe(false)
  })

  it('measures three months as core does, at the end of a month too', () => {
    expect(within('2026-03-01', 3, new Date('2026-05-31T12:00:00Z'))).toBe(true)
    expect(within('2026-02-27', 3, new Date('2026-05-31T12:00:00Z'))).toBe(false)
  })

  it('takes the demo’s visibly fictitious IBAN, as core does (rule 9)', () => {
    expect(ibanValid('FR00 0000 0000 0000 0000 0000 000')).toBe(true)
    expect(ibanValid('FR00 0000 0000')).toBe(false)
  })

  it('checks the IBAN by its check digits', () => {
    expect(ibanValid('FR76 3000 6000 0112 3456 7890 189')).toBe(true)
    expect(ibanValid('FR76 3000 6000 0112 3456 7890 188')).toBe(false)
    expect(ibanValid('not an iban')).toBe(false)
  })

  it('sets a value at a dotted path', () => {
    const data: Record<string, unknown> = { proof: { type: 'water_bill' } }
    setAt(data, 'proof.documentId', 'd1')
    setAt(data, 'host.idDocumentId', 'd2')
    expect(data).toEqual({
      proof: { type: 'water_bill', documentId: 'd1' },
      host: { idDocumentId: 'd2' },
    })
  })
})

describe('PAR-24 step 2, « Coordonnées »', () => {
  const filled = {
    line1: '8 rue de l’Essai',
    postalCode: '69002',
    city: 'Lyon',
    country: 'FR',
    proofType: 'energy_bill',
    proofDate: '04/11/2026',
    sameTaxAddress: 'on',
    phone: '+33 6 00 00 00 00',
  }

  it('writes the address, the proof, the phone compacted, and the tax address beside', () => {
    const built = blockOf('contact', form(filled), today)
    expect(built.fields).toEqual({})
    expect(built.data).toEqual({
      address: {
        line1: '8 rue de l’Essai',
        line2: null,
        postalCode: '69002',
        city: 'Lyon',
        country: 'FR',
      },
      phone: '+33600000000',
      hosted: false,
      proof: { type: 'energy_bill', date: '2026-11-04' },
    })
    expect(built.also).toEqual({
      kind: 'tax_residence',
      data: { sameAddress: true, taxAddress: null },
    })
  })

  it('refuses a proof of more than three months, and asks the tax address once unticked', () => {
    const { sameTaxAddress: _, ...rest } = filled
    const built = blockOf('contact', form({ ...rest, proofDate: '01/08/2026' }), today)
    expect(built.fields).toEqual({
      proofDate: 'too_old',
      taxLine1: 'required',
      taxPostalCode: 'required',
      taxCity: 'required',
      taxCountry: 'required',
    })
  })

  it('takes the latest tax notice whatever its date (INV-42, rule 2)', () => {
    const notice = form({ ...filled, proofType: 'tax_notice', proofDate: '01/06/2026' })
    expect(blockOf('contact', notice, today).fields).toEqual({})
  })

  it('asks the host’s three documents in place of the proof', () => {
    const hosted = form({ ...filled, hosted: 'on', hostProofDate: '28/10/2026' })
    const built = blockOf('contact', hosted, today)
    expect(built.fields).toEqual({})
    expect(built.data?.proof).toBeUndefined()
    expect(built.data?.host).toEqual({ proofDate: '2026-10-28' })
    // The host's proof is dated, and of three months at most (D2 v121).
    const old = blockOf(
      'contact',
      form({ ...filled, hosted: 'on', hostProofDate: '01/08/2026' }),
      today,
    )
    expect(old.fields).toEqual({ hostProofDate: 'too_old' })
    expect(blockOf('contact', form({ ...filled, hosted: 'on' }), today).fields).toEqual({
      hostProofDate: 'required',
    })
    expect(documentsOf('contact', hosted).map((d) => d.id)).toEqual([
      'host.attestationDocumentId',
      'host.idDocumentId',
      'host.proofDocumentId',
    ])
    expect(documentsOf('contact', form(filled)).map((d) => d.id)).toEqual(['proof.documentId'])
  })

  it('reads the blocks back, the tax address from its own block', () => {
    const values = contactValues(
      { address: { line1: 'x', country: 'FR' }, phone: '+33600000000' },
      { sameAddress: false, taxAddress: { line1: 'y', country: 'CH' } },
      null,
    )
    expect(values.sameTaxAddress).toBe(false)
    expect(values.taxCountry).toBe('CH')
    expect(values.phone).toBe('+33600000000')
  })
})

describe('PAR-24 step 3, « Situation professionnelle et financière »', () => {
  const filled = {
    professionalStatus: 'executive',
    profession: 'Chef d’entreprise',
    sector: 'naf_c',
    company: 'Rouvière Participations SAS',
    sourceOfFunds: ['professional_income', 'savings'],
    incomeBand: '150k_to_300k',
    netWealthBand: 'over_1m',
    financialAssetsBand: '300k_to_1m',
    debtServiceBand: '10k_to_20k',
  }

  it('writes the status, the sector and the company of a director, the bands', () => {
    const built = blockOf('situation', form(filled))
    expect(built.fields).toEqual({})
    expect(built.data).toEqual({ ...filled, sourceOfFundsDetail: null })
  })

  it('asks neither sector nor company of a client without activity, the detail of « Autre »', () => {
    const built = blockOf(
      'situation',
      form({ ...filled, professionalStatus: 'not_working', sourceOfFunds: ['other'] }),
    )
    expect(built.data?.sector).toBeNull()
    expect(built.data?.company).toBeNull()
    expect(built.fields).toEqual({ sourceOfFundsDetail: 'required' })
  })
})

describe('PAR-24 steps 4 and 5', () => {
  it('writes the country and the tax number only, a French one of 13 digits', () => {
    expect(blockOf('tax', form({ taxCountry: 'FR', tin: '0000000000000' }))).toEqual({
      data: { residences: [{ country: 'FR', tin: '0000000000000' }] },
      fields: {},
    })
    expect(blockOf('tax', form({ taxCountry: 'FR', tin: '123' })).fields).toEqual({
      tin: 'tin_fr',
    })
    expect(taxValues(undefined, 'FR')).toEqual({ taxCountry: 'FR', tin: '' })
  })

  it('writes the IBAN compacted, refuses a wrong one, reads it back by fours', () => {
    const built = blockOf(
      'bank',
      form({ iban: 'fr76 3000 6000 0112 3456 7890 189', accountHolder: 'M. Étienne ROUVIÈRE' }),
    )
    expect(built.data).toEqual({
      iban: 'FR7630006000011234567890189',
      accountHolder: 'M. Étienne ROUVIÈRE',
      jointAccount: false,
    })
    expect(blockOf('bank', form({ iban: 'FR00 0000', accountHolder: 'x' })).fields).toEqual({
      iban: 'iban',
    })
    expect(bankValues({ iban: 'FR76 3000 6000 0112 3456 7890 189' }).iban).toBe(
      'FR76 3000 6000 0112 3456 7890 189',
    )
  })
})

describe('PAR-24, a step merged into what its block holds', () => {
  it('merges objects one level down, the first residence only, and drops a stale proof or host', () => {
    expect(
      mergeBlock(
        { host: { name: 'H', proofDate: '2026-10-01' }, proof: { type: 'x' }, phone: '+33' },
        { hosted: true, host: { idDocumentId: 'd' } },
      ),
    ).toEqual({
      phone: '+33',
      hosted: true,
      host: { name: 'H', proofDate: '2026-10-01', idDocumentId: 'd' },
    })
    expect(
      mergeBlock(
        { host: { name: 'H' }, proof: { type: 'x', date: 'd' } },
        { hosted: false, proof: { type: 'y' } },
      ),
    ).toEqual({ hosted: false, proof: { type: 'y', date: 'd' } })
    expect(
      mergeBlock(
        { residences: [{ country: 'BE', noTinReason: 'r' }, { country: 'LU' }] },
        { residences: [{ country: 'FR', tin: '1' }] },
      ),
    ).toEqual({ residences: [{ country: 'FR', tin: '1', noTinReason: 'r' }, { country: 'LU' }] })
  })
})

describe('PAR-24, the back of the identity piece (#707, D2 v176 `PAR-24-verso`)', () => {
  const D1 = '11111111-1111-4111-8111-111111111111'
  const D2 = '22222222-2222-4222-8222-222222222222'
  const held = [
    { id: D1, title: 'cni-recto.jpg' },
    { id: D2, title: 'cni-verso.jpg' },
  ]
  const data = (idDocument: Record<string, unknown>) => ({ idDocument })

  it('shows the back a card names, and none when one file holds both faces', () => {
    const card = shownDocuments(
      'identity',
      data({ type: 'identity_card', documentId: D1, backDocumentId: D2 }),
      held,
    )
    expect(card.back?.title).toBe('cni-verso.jpg')
    const one = data({ type: 'identity_card', documentId: D1, backDocumentId: D1 })
    expect(sameFaces(one)).toBe(true)
    expect(shownDocuments('identity', one, held).back).toBe(undefined)
    expect(sameFaces(data({ type: 'identity_card', documentId: D1, backDocumentId: D2 }))).toBe(
      false,
    )
    expect(sameFaces(data({ type: 'passport', documentId: D1 }))).toBe(false)
    expect(sameFaces(data({ type: 'passport', documentId: D1, backDocumentId: D1 }))).toBe(false)
  })
})
