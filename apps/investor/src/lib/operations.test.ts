import { describe, expect, it, vi } from 'vitest'

vi.mock('@1vest/portal/server', () => ({ locale: async () => 'fr' }))
const { byYear, choicesOf, operationRow, paramsOf, queryOf } = await import('./operations')
const { texts } = await import('./text')

import type { OperationLine } from './core'

const x = texts('fr')
const NB = ' '
const NNB = ' '
const line = (over: Partial<OperationLine> = {}): OperationLine => ({
  id: 'op-1',
  date: '2025-11-14',
  type: 'subscription',
  fund: { id: 'f-vce', name: '1vest Capital Europe 3' },
  positionId: 'pos-1',
  entity: null,
  subscriptionId: 'sub-1',
  requestId: null,
  status: null,
  unitsScaled: 331_000,
  heldScaled: null,
  unitDecimals: 3,
  navValue: '151.12',
  amount: 5_152_134,
  currency: 'EUR',
  cumulative: null,
  example: true,
  navKind: 'nav',
  ...over,
})
const flat = (text: string | undefined) => text?.replaceAll(NB, ' ').replaceAll(NNB, ' ')

describe('the filters of « Opérations »', () => {
  it('sends core only the filters that are well formed, from the French address', () => {
    expect(queryOf({ fonds: 'f-vce', type: 'distribution', annee: '2025', entite: 'e_1' })).toEqual(
      { fund: 'f-vce', type: 'distribution', year: '2025' },
    )
    expect(queryOf({ fonds: 'f vce', type: 'drop', annee: '25', other: 'x' })).toEqual({})
    expect(queryOf({ fonds: '', type: '', annee: '' })).toEqual({})
  })

  it('writes them back in the address, an export keeping them', () => {
    expect(paramsOf({ fund: 'f-vce', type: 'redemption', year: '2026' })).toBe(
      'fonds=f-vce&type=redemption&annee=2026',
    )
    expect(paramsOf({})).toBe('')
  })
})

describe('a line of « Opérations »', () => {
  it('a subscription done: its units at its unit value, the amount fees included', () => {
    const row = operationRow(line(), x)
    expect([row.label, row.badge, row.href, row.fundHref]).toEqual([
      'Souscription',
      { label: 'Parts émises', tone: 'success' },
      undefined,
      '/portefeuille/pos-1',
    ])
    expect([row.date, row.units, flat(row.nav), flat(row.amount)]).toEqual([
      '14/11/2025',
      '331',
      '151,12 €',
      '51 521,34 €',
    ])
    expect(flat(row.amountSub)).toBe('331 parts à 151,12 €')
    expect([row.positive, row.amountLater]).toEqual([false, false])
  })

  it('an order to sign: « À signer », its tracking, no units nor unit value yet', () => {
    const row = operationRow(
      line({ status: 'awaiting_signature', unitsScaled: null, navValue: null, navKind: null }),
      x,
    )
    expect([row.badge, row.href, row.units, row.nav, row.amountSub]).toEqual([
      { label: 'À signer', tone: 'warning' },
      '/souscriptions/sub-1',
      '—',
      '—',
      undefined,
    ])
  })

  it('a redemption on its way opens INV-26; once ended, its ledger line opens nothing', () => {
    const asked = { type: 'redemption', subscriptionId: null, requestId: 'req-1' } as const
    expect(operationRow(line({ ...asked, status: 'requested' }), x).href).toBe(
      '/portefeuille/rachats/req-1',
    )
    expect(operationRow(line({ ...asked, status: null }), x).href).toBe(undefined)
  })

  it('a distribution: the units held on its date, the amount received with its sign', () => {
    const row = operationRow(
      line({
        type: 'distribution',
        unitsScaled: null,
        heldScaled: 37_000,
        navValue: null,
        navKind: null,
        amount: 555_000,
        subscriptionId: null,
      }),
      x,
    )
    expect([row.label, row.badge.label, row.units, flat(row.amount), row.positive]).toEqual([
      'Distribution',
      'Reçue',
      '37',
      '+5 550,00 €',
      true,
    ])
    expect(row.amountSub).toBe('37 parts')
  })

  it('distributions the reports give as a cumul: one line, its amount per unit', () => {
    const row = operationRow(
      line({
        type: 'distribution',
        unitsScaled: null,
        heldScaled: 1_000,
        navValue: null,
        amount: 15_000,
        // As `core` gives it: euros per unit, a decimal string (#466).
        cumulative: { asOf: '2026-06-30', perUnit: '150.000000' },
      }),
      x,
    )
    expect([row.label, row.badge.label, flat(row.sub), row.amountSub]).toEqual([
      'Distributions reçues',
      'Reçues',
      'cumul au rapport, 150 € par part',
      '1 part',
    ])
    // A cumul with cents, which `Math.floor` would lose (1.15 × 100 is 114.999…).
    const cents = operationRow(
      line({
        type: 'distribution',
        unitsScaled: null,
        heldScaled: 1_000,
        navValue: null,
        amount: 115,
        cumulative: { asOf: '2026-06-30', perUnit: '1.150000' },
      }),
      x,
    )
    expect(flat(cents.sub)).toBe('cumul au rapport, 1,15 € par part')
  })

  it('a distribution a fund event paid: of its own day, « Reçue », its amount per unit', () => {
    const row = operationRow(
      line({
        type: 'distribution',
        unitsScaled: null,
        heldScaled: 279_000,
        navValue: null,
        amount: 279_000,
        cumulative: { asOf: '2026-12-13', perUnit: '10.000000' },
        dated: true,
      }),
      x,
    )
    expect([row.label, row.badge.label, flat(row.sub)]).toEqual([
      'Distribution',
      'Reçue',
      '10 € par part',
    ])
  })

  it('no amount yet: said, muted', () => {
    const row = operationRow(line({ amount: null }), x)
    expect([row.amount, row.amountLater, row.positive]).toEqual([
      'Montant à confirmer',
      true,
      false,
    ])
  })
})

describe('the phone’s list by year', () => {
  it('keeps the order and opens a group at each new year', () => {
    const rows = ['2026-11-27', '2026-06-30', '2025-11-14', '2022-07-15'].map((date, i) =>
      operationRow(line({ id: `op-${i}`, date }), x),
    )
    expect(byYear(rows).map((g) => [g.year, g.rows.map((r) => r.id)])).toEqual([
      ['2026', ['op-0', 'op-1']],
      ['2025', ['op-2']],
      ['2022', ['op-3']],
    ])
  })
})

describe('the menus of « Opérations » (D1 v221 `OperationsAucune`)', () => {
  it('keep a chosen type or year that none of her operations has, and nothing else', () => {
    const filters = { types: ['subscription' as const], years: [2026, 2025] }
    expect(choicesOf(filters, { type: 'redemption', year: '2023' })).toEqual({
      types: ['subscription', 'redemption'],
      years: [2026, 2025, 2023],
    })
    expect(choicesOf(filters, { type: 'subscription', year: '2025' })).toEqual(filters)
    // A value that is not one is not offered.
    expect(choicesOf(filters, { type: 'gift', year: '20x5' })).toEqual(filters)
  })
})
