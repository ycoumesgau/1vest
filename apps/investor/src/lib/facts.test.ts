// The fund line of the subscription's first step (INV-51), the form as the fund page writes it.
import { describe, expect, it, vi } from 'vitest'
import type { Fund } from './core'

vi.mock('@1vest/portal/server', () => ({ locale: async () => 'fr' }))
const { kindOf } = await import('./facts')
const { texts } = await import('./text')

const x = texts('fr')
const fund = (over: Partial<Fund>) =>
  ({
    legalForm: 'FCPR fiscal',
    fundType: 'closed_ended',
    isEltif: false,
    openForSubscription: true,
    ...over,
  }) as Fund

describe('a fund’s kind', () => {
  it('writes an FCPR approved as an ELTIF « FCPR · ELTIF » (D1 v254), any other as published', () => {
    expect(kindOf(fund({ legalForm: 'FCPR', isEltif: true }), x)).toMatch(/^FCPR · ELTIF /)
    expect(kindOf(fund({}), x)).toMatch(/^FCPR fiscal /)
    expect(kindOf(fund({ legalForm: 'FIA étranger (Lux)', isEltif: true }), x)).toMatch(
      /^FIA étranger \(Lux\) /,
    )
  })
})
