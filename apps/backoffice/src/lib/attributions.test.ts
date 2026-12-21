import { describe, expect, it } from 'vitest'
import {
  parseHoldingKey,
  proposedDay,
  quarterStart,
  shareOf,
  type ToAttribute,
  unitsOf,
  withoutFirmFrom,
} from './attributions'

const row = (over: Partial<ToAttribute>): ToAttribute => ({
  kind: 'transfer',
  holderId: 'h',
  holderName: 'Honorine Castel',
  class: {
    shareClassId: 'c',
    fundName: '1vest Capital Europe 3',
    fundShortName: 'VCE 3',
    classCode: 'A',
    unitDecimals: 4,
  },
  unitsScaled: 1_500_000,
  since: '2026-09-22',
  operationId: 'o',
  firm: null,
  from: null,
  ...over,
})

describe('BO-85 « Attributions », what the page says', () => {
  it('writes units without trailing zeros (D3 foundations 6.6)', () => {
    expect([
      unitsOf(825_000, 4, 'fr'),
      unitsOf(2_000_000, 4, 'fr'),
      unitsOf(3_154_120, 4, 'fr'),
      unitsOf(120, 0, 'fr'),
    ]).toEqual(['82,5', '200', '315,412', '120'])
  })

  it('shares a quarter at the effective day, to the day (D3 v145 « 46 jours pour chaque »)', () => {
    expect(shareOf('2026-08-16')).toEqual({ before: 46, after: 46 })
    expect(shareOf('2026-07-01')).toEqual({ before: 0, after: 92 })
    expect(shareOf('2026-09-30')).toEqual({ before: 91, after: 1 })
    expect(shareOf('16/08/2026')).toBe(null)
    expect(quarterStart('2026-11-12')).toBe('2026-10-01')
  })

  it('proposes the line’s own day, or the first open one when its quarter is issued (v172)', () => {
    // Honorine Castel, 22/09/2026, the 3rd quarter issued: « Première date possible : 01/10 ».
    expect(proposedDay(row({}), '2026-10-01')).toEqual({ day: '2026-10-01', moved: true })
    expect(proposedDay(row({ since: '2026-10-05' }), '2026-10-01')).toEqual({
      day: '2026-10-05',
      moved: false,
    })
    expect(proposedDay(row({}), null)).toEqual({ day: '2026-09-22', moved: false })
  })

  it('starts « Sans cabinet » where core closes the holding (v172 `BO-85-sans-cabinet`)', () => {
    const ended = row({
      kind: 'agreement_ended',
      operationId: null,
      since: '2026-07-01',
      firm: { id: 'f', name: 'Cabinet Tessier Conseil', endedOn: '2026-06-30' },
    })
    // Firmin Delcourt: the day after the agreement.
    expect(withoutFirmFrom(ended, '2026-07-01')).toEqual({ day: '2026-07-01', moved: false })
    // A quarter issued since: after its end.
    expect(withoutFirmFrom(ended, '2026-10-01')).toEqual({ day: '2026-10-01', moved: true })
    // A row begun after the agreement ended keeps its first day.
    expect(withoutFirmFrom({ ...ended, since: '2026-07-06' }, '2026-07-01')).toEqual({
      day: '2026-07-07',
      moved: true,
    })
    // A transfer: its own day.
    expect(withoutFirmFrom(row({}), '2026-10-01')).toEqual({ day: '2026-09-22', moved: false })
  })

  it('reads a holding’s address, and nothing else', () => {
    expect(parseHoldingKey('h.c')).toEqual({ holderId: 'h', shareClassId: 'c' })
    expect([parseHoldingKey('h'), parseHoldingKey('h.c.x'), parseHoldingKey(undefined)]).toEqual([
      null,
      null,
      null,
    ])
  })
})
