/**
 * The retrocession of a period, computed (foundations 4.5; D2 `helianthe-positions.md`): one
 * line per holder, class and firm, for the days its firm was entitled to the units, each line
 * rounded to the cent. Pure: the seed computes the past statements with it, and the core the
 * current quarter's estimate (PAR-52 « Acquis ce trimestre ») and the runs (BO-84).
 *
 * amount = base × yearly rate × days ÷ 365. The base follows the class's rule:
 * - `nav_share`: the firm's units × the last NAV published on or before its last day;
 * - `subscriptions_net`: what the firm's units cost when subscribed or brought by a transfer;
 * - `min_subscriptions_nav`: the subscriptions during the distribution lock-up, then the lower
 *   of the subscriptions and the NAV (VFO 3, art. 22).
 * A firm's units are those its attributions carry (open point 24 b). A redemption she asked takes
 * the holder's direct units first, then the attributed ones (one her adviser prepared, these only), whose cost falls pro rata. The days are
 * cut at every value date, attribution edge, rate edge and the clause's last day; the line sums
 * its stretches before rounding. The rate is the agreement's, never above the rules' maximum.
 */

export type RetroBaseKind =
  | 'nav_share'
  | 'subscriptions_net'
  | 'min_subscriptions_nav'
  | 'nav_pro_rata_subscriptions'

/** A movement of the ledger: units and their amount, in minor units, on a value date. */
export type Movement = {
  holderId: string
  shareClassId: string
  type: 'subscription' | 'transfer' | 'redemption' | 'distribution' | 'capital_call'
  unitsScaled: number
  amount: number
  valueDate: string
  /** A redemption her adviser prepared (#562): it takes the firm's units only. */
  byFirm?: boolean
}

/** An attribution: the units of one subscription or transfer, and the days a firm holds them. */
export type Entitlement = {
  holderId: string
  shareClassId: string
  adviserFirmId: string
  unitsScaled: number
  amount: number
  startsOn: string
  endsOn: string | null
}

/** A firm's yearly rate on a class, and the days its agreement is in force. */
export type FirmRate = {
  adviserFirmId: string
  shareClassId: string
  rateBp: number
  startsOn: string
  endsOn: string | null
}

export type ClassRule = {
  shareClassId: string
  base: RetroBaseKind
  feeBp: number
  unit: 'pct_of_fee' | 'pct_of_nav'
  maxBp: number
  pureRegisteredBp: number | null
  /** The clause's last day; null when the rules set none. */
  validUntil: string | null
  /** `min_subscriptions_nav`: the lock-up's last day; null while none is published. */
  lockUpUntil: string | null
  unitDecimals: number
  /**
   * « Rétrocession au distributeur » as the class's rules set it (`share_class.retrocession_kind`):
   * `none` pays no firm, whatever its agreement says (VCE 3 D and E, VFC 3 E, VFO 3 E; #654).
   */
  retrocessionKind: string | null
}

/** The most a firm may be paid on a class, in basis points of the base per year. */
export const ruleCapBp = (r: Pick<ClassRule, 'unit' | 'maxBp' | 'pureRegisteredBp' | 'feeBp'>) => {
  const max = r.pureRegisteredBp ?? r.maxBp
  return r.unit === 'pct_of_fee' ? Math.floor((max * r.feeBp) / 10_000) : max
}

/**
 * The agreement rates above their class's maximum in force during a period (BO-84's anomaly
 * « taux au-dessus du maximum »). Migration 0026's triggers refuse such a rate, and the owner
 * kept that refusal (01/12, #438): the run still checks, should one ever be stored.
 */
export function ratesAboveMax(
  rates: readonly FirmRate[],
  rules: readonly Pick<
    ClassRule,
    'shareClassId' | 'unit' | 'maxBp' | 'pureRegisteredBp' | 'feeBp'
  >[],
  period: { start: string; end: string },
): (FirmRate & { capBp: number })[] {
  return rates.flatMap((r) => {
    const rule = rules.find((x) => x.shareClassId === r.shareClassId)
    if (!rule || r.rateBp <= ruleCapBp(rule)) return []
    if (r.startsOn > period.end || (r.endsOn && r.endsOn < period.start)) return []
    return [{ ...r, capBp: ruleCapBp(rule) }]
  })
}

export type Nav = { shareClassId: string; date: string; value: string }

export type Line = {
  adviserFirmId: string
  holderId: string
  shareClassId: string
  base: RetroBaseKind
  /** Minor units, at the period's last day of entitlement. */
  baseAmount: number
  unitsScaled: number
  navValue: string | null
  navDate: string | null
  days: number
  feeBp: number
  rateBp: number
  amount: number
}

const DAY = 86_400_000
const ms = (d: string) => Date.parse(`${d}T00:00:00Z`)
const iso = (t: number) => new Date(t).toISOString().slice(0, 10)
/** Days from `a` to `b`, both included. */
export const daysBetween = (a: string, b: string) => Math.round((ms(b) - ms(a)) / DAY) + 1

