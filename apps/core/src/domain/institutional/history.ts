import { valueAt } from '../reads/returns'

/**
 * The overview's chart « Valeur des parts et montants payés » (D1 v286, #721 point 23): the
 * value of the units held and the money paid in net of what came back, at each quarter end and
 * at the latest date, for the lines the overview keeps (entity and fund filters).
 *
 * - `value`: the units held that day × the class's NAV per unit that day (the last NAV on or
 *   before it, a simulated fund's own, marked by the overview), for the lines that have a value
 *   (as the overview's total: a line with no value communicated adds none). A class with no NAV
 *   yet that day adds nothing.
 * - `paidNet`: subscriptions (with their entry fee) and capital calls paid in, less the
 *   distributions and redemptions received, up to that day, for every line kept.
 *
 * Amounts in minor units (euros). Pure: computed from the positions the overview read.
 */
export type HistoryPoint = { date: string; value: number; paidNet: number }

export type HistoryPosition = {
  /** Whether the overview counts the line's value (D1 v257 `GroupeSansValeur`). */
  valued: boolean
  unitDecimals: number
  navHistory: { date: string; value: string }[]
  operations: {
    type: string
    unitsScaled: number
    amount: number
    valueDate: string
    subscriptionId: string | null
    unpaid: boolean
  }[]
}

/** The calls of a class with no NAV, paid in though no position holds them (#596). */
export type HistoryCall = { valueDate: string; amount: number }

const QUARTER_ENDS = ['03-31', '06-30', '09-30', '12-31'] as const

/** The last quarter end before `first`, then each quarter end up to `last`. */
export function quarterEnds(first: string, last: string): string[] {
  const out: string[] = []
  let year = Number(first.slice(0, 4))
  // The last quarter end before the first flow: the chart starts at nothing paid, nothing held.
  let q = QUARTER_ENDS.findIndex((e) => `${year}-${e}` >= first) - 1
  if (q < 0) {
    year -= 1
    q = 3
  }
  for (;;) {
    const day = `${year}-${QUARTER_ENDS[q]}`
    if (day > last) break
    out.push(day)
    q += 1
    if (q === 4) {
      q = 0
      year += 1
    }
  }
  return out
}

const UNITS_IN = new Set(['subscription', 'capital_call', 'transfer'])
const PAID_IN = new Set(['subscription', 'capital_call'])
const BACK = new Set(['distribution', 'redemption'])

export function historyOf(
  positions: HistoryPosition[],
  calls: HistoryCall[],
  feeOf: (subscriptionId: string | null) => number,
  last: string,
): HistoryPoint[] {
  const days = [
    ...positions.flatMap((p) => p.operations.map((o) => o.valueDate)),
    ...calls.map((c) => c.valueDate),
  ].sort()
  const first = days[0]
  if (!first || first > last) return []
  const dates = quarterEnds(first, last)
  if (dates.at(-1) !== last) dates.push(last)
  return dates.map((date) => {
    let value = 0
    let paidNet = 0
    for (const p of positions) {
      let units = 0
      for (const o of p.operations) {
        if (o.valueDate > date) continue
        if (UNITS_IN.has(o.type)) units += o.unitsScaled
        if (o.type === 'redemption') units -= o.unitsScaled
        if (PAID_IN.has(o.type)) {
          paidNet += o.amount + (o.type === 'subscription' ? feeOf(o.subscriptionId) : 0)
        }
        if (BACK.has(o.type) && !o.unpaid) paidNet -= o.amount
      }
      const nav = p.navHistory.filter((n) => n.date <= date).at(-1)
      if (p.valued && nav && units > 0) value += valueAt(units, p.unitDecimals, nav.value)
    }
    for (const c of calls) if (c.valueDate <= date) paidNet += c.amount
    return { date, value, paidNet }
  })
}
