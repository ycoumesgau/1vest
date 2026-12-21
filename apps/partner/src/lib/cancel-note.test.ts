import { describe, expect, it } from 'vitest'
import { cancelNote } from './cancel-note'

/** #897, D2 v197 PAR-avant-clic 13 a and 13 b: the line under a signed order's status. */
const now = new Date('2026-12-07T12:00:00Z')

describe('cancelNote', () => {
  it('says nothing before the signature, nor once the order has ended', () => {
    expect(cancelNote({ status: 'awaiting_signature', signedAt: null }, true, 'fr', now)).toBe(null)
    for (const status of ['cancelled', 'rejected', 'units_issued'])
      expect(cancelNote({ status, signedAt: '2026-11-23T10:00:00Z' }, true, 'fr', now)).toBe(null)
  })

  it('sends a signed order’s cancellation to 1vest, with the day signed', () => {
    expect(
      cancelNote({ status: 'under_review', signedAt: '2026-11-23T10:00:00Z' }, true, 'fr', now),
    ).toEqual({
      text: 'Signée par la cliente le 23/11/2026. Après la signature, l’annulation passe par 1vest.',
      writes: true,
    })
  })

  it('gives an ELTIF’s last day of withdrawal while it runs, then the signed line', () => {
    const sub = {
      status: 'under_review',
      signedAt: '2026-12-04T10:00:00Z',
      // The end of the subscription period, at midnight in Paris: the last day is the day before.
      withdrawalEndsAt: '2026-12-18T23:00:00Z',
    }
    expect(cancelNote(sub, true, 'fr', now)?.text).toBe(
      'Fonds ELTIF : la cliente peut se rétracter jusqu’au 18/12/2026 inclus, sans pénalité. Ensuite, l’annulation passe par 1vest.',
    )
    expect(cancelNote(sub, true, 'fr', new Date('2026-12-19T00:00:00Z'))?.writes).toBe(true)
  })
})
