import type { Locale } from '@1vest/i18n'
import type { Position, Subscription } from './core'
import { FINISHED } from './dashboard'
import { counted, day, parisDay, say, sayMaybe, units, when } from './format'

/**
 * A client's own subscriptions, shown to the firm (D2 v133, #253). `core` serves them to the
 * firm only while her switch is on; each is read only, marked « Souscrite en direct », earns
 * the firm nothing, and is never an action of the firm's.
 */
export const isDirect = (sub: Pick<Subscription, 'channel'>) => sub.channel === 'direct'

/**
 * A position all of whose units came from her direct orders: it carries the marker and no
 * action. A class she also bought through the firm keeps the firm's line as it is (`core`'s
 * `direct` says how much of it is hers alone).
 */
export const fullyDirect = (p: Pick<Position, 'unitsScaled' | 'direct'>) =>
  Boolean(p.direct && p.unitsScaled > 0 && p.direct.unitsScaled === p.unitsScaled)

/** « Parts émises le 15/07/2021 · 200 parts », or « Fonds reçus le … » before the units. */
export function directMeta(
  sub: Pick<Subscription, 'id' | 'status' | 'statusChangedAt'>,
  positions: Pick<Position, 'operations' | 'shareClass'>[],
  locale: Locale,
): string {
  const date = day(sub.statusChangedAt, locale)
  if (sub.status === 'units_issued') {
    for (const p of positions) {
      const op = p.operations.find((o) => o.type === 'subscription' && o.subscriptionId === sub.id)
      if (op) {
        const whole = Math.floor(op.unitsScaled / 10 ** p.shareClass.unitDecimals)
        return counted('partner.direct.line.issued', whole, locale, {
          date,
          units: units(op.unitsScaled, p.shareClass.unitDecimals, locale),
        })
      }
    }
  }
  return say('partner.direct.line.done', locale, {
    status: sayMaybe(`status.partner.${sub.status}`, locale) ?? sub.status,
    date,
  })
}

/** The firm's own orders in progress (« Avec le cabinet · 1 en cours »). */
export const inProgress = (subs: Pick<Subscription, 'status' | 'channel'>[]) =>
  subs.filter((s) => !isDirect(s) && !FINISHED.includes(s.status)).length

/** Since when she shows them: « aujourd’hui, 09:30 », or « le 20/11/2026 » (PAR-20, state 6). */
export const shownSince = (iso: string, locale: Locale, now = new Date()) =>
  parisDay(new Date(iso)) === parisDay(now)
    ? when(iso, locale, now)
    : say('partner.direct.since.on', locale, { date: day(iso, locale) })
