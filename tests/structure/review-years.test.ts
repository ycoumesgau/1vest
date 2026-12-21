import { describe, expect, it } from 'vitest'
import { REVIEW_YEARS_MAX as page } from '../../apps/backoffice/src/lib/compliance-params'
import { REVIEW_YEARS_MAX as core } from '../../apps/core/src/domain/parameters/review-years'

// BO-94 « Conformité » (#574): the page says a review period's error before it sends, `core`
// refuses the same value; the two hold one set of caps (docs/adr/2026-12-07-compliance-parameters.md).
describe('the review periods’ caps', () => {
  it('are the same in the back office and in `core`', () => {
    expect(page).toEqual(core)
  })
})
