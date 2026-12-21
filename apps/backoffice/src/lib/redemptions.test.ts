// BO-83 (#439, step 2): the words and the arithmetic of « Rachats », against `core`'s.

import type { FundRequest, RunLine, RunPreview } from '@1vest/portal/redemptions/server'
import { describe, expect, it } from 'vitest'
import type { Fund, Holder } from './core'
import { formatsOf, type Words } from './formats'
import {
  amountCell,
  amountOf,
  appliedRatio,
  bpText,
  daysSince,
  evergreen,
  exampleNavs,
  holderGender,
  lockedUntil,
  roundedText,
  runHref,
  servedLine,
  unitsAskedText,
  unitsFor,
  unitsText,
} from './redemptions'

const fund = (id: string, liquidity: Fund['liquidity']) => ({ id, liquidity }) as Fund

describe('evergreen', () => {
  it('keeps the funds whose redemptions have opened', () => {
    const funds = [
      fund('vce', { redemption: 'monthly', capBp: 500, from: null }),
      fund('vyc', { redemption: 'quarterly', capBp: 500, from: '2027-06-30' }),
      fund('open', { redemption: 'monthly', capBp: 500, from: '2026-12-02' }),
      fund('closed', null),
      fund('none', undefined),
    ]
    expect(evergreen(funds, '2026-12-02').map((f) => f.id)).toEqual(['vce', 'open'])
    expect(evergreen(funds, '2027-06-30').map((f) => f.id)).toEqual(['vce', 'vyc', 'open'])
  })
})

describe('unitsText and bpText', () => {
  it('writes the class fraction without a trailing zero', () => {
    expect(unitsText(435_412, 3, { locale: 'fr' })).toBe('435,412')
    expect(unitsText(50_470, 3, { locale: 'fr' })).toBe('50,47')
    expect(unitsText(120_000, 3, { locale: 'en' })).toBe('120')
  })
  it('writes a share with decimals only when it has some', () => {
    expect(bpText(7415, { locale: 'fr' })).toBe('74,15 %')
    expect(bpText(500, { locale: 'fr' })).toBe('5 %')
  })
})

describe('amountOf and unitsFor', () => {
  it('computes as core does, to the cent, half up', () => {
    // 38,680 units at 160 € (redemptions.db.test.ts's preview line).
    expect(amountOf(38_680, 3, '160.000000')).toBe(618_880)
    expect(amountOf(1, 3, '158.515000')).toBe(16)
    expect(amountOf(1, 3, '158.494999')).toBe(16)
    expect(amountOf(1, 3, '4.999999')).toBe(0)
    expect(amountOf(1, 3, '5.000000')).toBe(1)
  })
  it('buys back units down to the fraction', () => {
    expect(unitsFor(500_000, 3, '158.510000')).toBe(31_543)
    expect(unitsFor(500_000, 3, '0')).toBe(0)
    expect(unitsFor(0, 3, '158.510000')).toBe(0)
  })
})

describe('holderGender', () => {
  it('reads the civility, and a firm', () => {
    expect(holderGender({ person: { civility: 'Mme' } } as Holder)).toBe('f')
    expect(holderGender({ person: { civility: 'M.' } } as Holder)).toBe('m')
    expect(holderGender({ person: null, organisation: { name: 'X' } } as unknown as Holder)).toBe(
      'org',
    )
    expect(holderGender(null)).toBe('m')
  })
})

describe('daysSince and runHref', () => {
  it('counts whole days in Paris', () => {
    const now = new Date('2026-12-02T10:00:00Z')
    expect(daysSince('2026-12-01T23:30:00Z', now)).toBe(0)
    expect(daysSince('2026-11-30T12:00:00Z', now)).toBe(2)
    expect(daysSince('2026-12-03T12:00:00Z', now)).toBe(0)
  })
  it('names the run of a day', () => {
    expect(runHref('a b', '2026-12-31')).toBe(
      '/operations/rachats/centraliser?fonds=a%20b&date=2026-12-31',
    )
  })
})

describe('servedLine', () => {
  const line = (kind: 'units' | 'amount', estimated: number, asked: number, served: number) =>
    ({
      request: { kind, unitsScaled: kind === 'units' ? asked : null, amount: 500_000 },
      estimated,
      servedScaled: served,
      unitDecimals: 3,
    }) as unknown as RunLine
  it('estimates the units served at their own class, as core estimated the line', () => {
    // 100 parts of a class at 163,31 €: 16 331,00 €, whatever the NAV of the run's first class.
    expect(servedLine(line('units', 1_633_100, 100_000, 100_000), null)).toEqual({
      units: 100_000,
      unserved: 0,
      amount: 1_633_100,
    })
    // Capped at 74,15 %: 74,150 of 100 parts served, 12 109,44 € (half up).
    expect(servedLine(line('units', 1_633_100, 100_000, 74_150), 7415)).toEqual({
      units: 74_150,
      unserved: 25_850,
      amount: 1_210_944,
    })
  })
  it('serves an amount in the cap’s share, its units known at the execution', () => {
    expect(servedLine(line('amount', 500_000, 0, 0), 7415)).toEqual({
      units: null,
      unserved: null,
      amount: 370_750,
    })
  })
})

