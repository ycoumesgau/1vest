import type { Subscription } from './core'

/** The id of the box « Continuer » waits for, which names it (D1 v177 `aria-describedby`). */
export const ACK_ID = 'concentration-ack'

/**
 * The bottom of a band of INV-43, in cents, as `core` reads its code (`bandBounds`):
 * `300k_to_1m` gives 300 000 €, `under_50k` nothing below, `over_1m` no top.
 */
export function bandLow(code: string | null | undefined): number | null {
  if (!code) return null
  const cents = (n: string, unit?: string) =>
    Math.round(Number(n) * (unit === 'm' ? 1_000_000 : unit === 'k' ? 1_000 : 1) * 100)
  const range = /^(\d+(?:\.\d+)?)(k|m)?_(?:to_)?(\d+(?:\.\d+)?)(k|m)?$/.exec(code)
  return range ? cents(range[1] as string, range[2]) : null
}

/**
 * The concentration gauge of « Montant et frais » (INV-52, rule 7, D1 v177), or none: the order's
 * amount against the top of the band its holder declared, from `core`. An order the adviser
 * entered shows it only over the threshold (`MontantConseilleSeuil`; `MontantConseille` has
 * none), with the band named under its top. An amount she types herself (`entered`: D1 `Montant`,
 * v236 `MontantSeuleConseillee`) shows it at every amount, the gauge following it. None without an
 * amount, a top or its date: `core` gives the band only to whoever reads the file.
 * `held`: « Continuer » waits for the box, over the threshold and not accepted for this amount.
 */
export function gaugeOf(
  sub: Pick<Subscription, 'amount' | 'channel' | 'concentration'>,
  x: { day: (iso: string) => string },
  entered = false,
) {
  const alert = sub.concentration
  if (!alert || alert.base == null || !alert.declaredAt || sub.amount == null) return null
  // The adviser's order, read only: over the threshold only (`MontantConseilleSeuil`).
  if (!entered && (sub.channel !== 'advised' || !alert.over)) return null
  const low = bandLow(alert.band)
  const accepted = alert.accepted?.amount === sub.amount
  return {
    order: !entered,
    amount: sub.amount / 100,
    base: {
      amount: alert.base / 100,
      date: x.day(alert.declaredAt),
      ...(low !== null ? { low: low / 100 } : {}),
    },
    threshold: alert.threshold,
    accepted,
    over: alert.over,
    held: alert.over && !accepted,
    /** What the box sends: what the screen showed, in `core`'s units. */
    shown: { amount: sub.amount, threshold: alert.threshold, base: alert.base },
  }
}
