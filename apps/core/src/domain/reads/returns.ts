/**
 * The figures of a holding (PAR-25, INV-20): what was paid in, distributed and is worth now, the
 * multiples, and the net yearly return « à date ». Money in minor units; a NAV is an exact
 * decimal string, as published.
 */

/** A NAV in millionths of the currency unit, exactly. */
export function toMicro(value: string): bigint {
  const [whole = '0', fraction = ''] = value.split('.')
  return BigInt(whole) * 1_000_000n + BigInt(`${fraction}000000`.slice(0, 6))
}

/**
 * The value of units at a NAV, in minor units, rounded half up: units × NAV × 100, with units
 * held as `unitsScaled` (units × 10^decimals) and the NAV in millionths.
 */
export function valueAt(unitsScaled: number, unitDecimals: number, nav: string): number {
  const numerator = BigInt(unitsScaled) * toMicro(nav)
  const denominator = 10n ** BigInt(unitDecimals) * 10_000n
  return Number((numerator * 2n + denominator) / (2n * denominator))
}

/**
 * A multiple as a ratio to two decimals (« 1,04x »), rounded half up in integers as `valueAt`
 * is, or null with nothing paid in. Both amounts are minor units; the part is never negative.
 */
export const ratio = (part: number, paidIn: number): number | null =>
  paidIn > 0
    ? Number((BigInt(Math.max(part, 0)) * 200n + BigInt(paidIn)) / (2n * BigInt(paidIn))) / 100
    : null

export type Flow = { on: string; amount: number }

const DAY = 86_400_000
const years = (from: string, to: string) =>
  (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY / 365

/**
 * The net yearly return of dated flows (money paid in negative, money received and the value
 * today positive), as the rate that brings their present value to zero (XIRR, actual/365), in
 * basis points. Null when it cannot be told: the first payment less than twelve months old on
 * `today` (foundations 4.4; PAR-25, « Trop récent pour être calculé »), by default the last
 * flow's date, or no rate between −99 % and +1 000 % a year.
 */
export function yearlyReturnBp(flows: Flow[], today?: string): number | null {
  if (flows.length < 2) return null
  const sorted = [...flows].sort((a, b) => a.on.localeCompare(b.on))
  const first = sorted[0]?.on as string
  const last = sorted.at(-1)?.on as string
  if (years(first, today ?? last) < 1 || first === last) return null
  if (!sorted.some((f) => f.amount < 0) || !sorted.some((f) => f.amount > 0)) return null
  const npv = (rate: number) =>
    sorted.reduce((sum, f) => sum + f.amount / (1 + rate) ** years(first, f.on), 0)
  // The present value falls as the rate rises when money goes in first: bisect.
  let low = -0.99
  let high = 10
  if (npv(low) < 0 || npv(high) > 0) return null
  for (let i = 0; i < 200 && high - low > 1e-10; i++) {
    const mid = (low + high) / 2
    if (npv(mid) > 0) low = mid
    else high = mid
  }
  return Math.round(((low + high) / 2) * 10_000)
}
