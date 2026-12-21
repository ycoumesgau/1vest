import { describe, expect, it } from 'vitest'
import { APP_CARD_INSTALL_PARAMETER, APP_CARD_RESHOW_PARAMETER } from '../account/app-card'
import { parameterCheck } from './service'

// BO-94 checks each key with its own rule (#603): the app card's delay and link.
describe('the checks of BO-94 by key', () => {
  it('checks the app card delay as days', () => {
    const check = parameterCheck(APP_CARD_RESHOW_PARAMETER)
    expect(check?.(30)).toBeNull()
    expect(check?.('') === null).toBe(false)
    expect(check?.(0) === null).toBe(false)
  })

  it('checks the app card link as an https address or empty', () => {
    const check = parameterCheck(APP_CARD_INSTALL_PARAMETER)
    expect(check?.('')).toBeNull()
    expect(check?.('https://example.test/join')).toBeNull()
    expect(check?.(30) === null).toBe(false)
  })

  it('holds the review periods to Regulation (EU) 2024/1624 (1 year enhanced, up to 5 the others), in order', () => {
    const check = parameterCheck('compliance.review_period_years')
    expect(check?.({ enhanced: 1, standard: 3, simplified: 5 })).toBeNull()
    expect(check?.({ enhanced: 1, standard: 1, simplified: 1 })).toBeNull()
    expect(check?.({ enhanced: 1, standard: 5, simplified: 5 })).toBeNull()
    expect(check?.({ enhanced: 1, standard: 4, simplified: 3 })).toEqual({
      value: 'enhanced_standard_simplified_in_order',
    })
    // The EU AML Regulation's longest gaps: one year enhanced, five the others.
    for (const years of [
      { enhanced: 2, standard: 3, simplified: 5 },
      { enhanced: 1, standard: 6, simplified: 6 },
      // Out of the regulation before out of order: the standard cap says why.
      { enhanced: 1, standard: 6, simplified: 5 },
      { enhanced: 1, standard: 3, simplified: 6 },
      { enhanced: 0, standard: 3, simplified: 5 },
    ])
      expect(check?.(years)).toEqual({ value: 'years_within_aml_regulation' })
    expect(check?.({ enhanced: 1, standard: 3 }) === null).toBe(false)
  })

  it('holds the days before a new screening to 1-365', () => {
    const check = parameterCheck('compliance.rescreen_days')
    expect([check?.(1), check?.(365)]).toEqual([null, null])
    expect([check?.(0), check?.(366), check?.(2.5)].every((r) => r !== null)).toBe(true)
  })

  it('has no check for an unknown key', () => {
    expect(parameterCheck('app_card.unknown')).toBeUndefined()
    expect(parameterCheck('toString')).toBeUndefined()
  })
})
