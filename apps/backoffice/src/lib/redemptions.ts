import { amountOf, unitsForAmount } from '@1vest/portal/redemptions/figures'
import type {
  FundRedemption,
  FundRequest,
  Rounding,
  RunLine,
  RunPreview,
} from '@1vest/portal/redemptions/server'
import { formatPercent } from '@1vest/ui'
import type { Fund, Holder } from './core'
import type { Words } from './formats'

/**
 * The words and the arithmetic of BO-83 « Rachats » (D3 v153 `BO-83-*`): units with the class's
 * fraction and no trailing zero, a share in basis points as « 74,15 % », and the estimates the
 * canvas draws, computed as `core` does by the portals' figures (`@1vest/portal`).
 */

export { amountOf }

/**
 * The funds that take redemptions today: their rules give a frequency, and the day they open
 * has come (VCE 3; VYC and VYO open theirs in 2027 and 2029).
 */
export function evergreen(funds: Iterable<Fund>, today = new Date().toISOString().slice(0, 10)) {
  return [...funds].filter(
    (f) => !!f.liquidity?.redemption && (!f.liquidity.from || f.liquidity.from <= today),
  )
}

/** The address's filters and `core`'s (`?filtre=`). */
export const FILTERS = {
  toutes: null,
  attente: 'awaiting',
  'a-centraliser': 'to_centralise',
  centralisees: 'centralised',
  terminees: 'done',
} as const
export type FilterWord = keyof typeof FILTERS

/** « 435,412 »: units with the class's fraction, no trailing zero (foundations 6.6). */
export const unitsText = (scaled: number, decimals: number, w: Pick<Words, 'locale'>) =>
  new Intl.NumberFormat(w.locale === 'en' ? 'en-GB' : 'fr-FR', {
    maximumFractionDigits: decimals,
  }).format(scaled / 10 ** decimals)

/** « 120 parts », « 1 part », « 0,5 part ». */
export const unitsWords = (scaled: number, decimals: number, w: Words) =>
  w.say(scaled < 2 * 10 ** decimals ? 'bo.rach.units.one' : 'bo.rach.units', {
    n: unitsText(scaled, decimals, w),
  })

/** « 74,15 % », « 5 % »: a share in basis points, its decimals only when it has some. */
export const bpText = (bp: number, w: Pick<Words, 'locale'>) =>
  formatPercent(bp / 100, { locale: w.locale, decimals: bp % 100 === 0 ? 0 : 2 })

/** The units an amount buys back at a NAV, down to the fraction (VCE 3's rules, 10.1.2). */
export const unitsFor = (amountCents: number, decimals: number, nav: string) =>
  unitsForAmount(amountCents, decimals, nav, 'down', Number.MAX_SAFE_INTEGER)

/** A NAV as published, in euros to the cent: « 158,51 € ». */
export const navText = (nav: string, w: Words) => w.money(amountOf(1, 0, nav))

/** « Mme » makes « Elle-même », « Par la porteuse »; a firm, « Le porteur » (civility as `core` holds it). */
export function holderGender(holder: Holder | null): 'f' | 'm' | 'org' {
  if (!holder?.person) return holder?.organisation ? 'org' : 'm'
  return holder.person.civility === 'Mme' ? 'f' : 'm'
}

/** A request's units asked: all, by units, or none yet (by amount). */
export const askedUnits = (r: Pick<FundRedemption, 'unitsScaled'>) => r.unitsScaled ?? 0

/** « octobre »: the month of a day, as a sentence holds it. */
export const monthOf = (day: string, w: Pick<Words, 'locale'>) =>
  new Intl.DateTimeFormat(w.locale === 'en' ? 'en-GB' : 'fr-FR', {
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`))

/** « 30/11 »: a day of the next centralisation, in a label that already names its year. */
export const dayMonth = (day: string, w: Pick<Words, 'locale'>) =>
  new Intl.DateTimeFormat(w.locale === 'en' ? 'en-GB' : 'fr-FR', {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`))

/** Whole days since an instant, in Paris (« Depuis 2 jours »). */
export function daysSince(at: string, now: Date = new Date()) {
  const day = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(d)
  const from = Date.parse(`${day(new Date(at))}T00:00:00Z`)
  const to = Date.parse(`${day(now)}T00:00:00Z`)
  return Math.max(0, Math.round((to - from) / 86_400_000))
}

/** The run of a day: BO-83's steps 2 and 3. */
export const runHref = (fundId: string, day: string) =>
  `/operations/rachats/centraliser?fonds=${encodeURIComponent(fundId)}&date=${day}`

/**
 * A line of BO-83's step 2 under the cap as set (or with none): by amount, its share of the
 * amount; in units, the units served and the rest, estimated at its own class's last NAV as
 * `core` estimated the line (its estimate in the share served, half up).
 */