/** The NAV published on or before `day`, the latest. */
export function navOn(navs: readonly Nav[], shareClassId: string, day: string): Nav | null {
  let best: Nav | null = null
  for (const n of navs) {
    if (n.shareClassId !== shareClassId || n.date > day) continue
    if (!best || n.date > best.date) best = n
  }
  return best
}

/** The value of `unitsScaled` at `nav`, in minor units, rounded to the cent. */
export function unitsValue(unitsScaled: number, unitDecimals: number, nav: string): number {
  // Exact on the decimal strings: units × 10^d and the NAV × 10^6 are both integers.
  const [whole = '0', frac = ''] = nav.split('.')
  const navMicro = BigInt(whole) * 1_000_000n + BigInt(frac.padEnd(6, '0').slice(0, 6) || '0')
  const scale = 10n ** BigInt(unitDecimals)
  // cents = units × nav × 100 = unitsScaled × navMicro × 100 ÷ (scale × 10^6)
  const num = BigInt(unitsScaled) * navMicro * 100n
  const den = scale * 1_000_000n
  return Number((num * 2n + den) / (2n * den))
}

/** base × rate × days ÷ 365, in minor units, not yet rounded. */
const share = (base: number, rateBp: number, days: number) =>
  (base * rateBp * days) / (10_000 * 365)

/** Half away from zero, to the cent; the float error of the product is far below it. */
const cents = (x: number) => Math.round(x + Number.EPSILON * Math.abs(x) * 8)

const inForce = (x: { startsOn: string; endsOn: string | null }, day: string) =>
  x.startsOn <= day && (!x.endsOn || x.endsOn >= day)
const dayAfter = (d: string) => iso(ms(d) + DAY)

const signed = (m: Movement) => (m.type === 'redemption' ? -Math.abs(m.unitsScaled) : m.unitsScaled)

/**
 * What each attribution of a holder's class still carries on `day`, units and cost: the
 * ledger walked in order of value dates. A redemption she asked takes the holder's direct units
 * first (the units no attribution in force carries), then the attributions in force; one her
 * adviser prepared takes the attributions in force only (#562); each pro rata of
 * the units it still carries, its cost falling with them. An attribution redeemed in full
 * carries nothing after, whatever comes into the holding later.
 */
export function heldOn(
  all: readonly Entitlement[],
  moves: readonly Movement[],
  day: string,
): Map<Entitlement, { units: number; cost: number }> {
  const held = new Map(all.map((e) => [e, { units: e.unitsScaled, cost: e.amount }]))
  const sorted = moves.filter((m) => m.valueDate <= day)
  const redemptions = sorted
    .filter((m) => m.type === 'redemption')
    .sort((x, y) => (x.valueDate < y.valueDate ? -1 : x.valueDate > y.valueDate ? 1 : 0))
  let redeemed = 0
  for (const r of redemptions) {
    const d = r.valueDate
    // The holding on that day before this redemption: what came in, less what left before.
    const before =
      sorted
        .filter((m) => m.type !== 'redemption' && m.valueDate <= d)
        .reduce((s, m) => s + signed(m), 0) - redeemed
    const active = all.filter((e) => e.startsOn <= d && inForce(e, d))
    const attributed = active.reduce((s, e) => s + (held.get(e)?.units ?? 0), 0)
    const out = Math.abs(r.unitsScaled)
    redeemed += out
    const fromFirms = r.byFirm ? out : Math.max(0, out - Math.max(0, before - attributed))
    if (fromFirms <= 0 || attributed <= 0) continue
    const share = Math.min(1, fromFirms / attributed)
    for (const e of active) {
      const h = held.get(e)
      if (!h) continue
      h.cost -= h.cost * share
      h.units -= h.units * share
    }
  }
  return held
}

/**
 * The lines of a period, from `start` to `end` (both included). The rules name each class's
 * base; a class with no rule, one whose rules set no retrocession, or a day with no rate of its
 * firm's agreement, earns nothing.
 */
