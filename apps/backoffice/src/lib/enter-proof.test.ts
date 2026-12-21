import { t } from '@1vest/i18n'
import { describe, expect, it } from 'vitest'
import {
  proofAddress,
  proofAge,
  proofAtAddress,
  proofData,
  proofMonthsOf,
  proofNotes,
  proofNoun,
  proofSentence,
} from './enter-proof'
import { contentsShown } from './enter-reading'

const piece = { documentId: 'd1', source: 'post', receivedOn: '2026-11-12', today: '2026-11-30' }
const typed = { proofType: 'energy_bill', proofDate: '05/11/2026' }
const M3 = { bills: 3, homeInsurance: 12 }

describe('« Justificatif de domicile » saved with the address (D3 v137 `-justificatif`)', () => {
  it('sends the proof in block `contact`, named with the piece and its origin', () => {
    expect(proofData(typed, piece, M3)).toEqual({
      proof: {
        type: 'energy_bill',
        date: '2026-11-05',
        documentId: 'd1',
        source: 'post',
        receivedOn: '2026-11-12',
      },
    })
  })

  it('names the first field it misses, and asks a piece received', () => {
    expect([
      proofData({ ...typed, proofType: 'payslip' }, piece, M3),
      proofData({ ...typed, proofDate: ' ' }, piece, M3),
      proofData({ ...typed, proofDate: '31/02/2026' }, piece, M3),
      proofData({ ...typed, proofDate: '01/12/2026' }, piece, M3),
      proofData(typed, { ...piece, source: 'phone' }, M3),
      proofData(typed, { ...piece, documentId: '' }, M3),
    ]).toEqual([
      { error: 'invalid.proof.type.required' },
      { error: 'invalid.proof.date.required' },
      { error: 'invalid.proof.date.invalid' },
      { error: 'invalid.proof.date.future' },
      { error: 'invalid.document.required' },
      { error: 'invalid.document.required' },
    ])
  })

  it('saves one older than BO-94’s months as without a proof; a tax notice at any age (v138)', () => {
    expect(proofData({ ...typed, proofDate: '02/07/2026' }, piece, M3)).toEqual({ proof: null })
    expect(
      proofData({ proofType: 'tax_notice', proofDate: '28/08/2025' }, piece, M3),
    ).toMatchObject({
      proof: { type: 'tax_notice', date: '2025-08-28' },
    })
    // BO-94's months, not three: six keep the July bill.
    expect(
      proofData({ ...typed, proofDate: '02/07/2026' }, piece, { ...M3, bills: 6 }),
    ).toMatchObject({
      proof: { date: '2026-07-02' },
    })
  })

  it('counts its age to the day it was received, not to today, and refuses one issued after', () => {
    // Received on 12/11, saved on 30/11: the bill of 20/08 was less than 3 months old when it came.
    expect(proofData({ ...typed, proofDate: '20/08/2026' }, piece, M3)).toMatchObject({
      proof: { date: '2026-08-20', receivedOn: '2026-11-12' },
    })
    expect(proofData({ ...typed, proofDate: '20/11/2026' }, piece, M3)).toEqual({
      error: 'invalid.proof.date.received',
    })
    expect(proofData({ ...typed, proofDate: '12/11/2026' }, piece, M3)).toMatchObject({
      proof: { date: '2026-11-12' },
    })
  })

  it('counts the months to the day it was received, the last of a shorter month', () => {
    expect([
      proofAge('energy_bill', '12/08/2026', M3, '2026-11-12'),
      proofAge('energy_bill', '11/08/2026', M3, '2026-11-12'),
      proofAge('water_bill', '31/08/2026', M3, '2026-11-30'),
      proofAge('water_bill', '31/08/2026', M3, '2026-12-01'),
      proofAge('tax_notice', '28/08/2024', M3, '2026-11-12'),
      proofAge('energy_bill', '13/11/2026', M3, '2026-11-12'),
      proofAge('energy_bill', '2026-11-05', M3, '2026-11-12'),
      proofAge('', '05/11/2026', M3, '2026-11-12'),
    ]).toEqual(['fresh', 'old', 'fresh', 'old', 'any', null, null, null])
  })

  it('holds home insurance to its own months, every other proof to the bills’ (BO-94)', () => {
    // Seven months old when received: past the bills' three, within insurance's twelve.
    expect([
      proofAge('home_insurance', '12/04/2026', M3, '2026-11-12'),
      proofAge('energy_bill', '12/04/2026', M3, '2026-11-12'),
      proofAge('home_insurance', '12/04/2026', { ...M3, homeInsurance: 6 }, '2026-11-12'),
      proofAge('home_insurance', '11/11/2025', M3, '2026-11-12'),
    ]).toEqual(['fresh', 'old', 'old', 'old'])
    expect(proofMonthsOf({ proofMaxMonths: 2, homeInsuranceMonths: 12 })).toEqual({
      bills: 2,
      homeInsurance: 12,
    })
    expect(proofMonthsOf(null)).toEqual({ bills: 3, homeInsurance: 3 })
  })
})

