// An entity's evidence of the origin of its funds (D1 (suite) v64 2 a): the kind and the day its
// block keeps, which the representative's marks say (« d'après l'acte de vente », « Lu sur l'acte
// de vente du 18/03/2026 »).
import { describe, expect, it } from 'vitest'
import { entityOrigins } from './fields'

describe('the evidence an entity’s funds block keeps', () => {
  it('takes a known kind and a day, or null for none', () => {
    const data = {
      sourceOfFunds: ['asset_sale'],
      evidenceKind: 'sale_deed',
      evidenceOn: '2026-03-18',
    }
    expect(entityOrigins(data)).toEqual({ data })
    expect(entityOrigins({ evidenceKind: null, evidenceOn: null })).toEqual({
      data: { evidenceKind: null, evidenceOn: null },
    })
  })

  it('refuses a kind core does not know, and a day that is none', () => {
    expect(entityOrigins({ evidenceKind: 'rumour' })).toEqual({
      refused: { evidenceKind: 'unknown_choice' },
    })
    for (const evidenceOn of ['2026-02-30', '18/03/2026', 20260318])
      expect(entityOrigins({ evidenceOn })).toEqual({ refused: { evidenceOn: 'invalid' } })
  })
})
