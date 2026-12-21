import type { MessageKey } from '@1vest/i18n'
import type { PerfRate } from '@1vest/ui'
import type { Figures as KitFigures } from '@/components/portfolio'
import { frenchFormOf } from './catalogue'
import type { Figures, Fund, Nav, Position } from './core'
import type { Texts } from './text'

/** The number of units of a position: `core` keeps them scaled by the class's decimals. */
export const unitsOf = (p: Pick<Position, 'unitsScaled' | 'shareClass'>) =>
  p.unitsScaled / 10 ** p.shareClass.unitDecimals

/** « 331 », a whole number of units without decimals (owner, 27/11), a fraction kept if any. */
export const unitsText = (units: number, x: Texts) =>
  units.toLocaleString(x.l === 'en' ? 'en-GB' : 'fr-FR', { maximumFractionDigits: 3 })

/** A unit value in cents, from `core`'s decimal string. */
export const navCents = (nav: Nav) => Math.round(Number(nav.value) * 100)

/** « 158,51 € »: a unit value always with its cents. */
export const navText = (nav: Nav, currency: string, x: Texts) => x.money(navCents(nav), currency)

const TONES: Record<string, 'success' | 'warning' | undefined> = {
  open: 'success',
  pre_liquidation: 'warning',
  liquidation: 'warning',
}

/** « Ouvert » in green, « Pré-liquidation » in orange, « Fermé » neutral (D1 `Portefeuille`). */
export const fundStatusOf = (status: string, x: Texts) => ({
  label: x.say(`inv.fund.status.${status}` as MessageKey),
  tone: TONES[status],
})

/**
 * The fund's form as its documents give it: « FCPR · ELTIF » for an FCPR approved as an ELTIF
 * (D1 v254: the French legal form, then the European label), else the form as published.
 */
export const legalFormOf = (fund: Pick<Fund, 'legalForm'> & { isEltif?: boolean }) => {
  const french = frenchFormOf(fund)
  return fund.isEltif && french ? `${french}\u00a0· ELTIF` : fund.legalForm
}

/**
 * « FCPR fiscal evergreen », « FCPI »: the fund's form as published, evergreen said; an FCPR
 * approved as an ELTIF « FCPR · ELTIF », as the catalogue writes it (D1 v254, closed funds held).
 */
export const formOf = (
  fund: (Pick<Fund, 'legalForm' | 'fundType'> & { isEltif?: boolean }) | null | undefined,
  x: Texts,
) => {
  if (!fund) return ''
  if (fund.isEltif && frenchFormOf(fund)) return legalFormOf(fund)
  return fund.fundType === 'evergreen'
    ? `${fund.legalForm} ${x.say('inv.fund.evergreen')}`
    : fund.legalForm
}

/**
 * Under a held fund's « Forme », an FCPR approved as an ELTIF says since when, in short (D1 v254,
 * closed funds held: « ELTIF depuis le 02/06/2020 »); nothing without a date read.
 */
export const heldEltifMarkOf = (
  fund: (Pick<Fund, 'legalForm' | 'isEltif'> & { eltifSince?: string | null }) | null | undefined,
  x: Texts,
) =>
  fund?.isEltif && fund.eltifSince && frenchFormOf(fund) === 'FCPR'
    ? x.say('inv.pos.fact.form.eltif', { date: x.day(fund.eltifSince) })
    : undefined

/** The type a held fund counts under in the split by type: its form as its line says it. */
export const splitTypeOf = (fund: Pick<Fund, 'legalForm' | 'isEltif'>) => legalFormOf(fund)

/** The first and last unit-value dates of the positions, sorted (each fund its own day). */
export function navSpan(positions: Pick<Position, 'nav'>[]) {
  const dates = positions
    .map((p) => p.nav?.date)
    .filter((d): d is string => Boolean(d))
    .sort()
  return { from: dates[0] ?? null, to: dates.at(-1) ?? null }
}

/** « part A », inside a line (D1 `Portefeuille`). */
export const partOf = (
  p: Pick<Position, 'shareClass'>,
  x: Texts,
  /** The fund as the catalogue has it: one class only, and the frame names none (D1 `Portefeuille`). */
  fund?: { shareClasses: unknown[] } | null,
) => {
  if (fund && fund.shareClasses.length === 1) return ''
  const label = x.say('inv.order.class', { code: p.shareClass.code })
  return `${label.charAt(0).toLowerCase()}${label.slice(1)}`
}

/**
 * The kit's figures, in euros, from `core`'s in cents. The rate is `core`'s yearly return, « à
 * date » until the fund is liquidated; none yet is « Trop récent pour être calculé ».
 */
export function figuresOf(f: Figures, liquidated = false): KitFigures {
  const rate: PerfRate =
    f.yearlyReturnBp === null ? 'too-recent' : { value: f.yearlyReturnBp / 100, final: liquidated }
  return {
    value: f.value / 100,
    paid: f.paidIn / 100,
    // « Distribué »: distributions and redemptions received (foundations 4.4), as the DPI counts.
    distributed: (f.distributed + f.redeemed) / 100,
    gain: f.gain / 100,
    dpi: f.dpi ?? 0,
    rvpi: f.rvpi ?? 0,
    multiple: f.multiple ?? 0,
    rate,
  }
}

/**
 * What the figures say of the sums received (D1 v272-v273, #739; foundations 4.4): until a
 * redemption is paid, « Distributions reçues » and the gain's usual line; once one is, « Distributions
 * et rachats reçus » (the detailed view keeps « Distribué »), « dont … de rachats » under it, the
 * gain's line and a note that say so. `reports`: the date of the latest distribution the
 * portfolio's figures count (INV-20's « selon les rapports au … »); a position has none.
 */
export function receivedOf(
  f: Pick<Figures, 'redeemed'>,
  currency: string,
  x: Texts,
  reports?: string | null,
) {
  const date = reports ? x.day(reports) : null
  if (f.redeemed <= 0) {
    return {
      label: undefined,
      sub: date ? [x.say('inv.pf.sub.distributed', { date })] : [],
      gain: x.say('inv.pf.sub.gain'),
      note: undefined,
    }
  }
  return {
    label: x.say('inv.pf.recv.label'),
    sub: [
      x.say('inv.pf.recv.redeemed', { amount: x.money(f.redeemed, currency) }),
      ...(date ? [x.say('inv.pf.recv.reports', { date })] : []),
    ],
    gain: x.say('inv.pf.recv.gain'),
    note: { simple: x.say('inv.pf.recv.note'), detailed: x.say('inv.pf.recv.note.detailed') },
  }
}