describe('appliedRatio', () => {
  const at = (status: 'preparing' | 'centralised' | 'executed', capRatioBp: number | null) => ({
    run: { status, capRatioBp } as RunPreview['run'],
    ratioBp: 10_000,
  })
  it('serves a prepared run at the share core computes now, a centralised one at the stored', () => {
    // Set at 50 %, then a request withdrawn before 5 pm: core would now serve everything.
    expect(appliedRatio(at('preparing', 5_000))).toBe(10_000)
    expect(appliedRatio(at('centralised', 5_000))).toBe(5_000)
    expect(appliedRatio(at('executed', 5_000))).toBe(5_000)
  })
  it('gives no share with no cap set, or no run yet', () => {
    expect(appliedRatio(at('preparing', null))).toBe(null)
    expect(appliedRatio({ run: null, ratioBp: 7_415 })).toBe(null)
  })
})

const fr = { ...formatsOf('fr'), me: null } as Words
const plain = (text: string | null | undefined) => text?.replace(/\s/g, ' ') ?? null

describe('lockedUntil (D3 v161 10)', () => {
  it('says today at 5 pm on the day, in Paris, and the date the days before', () => {
    // 30/11/2026 at 00:30 in Paris is still 29/11 in UTC.
    expect(lockedUntil('2026-11-30', fr, new Date('2026-11-29T23:30:00Z'))).toBe(
      fr.say('bo.rach.go.today'),
    )
    expect(plain(lockedUntil('2026-11-30', fr, new Date('2026-11-29T22:30:00Z')))).toContain(
      'le 30/11/2026',
    )
  })
})

describe('amountCell (D3 v161 16)', () => {
  const line = (over: Partial<FundRequest>) =>
    ({
      status: 'requested',
      kind: 'units',
      unitsScaled: 120_000,
      amount: null,
      unitDecimals: 3,
      estimated: 1_902_120,
      paidAmount: null,
      executedAt: null,
      paymentBy: null,
      paidAt: null,
      ...over,
    }) as FundRequest
  it('estimates until the execution: the units at the last NAV, the amount asked', () => {
    expect(plain(amountCell(line({}), '158.51', fr)?.value)).toBe('19 021,20 €')
    expect(amountCell(line({}), '158.51', fr)?.sub).toBe('Estimation')
    const byAmount = amountCell(
      line({ kind: 'amount', unitsScaled: null, amount: 500_000, estimated: 500_000 }),
      null,
      fr,
    )
    expect([plain(byAmount?.value), byAmount?.sub]).toEqual(['5 000,00 €', 'Estimation'])
    // Not estimated by `core`, but a NAV at hand: the units at that NAV.
    expect(plain(amountCell(line({ estimated: null }), '158.51', fr)?.value)).toBe('19 021,20 €')
    // No NAV, nothing estimated: none.
    expect(amountCell(line({ estimated: null }), null, fr)).toBe(null)
  })
  it('gives the amount to pay once executed, by the day it is due', () => {
    const paid = amountCell(
      line({
        status: 'executed',
        paidAmount: 4_999_596,
        executedAt: '2026-12-07T10:00:00Z',
        paymentBy: '2027-01-04',
      }),
      '158.51',
      fr,
    )
    expect([plain(paid?.value), plain(paid?.sub)]).toEqual([
      '49 995,96 €',
      'À payer au plus tard le 04/01/2027',
    ])
    // Its payment sent from BO-80: « Payé le 08/12/2026 ».
    const sent = amountCell(
      line({
        status: 'executed',
        paidAmount: 1_902_120,
        executedAt: '2026-12-07T10:00:00Z',
        paymentBy: '2027-01-04',
        paidAt: '2026-12-08T09:00:00Z',
      }),
      '158.51',
      fr,
    )
    expect(plain(sent?.sub)).toBe('Payé le 08/12/2026')
    // Not executed: nothing served, nothing to pay.
    const none = amountCell(
      line({ status: 'not_executed', executedAt: '2026-12-07T10:00:00Z', paymentBy: '2027-01-04' }),
      '158.51',
      fr,
    )
    expect([plain(none?.value), none?.sub]).toEqual(['0,00 €', null])
    expect(amountCell(line({ status: 'cancelled' }), '158.51', fr)).toBe(null)
  })
})

describe('unitsAskedText (D3 v161 15)', () => {
  const ask = (kind: 'units' | 'amount', unitsScaled: number) =>
    ({ request: { kind, unitsScaled } }) as RunLine
  it('counts the requests in units only, and names those by amount', () => {
    // A request by amount stores its estimated units: they stay out of the total.
    expect(plain(unitsAskedText([ask('units', 435_412), ask('amount', 50_470)], 3, fr))).toBe(
      '435,412, plus 1 demande en montant',
    )
    expect(plain(unitsAskedText([ask('amount', 50_470), ask('amount', 1_000)], 3, fr))).toBe(
      'plus 2 demandes en montant',
    )
    expect(plain(unitsAskedText([ask('units', 120_000)], 3, fr, true))).toBe('120 parts')
  })
})

describe('roundedText (D3 v161 15)', () => {
  const fr = { ...formatsOf('fr'), me: null } as Words
  it('says the class’s fraction and its way, down when it has none', () => {
    expect(roundedText('down', 3, fr)).toBe('au millième inférieur')
    expect(roundedText(null, 3, fr)).toBe('au millième inférieur')
    expect(roundedText('up', 0, fr)).toBe('à la part supérieure')
    expect(roundedText('nearest', 2, fr)).toBe('au centième le plus proche')
  })
})

describe('exampleNavs', () => {
  it('names the NAVs entered for the demonstration, once each, oldest first', () => {
    expect(
      exampleNavs([
        { navDate: '2026-12-04', navExample: true },
        { navDate: '2026-11-06', navExample: true },
        { navDate: '2026-12-04', navExample: true },
        { navDate: '2026-10-02', navExample: false },
        { navDate: null, navExample: false },
      ]),
    ).toEqual(['2026-11-06', '2026-12-04'])
  })
})
