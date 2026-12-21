import { perUnitCents, perUnitMicro } from '../events/service'

/**
 * The arithmetic of a redemption (foundations 6.6, BO-83), with no float: units in the class's
 * smallest fraction (`unitsScaled`, × 10^`unitDecimals`), amounts in cents, a NAV as its exact
 * decimal text. An amount is units × NAV to the nearest cent, half up, as D1 `RachatMontant`
 * (48,076 × 166,40 € = 7 999,85 €) and D2 `PAR-21-rachat` (50,470 × 158,51 € = 8 000,00 €) show.
 */

/** How a request by amount turns into units, from the rules of the fund (BO-61, `redemption_rounding`). */
export type Rounding = 'down' | 'nearest' | 'up'

/** Units × NAV, in cents, to the nearest cent. */
export const amountOf = (unitsScaled: number, unitDecimals: number, nav: string) =>
  perUnitCents(unitsScaled, unitDecimals, nav)

/**
 * The units an amount asks for, at a NAV: `down`, the most units whose value does not exceed the
 * amount (VCE 3, article 10.1.2: « arrondie si besoin à la fraction inférieure »); `up`, the
 * fewest whose value reaches it, when a fund's rules say so; `nearest`,
 * whichever of the two is closer, the lower on a tie. Never more than the units held: an amount
 * above their value redeems them all (6.6).
 */
export function unitsForAmount(
  amountCents: number,
  unitDecimals: number,
  nav: string,
  rounding: Rounding,
  heldScaled: number,
): number {
  const micro = perUnitMicro(nav)
  if (micro <= 0n || amountCents <= 0) return 0
  // A scaled unit is worth micro / 10^decimals micro-euros; the amount is cents × 10^4 of them.
  const scale = 10n ** BigInt(unitDecimals)
  const target = BigInt(amountCents) * 10_000n * scale
  const below = target / micro
  const exact = below * micro === target
  const above = exact ? below : below + 1n
  let units = below
  if (rounding === 'up') units = above
  else if (rounding === 'nearest' && !exact) {
    const under = target - below * micro
    const over = above * micro - target
    units = over < under ? above : below
  }
  return Math.min(Number(units), heldScaled)
}

/**
 * Whether an executed request was served in part (`partly_executed`): under the cap, or with fewer
 * units than it was owed. By amount, what it is owed is the most units its share pays, the fund's
 * rounding aside: an amount rounded up, then clipped by its last fraction, is still paid in full.
 */
export function servedInPart(
  r: { kind: 'units' | 'amount'; amount: number | null; unitsScaled: number | null },
  units: number,
  ratioBp: number,
  unitDecimals: number,
  nav: string,
): boolean {
  if (ratioBp < 10_000) return true
  if (r.kind === 'units') return units < (r.unitsScaled ?? 0)
  return units < unitsForAmount(r.amount ?? 0, unitDecimals, nav, 'down', Number.MAX_SAFE_INTEGER)
}

/**
 * The share of every request served under the cap, in basis points, rounded down: the room left
 * in the quarter divided by the amount asked (D3 `BO-83-plafond`: 74,15 %). Served this way, the
 * total never exceeds the room. 10 000 when everything fits; 0 when no room is left.
 */
export function capRatioBp(roomCents: number, askedCents: number): number {
  if (askedCents <= 0 || roomCents >= askedCents) return 10_000
  if (roomCents <= 0) return 0
  return Number((BigInt(roomCents) * 10_000n) / BigInt(askedCents))
}

/** A request's units served at a ratio, rounded down to the class's fraction (article 10.1.2). */
export const servedUnits = (unitsScaled: number, ratioBp: number) =>
  Number((BigInt(unitsScaled) * BigInt(ratioBp)) / 10_000n)

/** 5 % of the net assets, the room of a calendar quarter before what it already executed. */
export const capCents = (netAssetsCents: number, capBp: number) =>
  Number((BigInt(netAssetsCents) * BigInt(capBp)) / 10_000n)

const day = (d: Date) => d.toISOString().slice(0, 10)
const utc = (text: string) => new Date(`${text}T00:00:00Z`)

/** The last day of the month of `text`. */
export function monthEnd(text: string): string {
  const d = utc(text)
  return day(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)))
}

/** The last day, Monday to Friday, of the month of `text` (public holidays are not counted in the demonstration, as `payments/calendar.ts`). */
export function lastBusinessDay(text: string): string {
  const d = utc(monthEnd(text))
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() - 1)
  return day(d)
}

/**
 * The centralisation a request received on `receivedOn` (Paris) is taken into: the last business
 * day of the following month, 5 pm Paris time (foundations 6.6). « Dernier jour pour demander »
 * is the last day of the month of receipt.
 */
export function centralisationFor(receivedOn: string): { lastDay: string; centralisation: string } {
  const d = utc(receivedOn)
  const next = day(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)))
  return { lastDay: monthEnd(receivedOn), centralisation: lastBusinessDay(next) }
}

/**
 * The months whose requests a centralisation on `centralisation` takes: those received in the
 * month before it, from its first day to its last (D3 `BO-83-centralisation`: « Demandes reçues
 * du 01/10/2026 au 31/10/2026 » for the 30/11/2026).
 */
export function periodOf(centralisation: string): { from: string; to: string } {
  const d = utc(centralisation)
  const from = day(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)))
  return { from, to: monthEnd(from) }
}

/** « Paiement au plus tard le… »: one month after the NAV's date (article 10.3; D3 `BO-83-execution`). */
export function paymentBy(navDate: string): string {
  const d = utc(navDate)
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate()
  target.setUTCDate(Math.min(d.getUTCDate(), last))
  return day(target)
}

/** The calendar quarter of a day: its first and last days, for the room of the cap. */
export function quarterOf(text: string): { from: string; to: string } {
  const d = utc(text)
  const first = Math.floor(d.getUTCMonth() / 3) * 3
  const from = day(new Date(Date.UTC(d.getUTCFullYear(), first, 1)))
  return { from, to: day(new Date(Date.UTC(d.getUTCFullYear(), first + 3, 0))) }
}

/** The instant of 5 pm, Paris time, on `day`: when a centralisation takes its requests (6.6). */
export function cutOffAt(day: string): Date {
  for (const offset of [1, 2]) {
    const at = new Date(`${day}T${String(17 - offset).padStart(2, '0')}:00:00Z`)
    const hour = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Paris',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(at)
    if (hour === '17') return at
  }
  throw new Error(`no 5 pm in Paris on ${day}`)
}

/**
 * The NAV a centralisation is executed at: the first valuation day after it (« la valeur de la
 * part qui suit la centralisation »). VCE 3 is valued weekly, on the weekday of its NAVs (a
 * Friday): D3 `BO-83-execution`, centralised on Monday 30/11/2026, executed at the NAV of Friday
 * 04/12/2026.
 */
export function navDateAfter(centralisation: string, lastNavDate: string): string {
  const weekday = utc(lastNavDate).getUTCDay()
  const d = utc(centralisation)
  do d.setUTCDate(d.getUTCDate() + 1)
  while (d.getUTCDay() !== weekday)
  return day(d)
}
