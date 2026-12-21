/**
 * The figures INV-26 and PAR-21 show while a request is typed (D1 `Rachat`, `RachatMontant`; D2
 * `PAR-21-rachat`), as `core` computes them (`apps/core/src/domain/redemptions/compute.ts`), with
 * no float: units in the class's smallest fraction, amounts in cents, a NAV as its decimal text.
 * They are an estimate on the screen; `core` computes again what it records.
 */

export type Rounding = 'down' | 'nearest' | 'up'

const micro = (nav: string) => {
  const [whole, fraction = ''] = nav.split('.')
  if (!/^\d+$/.test(whole ?? '') || !/^\d{0,6}$/.test(fraction)) return 0n
  return BigInt(whole as string) * 1_000_000n + BigInt(fraction.padEnd(6, '0'))
}

/** Units × NAV, in cents, to the nearest cent, half up. */
export function amountOf(unitsScaled: number, unitDecimals: number, nav: string): number {
  const d = 10n ** BigInt(unitDecimals) * 10_000n
  return Number((BigInt(unitsScaled) * micro(nav) * 2n + d) / (2n * d))
}

/** The units an amount asks for at a NAV, the fund's way, never more than those held. */
export function unitsForAmount(
  amountCents: number,
  unitDecimals: number,
  nav: string,
  rounding: Rounding,
  heldScaled: number,
): number {
  const m = micro(nav)
  if (m <= 0n || amountCents <= 0) return 0
  const target = BigInt(amountCents) * 10_000n * 10n ** BigInt(unitDecimals)
  const below = target / m
  const exact = below * m === target
  const above = exact ? below : below + 1n
  let units = below
  if (rounding === 'up') units = above
  else if (rounding === 'nearest' && !exact)
    units = above * m - target < target - below * m ? above : below
  return Math.min(Number(units), heldScaled)
}

/**
 * What she typed, read in French or English: digits, one decimal separator (`,` or `.`), spaces
 * between thousands. The scaled integer, or null when it is not a number with at most `decimals`
 * digits after the separator.
 */
export function parseScaled(typed: string, decimals: number): number | null {
  const text = typed.replace(/[\s  ]/g, '')
  const match = /^(\d+)(?:[.,](\d*))?$/.exec(text)
  if (!match) return null
  const fraction = match[2] ?? ''
  if (fraction.length > decimals) return null
  const value =
    BigInt(match[1] as string) * 10n ** BigInt(decimals) +
    BigInt(fraction.padEnd(decimals, '0') || '0')
  return value > BigInt(Number.MAX_SAFE_INTEGER) ? null : Number(value)
}