describe('the proof read, as « Lu dans le courrier » says it (D3 v137, v138 `-etats` 9)', () => {
  const w = {
    sentence: t('bo.enter.read.proof', 'fr'),
    types: Object.fromEntries(
      (['energy_bill', 'tax_notice'] as const).map((k) => [k, t(`bo.enter.read.proof.${k}`, 'fr')]),
    ),
    on: t('bo.enter.read.proof.on', 'fr'),
    name: t('bo.enter.read.proof.name', 'fr').replace('{{name}}', 'Mathilde Aubrac'),
    nameRead: t('bo.enter.read.proof.name', 'fr'),
    nameOther: t('bo.enter.read.proof.name.other', 'fr'),
    here: t('bo.enter.read.proof.here', 'fr'),
    hereRead: t('bo.enter.read.proof.here.read', 'fr'),
    hereOther: t('bo.enter.read.proof.here.other', 'fr'),
  }
  const day = (iso: string) => iso.split('-').reverse().join('/')
  const read = {
    type: 'energy_bill',
    date: '2026-11-05',
    nameMatches: true,
    addressMatches: true,
  }

  it('says its kind, its day, her name and this address', () => {
    expect(proofSentence(read, w, day)).toBe(
      'Justificatif de domicile\u00a0: facture d’électricité ou de gaz du 05/11/2026, au nom de Mathilde Aubrac, à cette adresse.',
    )
  })

  it('quotes the name and the address read when they differ, else says another', () => {
    const other = { ...read, nameMatches: false, addressMatches: false }
    expect(proofSentence(other, w, day)).toBe(
      'Justificatif de domicile\u00a0: facture d’électricité ou de gaz du 05/11/2026, à un autre nom, à une autre adresse.',
    )
    const quoted = {
      ...other,
      name: 'Paul Aubrac',
      line1: '6 rue des Tanneurs',
      postalCode: '69005',
      city: 'Lyon',
    }
    expect(proofSentence(quoted, w, day)).toBe(
      'Justificatif de domicile\u00a0: facture d’électricité ou de gaz du 05/11/2026, au nom de Paul Aubrac, au 6 rue des Tanneurs, 69005 Lyon.',
    )
    expect(proofAddress(quoted)).toBe('6 rue des Tanneurs, 69005 Lyon')
  })

  it('says nothing of a check not made, and nothing at all with no kind nor day', () => {
    const unknown = { ...read, type: 'tax_notice', date: null, nameMatches: null }
    expect(proofSentence(unknown, w, day, null)).toBe(
      'Justificatif de domicile\u00a0: avis d’imposition.',
    )
    expect(proofSentence({ ...read, type: null, date: null }, w, day)).toBe('')
  })
})

describe('the notes of the reading’s checks (D3 v138 `-justificatif-etats`, 3 to 6)', () => {
  it('ticks both, warns of each that differs, and says what it could not compare', () => {
    expect(
      (
        [
          [true, true],
          [false, true],
          [true, false],
          [false, false],
          [null, null],
          [true, null],
          [null, true],
          [false, null],
          [null, false],
        ] as const
      ).map(([n, a]) => proofNotes(n, a).map((x) => `${x.tone}:${x.key}`)),
    ).toEqual([
      ['ok:matches'],
      ['warning:name.false'],
      ['warning:address.false'],
      ['warning:name.false', 'warning:address.false'],
      ['info:none'],
      ['info:name.only'],
      ['info:address.only'],
      ['warning:name.false', 'info:address.unknown'],
      ['warning:address.false', 'info:name.unknown'],
    ])
  })

  it('calls a bill, a notice and a certificate by their own nouns', () => {
    expect(
      ['energy_bill', 'water_bill', 'tax_notice', 'home_insurance', ''].map(proofNoun),
    ).toEqual(['bill', 'bill', 'notice', 'certificate', 'bill'])
  })
})

describe('the proof at the address the window holds (INV-42, rule 3)', () => {
  const read = { type: 'energy_bill', date: null, nameMatches: true, addressMatches: true }
  const typedAt = { line1: '8 rue des Tanneurs', postalCode: '69005' }
  const asRead = { line1: '8 rue des Tanneurs', postalCode: '69005' }

  it('compares the address the proof bears with the one typed, as core writes them', () => {
    const bears = { ...read, line1: '8, Rue des Tanneurs', postalCode: ' 69005', city: 'Lyon' }
    expect([
      proofAtAddress(bears, typedAt, null),
      proofAtAddress(bears, { ...typedAt, line1: '6 rue des Tanneurs' }, null),
      proofAtAddress(bears, { ...typedAt, postalCode: '' }, null),
      proofAtAddress({ ...bears, line1: null }, typedAt, null),
    ]).toEqual([true, false, null, null])
  })

  it('keeps core’s own check only while the fields keep the address it read', () => {
    expect([
      proofAtAddress(read, typedAt, asRead),
      proofAtAddress({ ...read, addressMatches: false }, typedAt, asRead),
      proofAtAddress(read, { ...typedAt, line1: '6 rue des Tanneurs' }, asRead),
      proofAtAddress(read, typedAt, null),
    ]).toEqual([true, false, null, null])
  })
})

describe('what the piece holds, before what was read (D3 v138 `-etats` 9)', () => {
  it('only with several parts, or another than the entry’s', () => {
    const letter = { pageCount: 1, parts: ['letter'] }
    expect([
      contentsShown('residence', { pageCount: 2, parts: ['letter', 'invoice'] }),
      contentsShown('residence', letter),
      contentsShown('tax', letter),
      contentsShown('tax', { pageCount: 2, parts: ['tax_notice'] }),
      contentsShown('bank', { pageCount: null, parts: ['rib', 'letter'] }),
      contentsShown('identity', { pageCount: 1, parts: [] }),
      contentsShown('residence', null),
    ]).toEqual([
      { pages: 2, parts: ['letter', 'invoice'] },
      null,
      { pages: 1, parts: ['letter'] },
      null,
      { pages: null, parts: ['rib', 'letter'] },
      null,
      null,
    ])
  })
})
