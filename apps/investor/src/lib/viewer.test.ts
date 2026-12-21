import { describe, expect, it } from 'vitest'
import { confirmsOrReads, takesRequests, viewerLine } from './viewer'

describe('INV-21 for who reads without signing (#897, D1 suite v10 `PositionLecteur`)', () => {
  const camille = {
    type: 'person' as const,
    person: { civility: 'Mme', firstNames: 'Camille', lastName: 'Vasseur' },
  }
  const montclar = {
    type: 'legal_entity' as const,
    person: null,
    organisation: { legalName: 'SC Montclar Patrimoine' },
  }

  it('names who holds the units, and says nothing to a signatory', () => {
    expect(viewerLine(camille, 'viewer')).toEqual({
      key: 'inv.pos.viewer.person',
      name: 'Camille Vasseur',
    })
    expect(viewerLine(montclar, 'viewer')).toEqual({
      key: 'inv.pos.viewer.entity',
      name: 'SC Montclar Patrimoine',
    })
    expect(viewerLine(camille, 'signatory')).toBe(null)
  })

  it('gives no line without a name to give', () => {
    expect(viewerLine({ type: 'person', person: null }, 'viewer')).toBe(null)
  })

  it('reads whether a class takes a request as core opens it, from the fund’s liquidity', () => {
    const units = { unitsScaled: 100, nav: { date: '2026-11-13', value: '105.00' } }
    const fund = (over: object) => ({
      fundType: 'evergreen',
      liquidity: { redemption: 'monthly', from: null as string | null },
      ...over,
    })
    expect(takesRequests(fund({}), units, '2026-12-07')).toBe(true)
    expect(takesRequests(fund({ fundType: 'closed_end' }), units, '2026-12-07')).toBe(false)
    expect(takesRequests(fund({ liquidity: { redemption: null } }), units, '2026-12-07')).toBe(
      false,
    )
    const later = fund({ liquidity: { redemption: 'monthly', from: '2027-01-01' } })
    expect(takesRequests(later, units, '2026-12-07')).toBe(false)
    expect(takesRequests(fund({}), { ...units, unitsScaled: 0 }, '2026-12-07')).toBe(false)
    expect(takesRequests(fund({}), { ...units, nav: null }, '2026-12-07')).toBe(false)
    expect(takesRequests(null, units, '2026-12-07')).toBe(false)
  })

  it('lets a signatory alone confirm a prepared request, and tells a reader who does (#897)', () => {
    expect(confirmsOrReads(camille, 'signatory')).toBe(null)
    for (const role of ['viewer', 'preparer', null]) {
      expect(confirmsOrReads(camille, role)?.name).toBe('Camille Vasseur')
      expect(confirmsOrReads(null, role)?.key).toBe('inv.pos.viewer.unnamed')
    }
  })
})
