import { describe, expect, it } from 'vitest'
import { DELIVERY_BATCH } from './delivery'
import { EMAILS_DEFAULT, OUTSIDE_EMAILS_DEFAULT, RESEND_FREE_PLAN } from './outside'

describe('the daily caps on e-mail (#234, #378)', () => {
  it('stay under the sending plan by the day, the batch two runs may pass the cap by included', () => {
    expect(EMAILS_DEFAULT + DELIVERY_BATCH <= RESEND_FREE_PLAN.perDay).toBe(true)
  })

  it('stay under the sending plan over the longest month', () => {
    expect(EMAILS_DEFAULT * 31 <= RESEND_FREE_PLAN.perMonth).toBe(true)
  })

  it('keep the outside cap inside the total, leaving half of it for the personas', () => {
    expect(OUTSIDE_EMAILS_DEFAULT * 2 <= EMAILS_DEFAULT).toBe(true)
  })
})