export function retroLines(input: {
  start: string
  end: string
  entitlements: readonly Entitlement[]
  rates: readonly FirmRate[]
  rules: readonly ClassRule[]
  movements: readonly Movement[]
  navs: readonly Nav[]
}): Line[] {
  const { start, end } = input
  const groups = new Map<string, Entitlement[]>()
  for (const e of input.entitlements) {
    const key = `${e.holderId}|${e.shareClassId}|${e.adviserFirmId}`
    groups.set(key, [...(groups.get(key) ?? []), e])
  }
  const lines: Line[] = []
  for (const own of groups.values()) {
    const { holderId, shareClassId, adviserFirmId } = own[0] as Entitlement
    const rule = input.rules.find((r) => r.shareClassId === shareClassId)
    if (!rule || rule.retrocessionKind === 'none') continue
    const cap = ruleCapBp(rule)
    const rates = input.rates.filter(
      (r) => r.adviserFirmId === adviserFirmId && r.shareClassId === shareClassId,
    )
    const all = input.entitlements.filter(
      (e) => e.holderId === holderId && e.shareClassId === shareClassId,
    )
    const moves = input.movements.filter(
      (m) => m.holderId === holderId && m.shareClassId === shareClassId,
    )
    const last = rule.validUntil && rule.validUntil < end ? rule.validUntil : end
    // Every day where something changes starts a stretch.
    const cuts = new Set<string>([start])
    const cut = (d: string | null) => {
      if (d && d > start && d <= last) cuts.add(d)
    }
    for (const m of moves) cut(m.valueDate)
    for (const e of all) {
      cut(e.startsOn)
      if (e.endsOn) cut(dayAfter(e.endsOn))
    }
    for (const r of rates) {
      cut(r.startsOn)
      if (r.endsOn) cut(dayAfter(r.endsOn))
    }
    if (rule.lockUpUntil) cut(dayAfter(rule.lockUpUntil))
    const edges = [...cuts].sort()
    // The stretches first, so that the NAV is the one of the line's last day.
    const stretches: { a: string; b: string; units: number; cost: number; rateBp: number }[] = []
    for (let i = 0; i < edges.length; i++) {
      const a = edges[i] as string
      if (a > last) break
      const b = i + 1 < edges.length ? iso(ms(edges[i + 1] as string) - DAY) : last
      const rate = rates.find((r) => inForce(r, a))
      const rateBp = Math.min(rate?.rateBp ?? 0, cap)
      if (rateBp <= 0) continue
      const held = heldOn(all, moves, a)
      const mine = own.filter((e) => inForce(e, a))
      const units = Math.round(mine.reduce((s, e) => s + (held.get(e)?.units ?? 0), 0))
      if (units <= 0) continue
      const cost = mine.reduce((s, e) => s + (held.get(e)?.cost ?? 0), 0)
      stretches.push({ a, b, units, cost, rateBp })
    }
    const final = stretches.at(-1)
    if (!final) continue
    const nav = navOn(input.navs, shareClassId, final.b)
    let raw = 0
    let days = 0
    let lastBase = 0
    for (const s of stretches) {
      const value = nav ? unitsValue(s.units, rule.unitDecimals, nav.value) : null
      const locked = !rule.lockUpUntil || s.a <= rule.lockUpUntil
      const base =
        rule.base === 'nav_share'
          ? value
          : rule.base === 'subscriptions_net'
            ? s.cost
            : rule.base === 'min_subscriptions_nav'
              ? locked || value === null
                ? s.cost
                : Math.min(s.cost, value)
              : null
      if (base === null || base <= 0) continue
      const n = daysBetween(s.a, s.b)
      raw += share(base, s.rateBp, n)
      days += n
      lastBase = base
    }
    if (days === 0) continue
    const usesNav = rule.base === 'nav_share' || (rule.base === 'min_subscriptions_nav' && !!nav)
    lines.push({
      adviserFirmId,
      holderId,
      shareClassId,
      base: rule.base,
      baseAmount: Math.round(lastBase),
      unitsScaled: final.units,
      navValue: usesNav ? (nav?.value ?? null) : null,
      navDate: usesNav ? (nav?.date ?? null) : null,
      days,
      feeBp: rule.feeBp,
      rateBp: final.rateBp,
      amount: cents(raw),
    })
  }
  return lines
}

/** The calendar quarter of a day: its first and last days, its year and number. */
export function quarterOf(day: string) {
  const year = Number(day.slice(0, 4))
  const q = Math.floor((Number(day.slice(5, 7)) - 1) / 3) + 1
  const first = `${year}-${String((q - 1) * 3 + 1).padStart(2, '0')}-01`
  const nextFirst =
    q === 4 ? `${year + 1}-01-01` : `${year}-${String(q * 3 + 1).padStart(2, '0')}-01`
  return { year, q, start: first, end: iso(ms(nextFirst) - DAY) }
}

/** The VAT of an amount before tax, at `vatBp`, rounded to the cent. */
export const vatOf = (amount: number, vatBp: number) => cents((amount * vatBp) / 10_000)

/** « VCE 3 rules of 20/10/2026, art. 22.1 and 22.4 » → « 22.4 »: the clause of the maximum. */
export function articleOf(source: string): string | null {
  const at = source.search(/\bart(icles?|\.)\s/i)
  if (at < 0) return null
  return (
    source
      .slice(at)
      .match(/\d+(?:\.\d+)*/g)
      ?.at(-1) ?? null
  )
}

/**
 * The version that speaks for the agreement on `day`: the one in force (or suspended) that day,
 * else the next to take effect, else the latest signed. Two versions are in force once one is
 * signed to follow the other (step 3c): their dates say which runs.
 */
export function versionOnDay<
  T extends {
    status: 'draft' | 'in_force' | 'suspended' | 'ended'
    startsOn: string
    endsOn: string | null
    version: number
  },
>(terms: readonly T[], day: string): T | null {
  const live = terms.filter((r) => r.status === 'in_force' || r.status === 'suspended')
  return (
    live.find((r) => r.startsOn <= day && (!r.endsOn || r.endsOn >= day)) ??
    live.filter((r) => r.startsOn > day).sort((a, b) => a.startsOn.localeCompare(b.startsOn))[0] ??
    [...terms].sort((a, b) => b.version - a.version).find((r) => r.status !== 'draft') ??
    null
  )
}
