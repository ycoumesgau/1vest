import { describe, expect, it } from 'vitest'
import { heldOnTracking, signSuspended, updatesHerself } from './sign-suspended'

const update = (over: { answerBy?: string | null }) => ({
  since: '2026-10-01T00:00:00Z',
  change: null,
  answerBy: '2027-01-24',
  sentAt: null,
  ...over,
})

describe('a signature a restricted file suspends (D1 suite v10)', () => {
  it('signs as before on a file not restricted', () => {
    expect(signSuspended({ status: 'approved', update: null }, true)).toBe(null)
    expect(signSuspended({ status: 'update_due', update: update({}) }, true)).toBe(null)
    expect(signSuspended(null, true)).toBe(null)
  })
  it('asks for the update not made, by its date, and gives no false date', () => {
    expect(signSuspended({ status: 'restricted', update: update({}) }, true)).toEqual({
      dueBy: '2027-01-24',
      updates: true,
    })
    expect(
      signSuspended({ status: 'restricted', update: update({ answerBy: null }) }, false),
    ).toEqual({ dueBy: null, updates: false })
  })
  it('holds « Signer » and « Relire et signer » on the tracking, only while there is one', () => {
    const held = { dueBy: '2027-01-24', updates: true }
    expect(heldOnTracking(held, 'awaiting_signature', false)).toEqual(held)
    expect(heldOnTracking(held, 'awaiting_investor', true)).toEqual(held)
    // A direct order to complete: the step before the signature stays open.
    expect(heldOnTracking(held, 'awaiting_investor', false)).toBe(null)
    expect(heldOnTracking(held, 'under_review', true)).toBe(null)
    expect(heldOnTracking(null, 'awaiting_signature', true)).toBe(null)
  })
  it('offers the update to the holder in person alone, as core takes it', () => {
    expect(updatesHerself({ type: 'person' }, 'signatory')).toBe(true)
    expect(updatesHerself({ type: 'legal_entity' }, 'signatory')).toBe(false)
    for (const role of ['viewer', 'preparer', null]) {
      expect(updatesHerself({ type: 'person' }, role)).toBe(false)
    }
    expect(updatesHerself(null, 'signatory')).toBe(false)
  })
})
