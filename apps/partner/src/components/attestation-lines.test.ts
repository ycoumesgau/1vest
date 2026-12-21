// PAR-62's line of a client who subscribes only through one company (D2 v150 state 10).
import { describe, expect, it } from 'vitest'
import type { HouseholdRow } from '../lib/core'
import { subscribersLine, viaLine } from './attestation'

const row = (over: Partial<HouseholdRow>) =>
  ({
    id: 'h',
    name: 'Bastien Corvel',
    grouped: false,
    clients: [{ personId: 'p', firstNames: 'Bastien', lastName: 'Corvel', review: null }],
    subscribers: { own: 0, companies: ['Ostrale Holding SAS'], kinds: ['family_holding'] },
    ...over,
  }) as unknown as HouseholdRow

describe('PAR-62, a client through one company (D2 v150 state 10)', () => {
  it('names the company under the client, and counts it among the subscribers', () => {
    expect(viaLine(row({}), 'fr')).toBe('via Ostrale Holding SAS, holding')
    expect(subscribersLine(row({}), 'fr')).toBe('1 société')
  })
  it('names a company with no client on its row, as before', () => {
    const alone = row({ clients: [] })
    expect(viaLine(alone, 'fr')).toBeNull()
    expect(subscribersLine(alone, 'fr')).toBe('Ostrale Holding SAS')
  })
  it('says nothing under a client in their own name too', () => {
    expect(
      viaLine(row({ subscribers: { own: 1, companies: ['X SAS'], kinds: [null] } }), 'fr'),
    ).toBeNull()
  })
})
