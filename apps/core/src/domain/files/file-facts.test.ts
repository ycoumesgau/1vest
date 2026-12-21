import { describe, expect, it } from 'vitest'
import { nextUpdate } from './file-facts'

/** INV-101 « Prochaine mise à jour »: the earliest of the review and a block's end of validity. */
describe('the next update of a file', () => {
  it('is the review, unless a block ends before it; the review wins a tie', () => {
    const identity = { kind: 'identity', validUntil: '2027-02-14' }
    const contact = { kind: 'contact', validUntil: null }
    expect(nextUpdate('2027-03-12', [contact, identity])).toEqual({
      dueOn: '2027-02-14',
      reason: 'identity',
    })
    expect(nextUpdate('2027-01-10', [identity])).toEqual({ dueOn: '2027-01-10', reason: 'review' })
    expect(nextUpdate('2027-02-14', [identity])).toEqual({ dueOn: '2027-02-14', reason: 'review' })
    expect(nextUpdate(null, [contact])).toBe(null)
    expect(nextUpdate(null, [identity])).toEqual({ dueOn: '2027-02-14', reason: 'identity' })
  })
})

describe('the next update of a direct client’s file', () => {
  it('is the end of the test that stands for a type of fund, when it comes first', () => {
    const identity = { kind: 'identity', validUntil: '2027-02-14' }
    expect(nextUpdate('2027-03-12', [identity], ['2026-12-31', null])).toEqual({
      dueOn: '2026-12-31',
      reason: 'appropriateness',
    })
    // A block wins a tie with a test, and the review both.
    expect(nextUpdate('2027-03-12', [identity], ['2027-02-14'])).toEqual({
      dueOn: '2027-02-14',
      reason: 'identity',
    })
    expect(nextUpdate('2026-12-31', [], ['2026-12-31'])).toEqual({
      dueOn: '2026-12-31',
      reason: 'review',
    })
  })
})
