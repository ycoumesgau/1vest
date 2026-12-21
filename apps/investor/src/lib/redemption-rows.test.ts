import type { RedemptionLine } from '@1vest/portal/redemptions/server'
import { describe, expect, it } from 'vitest'
import { requestRows } from './redemption-rows'
import { texts } from './text'

const x = texts('fr')
const plain = (s: string | undefined) => (s ?? '').replace(/[  ]/g, ' ')

const line = (over: Partial<RedemptionLine>): RedemptionLine => ({
  id: 'r-1',
  reference: 'RACH-2026-00007',
  status: 'executed',
  kind: 'units',
  unitsScaled: 50,
  amount: null,
  currency: 'EUR',
  requestedAt: '2026-11-26T10:02:00.000Z',
  confirmedAt: '2026-11-27T17:42:00.000Z',
  cutOffDate: null,
  cancelledAt: null,
  shareClass: { id: 'c-1', code: 'A', unitDecimals: 0 },
  fund: { id: 'f-1', name: 'Fonds Exemple', shortName: 'FE' },
  preparedBy: null,
  estimatedScaled: null,
  operationId: 'op-1',
  executedAt: '2026-12-31T17:00:00.000Z',
  servedScaled: 50,
  paidAmount: 800_600,
  paymentBy: '2027-01-31',
  paidAt: null,
  ...over,
})

describe('a redemption request as a row of INV-21 (D1 v272)', () => {
  it('« Paiement en retard » from the day after its deadline, in Paris, not on the day', () => {
    // 23:30 in Paris on 31 January: still the day it is due.
    const [due] = requestRows([line({})], new Date('2027-01-31T22:30:00Z'), x)
    expect(due?.state.label).toBe('Exécutée')
    expect(plain(due?.amountNote)).toBe('à verser au plus tard le 31/01/2027')
    // 00:30 in Paris on 1 February: late.
    const [late] = requestRows([line({})], new Date('2027-01-31T23:30:00Z'), x)
    expect(late?.state.label).toBe('Paiement en retard')
  })

  it('dated by its Paris day, as INV-23 and INV-26 date it', () => {
    // 00:30 in Paris on 28 November.
    const [row] = requestRows(
      [line({ status: 'requested', confirmedAt: '2026-11-27T23:30:00.000Z' })],
      new Date('2026-12-01T10:00:00Z'),
      x,
    )
    expect([row?.at, row?.date]).toEqual(['2026-11-28', '28/11/2026'])
  })
})
