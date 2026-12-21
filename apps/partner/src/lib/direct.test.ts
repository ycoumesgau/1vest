// A client's own subscriptions shown to the firm (D2 v133): which line is hers alone, which
// position carries the marker, what her line says, and since when she shows them.
import { describe, expect, it } from 'vitest'
import type { HolderLine, Position } from './core'
import { directMeta, fullyDirect, inProgress, isDirect, shownSince } from './direct'
import { eventRows } from './lines'

const position = (unitsScaled: number, direct: Position['direct']) =>
  ({ unitsScaled, direct }) as Pick<Position, 'unitsScaled' | 'direct'>

describe('her own subscriptions (D2 v133)', () => {
  it('reads an order as hers alone by its channel', () => {
    expect(isDirect({ channel: 'direct' })).toBe(true)
    expect(isDirect({ channel: 'advised' })).toBe(false)
  })

  it('marks a position only when every unit came from her direct orders', () => {
    expect(fullyDirect(position(200, { unitsScaled: 200, value: 2_092_800 }))).toBe(true)
    // A class she also bought through the firm stays the firm's line.
    expect(fullyDirect(position(553, { unitsScaled: 200, value: 2_092_800 }))).toBe(false)
    expect(fullyDirect(position(353, null))).toBe(false)
    expect(fullyDirect(position(353, undefined))).toBe(false)
    expect(fullyDirect(position(0, { unitsScaled: 0, value: 0 }))).toBe(false)
  })

  it('says her line as drawn: the units issued, their date and number', () => {
    const positions = [
      {
        shareClass: { id: 'qfc-a', code: 'A', isin: null, unitDecimals: 0 },
        operations: [
          {
            id: 'op',
            type: 'subscription',
            unitsScaled: 200,
            amount: 2_050_000,
            currency: 'EUR',
            valueDate: '2021-07-15',
            subscriptionId: 'own',
          },
        ],
      },
    ]
    const issued = { id: 'own', status: 'units_issued', statusChangedAt: '2021-07-15T10:00:00Z' }
    expect(directMeta(issued, positions, 'fr')).toBe('Parts émises le 15/07/2021 · 200 parts')
    const before = { ...issued, status: 'under_review' }
    expect(directMeta(before, positions, 'fr')).toBe('En contrôle chez 1vest le 15/07/2021')
  })

  it('counts only the firm’s orders in progress', () => {
    expect(
      inProgress([
        { status: 'info_requested', channel: 'advised' },
        { status: 'under_review', channel: 'direct' },
        { status: 'units_issued', channel: 'advised' },
      ]),
    ).toBe(1)
  })

  it('dates her consent today by the hour, another day by the day (PAR-20, state 6)', () => {
    const now = new Date('2026-11-30T10:00:00Z')
    expect(shownSince('2026-11-30T08:30:00Z', 'fr', now)).toBe('aujourd’hui, 09:30')
    expect(shownSince('2026-11-20T16:32:00Z', 'fr', now)).toBe('le 20/11/2026')
  })

  it('records her consent and its withdrawal in « Activité », gendered', () => {
    const line = (action: string): HolderLine =>
      ({
        id: action,
        action,
        actorName: 'Albane Ravier',
        onBehalfOfHolderId: null,
        occurredAt: '2026-11-30T08:30:00Z',
        subject: { type: 'holder', id: 'h' },
      }) as HolderLine
    const lines = [line('holder.direct_orders_shown'), line('holder.direct_orders_hidden')]
    expect(
      eventRows(lines, { id: 'h', name: 'Albane Ravier', female: true }, 'fr').map((r) => r.label),
    ).toEqual([
      'Accord donné : souscriptions faites seule montrées au cabinet',
      'Accord retiré : souscriptions faites seule plus montrées au cabinet',
    ])
    expect(eventRows(lines, { id: 'h', name: 'Thibault Lescure' }, 'fr')[0]?.label).toBe(
      'Accord donné : souscriptions faites seul montrées au cabinet',
    )
  })
})
