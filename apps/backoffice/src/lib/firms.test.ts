import { describe, expect, it } from 'vitest'
import {
  agreementSub,
  assetsText,
  type FirmRate,
  type FirmVersion,
  heldText,
  matches,
  openClasses,
  pct,
  shareOfFee,
  versionPeriod,
} from './firms'
import { formatsOf } from './formats'

const fr = { ...formatsOf('fr'), me: null }
const en = { ...formatsOf('en'), me: null }
const nb = (s: string) => s.replace(/[  ]/g, ' ')

const rate = (over: Partial<FirmRate>): FirmRate => ({
  shareClassId: 'c',
  fund: { id: 'f', name: '1vest Capital Europe 3', shortName: 'VCE 3' },
  classCode: 'A',
  open: true,
  entryFeeBp: 400,
  entryFeeMaxBp: 400,
  retrocessionBp: null,
  rule: null,
  check: 'at',
  ...over,
})

describe('BO-50 and BO-51 words', () => {
  it('writes the rates as D3 v145 does: « 4,00 % » fixed, « 45 % », « 1,80 % »', () => {
    expect(nb(pct(400, fr, true))).toBe('4,00 %')
    expect(nb(pct(400, fr))).toBe('4 %')
    expect(nb(pct(5000, fr))).toBe('50 %')
    expect(nb(pct(180, fr, true))).toBe('1,80 %')
    expect(nb(shareOfFee(81, 180, fr))).toBe('45 %')
    expect(nb(shareOfFee(80, 250, fr))).toBe('32 %')
    expect(nb(shareOfFee(90, 250, en))).toBe('36%')
    // 86 bp of 1,80 % is 47,78 % of the fee: its explanation reads the whole percent.
    expect(nb(shareOfFee(86, 180, fr))).toBe('48 %')
  })

  it('finds a firm by its name or its ORIAS number, without case, accents or spaces', () => {
    const line = { name: 'Hélianthe Patrimoine', regulatoryNumber: '00 000 042' }
    expect([
      matches(line, ''),
      matches(line, 'helianthe'),
      matches(line, 'PATRI'),
      matches(line, '00000042'),
      matches(line, '042'),
      matches(line, 'Lormel'),
      matches({ name: 'X', regulatoryNumber: null }, '042'),
    ]).toEqual([true, true, true, true, true, false, false])
  })

  it('says since when an agreement runs, the day it ended, or nothing', () => {
    const base = { since: '2026-01-15', endsOn: null, version: 1 }
    expect(agreementSub({ status: 'in_force', ...base }, fr)).toBe('Depuis le 15/01/2026')
    expect(
      agreementSub({ status: 'ended', since: '2023-07-01', endsOn: '2026-06-30', version: 1 }, fr),
    ).toBe('Le 30/06/2026')
    expect(agreementSub({ status: 'upcoming', ...base }, fr)).toBe('À partir du 15/01/2026')
    expect(agreementSub({ status: 'suspended', ...base }, fr)).toBe('')
    expect(agreementSub({ status: 'none' }, fr)).toBe('')
  })

  it('counts the statements on hold', () => {
    expect([heldText(0, fr), heldText(1, fr), heldText(2, fr)]).toEqual([
      'Aucun relevé en attente',
      '1 relevé en attente',
      '2 relevés en attente',
    ])
    expect(heldText(1, en)).toBe('1 statement on hold')
  })

  it('gives a version its period, by its state', () => {
    const v = (over: Partial<FirmVersion>): FirmVersion => ({
      id: 'v',
      version: 1,
      signedOn: '2024-03-04',
      startsOn: '2024-03-04',
      endsOn: '2026-01-14',
      state: 'replaced',
      ...over,
    })
    expect(versionPeriod(v({}), fr)).toBe('Du 04/03/2024 au 14/01/2026')
    expect(versionPeriod(v({ state: 'in_force' }), fr)).toBe('Depuis le 04/03/2024')
    expect(versionPeriod(v({ state: 'upcoming', startsOn: '2027-01-01' }), fr)).toBe(
      'À partir du 01/01/2027',
    )
    expect(versionPeriod(v({ state: 'ended', endsOn: null }), fr)).toBe('Depuis le 04/03/2024')
    // Followed by a saved version, the version in force says its last day (D3 v176).
    expect(versionPeriod(v({ state: 'in_force' }), fr, true)).toBe('Du 04/03/2024 au 14/01/2026')
  })

  it('lists the open classes, then names the closed funds once each', () => {
    const rates = [
      rate({}),
      rate({
        fund: { id: 'g', name: '1vest Yield Credit', shortName: 'VYC' },
        classCode: 'A1',
      }),
      rate({
        open: false,
        fund: { id: 'h', name: 'Qorval Founders Club', shortName: 'QFC' },
      }),
      rate({
        open: false,
        fund: { id: 'i', name: '1vest Flexible Opportunities 3', shortName: 'VFO 3' },
      }),
      rate({
        open: false,
        classCode: 'C',
        fund: { id: 'i', name: '1vest Flexible Opportunities 3', shortName: 'VFO 3' },
      }),
    ]
    const out = openClasses(rates, fr)
    expect(out.open).toBe('VCE 3 part A, VYC part A1')
    expect(out.closed).toBe(
      'QFC et VFO 3 sont fermés à la souscription : la convention ne les garde que pour la rétrocession sur les parts déjà détenues.',
    )
    expect(openClasses([rates[2] as FirmRate], fr).closed?.startsWith('QFC est fermé')).toBe(true)
    expect(openClasses([], fr)).toEqual({ open: 'Aucune', closed: null })
  })
})

describe('assetsText', () => {
  it('never shows 0 € for clients whose classes have no published NAV', () => {
    const assets = { amount: 168401527, currency: 'EUR' as const, navTo: '2026-11-13' }
    expect(nb(assetsText({ clients: 16, assets }, fr))).toBe('1 684 015 €')
    expect(nb(assetsText({ clients: 0, assets: null }, fr))).toBe('0 €')
    expect(assetsText({ clients: 3, assets: null }, fr)).toBe('Aucune valeur publiée')
    expect(assetsText({ clients: 3, assets: null }, en)).toBe('No published value')
  })
})