export function servedLine(line: RunLine, capRatioBp: number | null) {
  const ratio = BigInt(capRatioBp ?? 10_000)
  const r = line.request
  if (r.kind === 'amount') {
    const amount = Number((BigInt(r.amount ?? 0) * ratio) / 10_000n)
    return { units: null, unserved: null, amount }
  }
  const asked = r.unitsScaled ?? 0
  const units = line.servedScaled
  const amount =
    asked > 0
      ? Number((BigInt(line.estimated) * BigInt(units) * 2n + BigInt(asked)) / (2n * BigInt(asked)))
      : 0
  return { units, unserved: asked - units, amount }
}

/**
 * The cap's share each line is served at on BO-83's step 2: while the run is prepared, the one
 * `core` computes now (a request withdrawn before 5 pm changes it), as the centralisation will
 * store it; once centralised, the one stored. `null` with no cap set.
 */
export function appliedRatio(preview: Pick<RunPreview, 'run' | 'ratioBp'>) {
  const run = preview.run
  if (!run || run.capRatioBp == null) return null
  return run.status === 'preparing' ? preview.ratioBp : run.capRatioBp
}

/**
 * Under a locked « Centraliser » before 5 pm (D3 v161 `BO-83-etats` 10): « Disponible
 * aujourd'hui à 17 h, … » on the day, « Disponible le 30/11/2026 à 17 h, … » the days before.
 */
export function lockedUntil(centralisationDate: string, w: Words, now: Date = new Date()) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(now)
  return today === centralisationDate
    ? w.say('bo.rach.go.today')
    : w.say('bo.rach.go.soon', { date: w.date(centralisationDate) })
}

/**
 * « Montant » (D3 v161 16): until the execution, an estimate at the last NAV (by amount, the
 * amount asked), « Estimation »; then the amount to pay, « À payer au plus tard le … », and
 * « Payé le … » once BO-80 sent its payment. A cancelled request has none.
 */
export function amountCell(
  r: FundRequest,
  nav: string | null,
  w: Words,
): { value: string; sub: string | null } | null {
  if (r.status === 'cancelled') return null
  // Executed (in part, or not at all): the amount of the units served, 0 when none was.
  if (r.executedAt) {
    const paid = r.paidAmount ?? 0
    return {
      value: w.money(paid),
      sub:
        paid === 0
          ? null
          : r.paidAt
            ? w.say('bo.rach.paid.on', { date: w.date(r.paidAt) })
            : r.paymentBy
              ? w.say('bo.rach.pay.by', { date: w.date(r.paymentBy) })
              : null,
    }
  }
  const estimate =
    r.kind === 'amount'
      ? r.amount
      : (r.estimated ??
        (nav && r.unitsScaled != null ? amountOf(r.unitsScaled, r.unitDecimals, nav) : null))
  return estimate == null ? null : { value: w.money(estimate), sub: w.say('bo.rach.estimate') }
}

/**
 * The units asked (D3 v161 15): « 435,412 », « 435,412, plus 1 demande en montant », or only
 * « plus 1 demande en montant ». A request by amount stores its estimated units, which the total
 * leaves out: they are known at the execution. `words`, « 435,412 parts ».
 */
export function unitsAskedText(
  lines: Pick<RunLine, 'request'>[],
  decimals: number,
  w: Words,
  words = false,
) {
  const inUnits = lines.filter((l) => l.request.kind !== 'amount')
  const scaled = inUnits.reduce((sum, l) => sum + (l.request.unitsScaled ?? 0), 0)
  const units = words ? unitsWords(scaled, decimals, w) : unitsText(scaled, decimals, w)
  const byAmount = lines.length - inUnits.length
  if (byAmount === 0) return units
  const plus = w.say(byAmount === 1 ? 'bo.rach.p.plus.one' : 'bo.rach.p.plus.many', {
    n: byAmount,
  })
  return inUnits.length === 0 ? plus : `${units}, ${plus}`
}

/**
 * « au millième inférieur » (D3 v161 15): how a class turns an amount into units, its fraction
 * and its way (`redemption_rounding`); a class with no way rounds down, as `core` does.
 */
export function roundedText(rounding: Rounding | null, decimals: number, w: Words): string {
  const way = rounding === 'up' || rounding === 'nearest' ? rounding : 'low'
  return w.say(`bo.rach.fraction.${way}.${Math.min(Math.max(decimals, 0), 4)}`)
}

/**
 * « Valeur liquidative du 04/12/2026 d'exemple » (D3 v161 16): the days of the NAVs entered for
 * the demonstration that the listed amounts were executed at, oldest first.
 */
export function exampleNavs(
  items: readonly Pick<FundRequest, 'navDate' | 'navExample'>[],
): string[] {
  return [...new Set(items.flatMap((r) => (r.navExample && r.navDate ? [r.navDate] : [])))].sort()
}
