import type { Locale } from '@1vest/i18n'
import { day, say } from './format'

/** The statuses an order no longer moves from: no line on its cancellation. */
const ENDED = ['cancelled', 'rejected', 'units_issued']

/**
 * The line under a signed order's status (#897, D2 v197 PAR-avant-clic 13 a, 13 b): after the
 * signature, the cancellation goes through 1vest and « Annuler la souscription » leaves the
 * menu; an ELTIF's withdrawal period keeps it, and the line gives its last day. Null before the
 * signature or once the order has ended.
 */
export function cancelNote(
  sub: { status: string; signedAt: string | null; withdrawalEndsAt?: string | null },
  female: boolean,
  l: Locale,
  now = new Date(),
): { text: string; writes: boolean } | null {
  if (!sub.signedAt || ENDED.includes(sub.status)) return null
  const ends = sub.withdrawalEndsAt ? new Date(sub.withdrawalEndsAt) : null
  if (ends && ends > now) {
    // The last day the client withdraws on, the day before an end at midnight.
    const last = new Date(ends.getTime() - 1).toISOString()
    return {
      text: say(female ? 'partner.track.withdrawal.f' : 'partner.track.withdrawal', l, {
        date: day(last, l),
      }),
      writes: false,
    }
  }
  return {
    text: say(female ? 'partner.track.signed.f' : 'partner.track.signed', l, {
      date: day(sub.signedAt, l),
    }),
    writes: true,
  }
}
