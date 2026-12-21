import { describe, expect, it } from 'vitest'
import { againHref, confirmedBy, hasEnded, parisToday } from './redemption'

describe('a redemption’s day and end', () => {
  it('today is Paris’s day: 23:30 UTC on 31/01 is already 01/02', () => {
    expect(parisToday(new Date('2027-01-31T22:30:00Z'))).toBe('2027-01-31')
    expect(parisToday(new Date('2027-01-31T23:30:00Z'))).toBe('2027-02-01')
  })

  it('ended: executed, in part or not, or cancelled', () => {
    expect(
      ['executed', 'partly_executed', 'not_executed', 'cancelled', 'requested'].map(hasEnded),
    ).toEqual([true, true, true, true, false])
  })
})

describe('how she confirmed it (D1 v256 #641)', () => {
  it('says Face ID, the fingerprint or face of an Android phone, or the code', () => {
    expect(
      [
        { method: 'face_id' as const, platform: 'ios' as const },
        { method: 'face_id' as const },
        { method: 'face_id' as const, platform: 'android' as const },
        { method: 'email_code' as const },
        null,
        undefined,
      ].map(confirmedBy),
    ).toEqual(['.face', '.face', '.face.android', '', '', ''])
  })
})

describe('againHref, « Faire une nouvelle demande » (#897)', () => {
  it('is a signatory’s', () => {
    expect(againHref('p 1', 'signatory')).toBe('/portefeuille/p%201/rachat')
  })
  it('is not offered to a viewer, a preparer, or without a position', () => {
    for (const role of ['viewer', 'preparer', null]) expect(againHref('p-1', role)).toBe(null)
    expect(againHref(null, 'signatory')).toBe(null)
  })
})
