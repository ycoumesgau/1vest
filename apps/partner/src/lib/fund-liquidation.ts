import type { Locale, MessageKey } from '@1vest/i18n'
import { formatNumber, formatPercent } from '@1vest/ui'
import type { FundClientLine, FundDetail } from './core'
import { counted, day, money, say } from './format'
import { firstClass, navText } from './fund'

/**
 * PAR-41 on a fund in liquidation or liquidated (D2 v139): « Où en est la liquidation », the
 * firm's clients and what they already received, from what the fund's half-year report prints
 * (`fund.liquidation`) and the class's published nominal and NAV. A value not published is not
 * shown (rule 9).
 */

export type Line = { label: string; value: string }
type Liquidation = NonNullable<FundDetail['liquidation']>

/** The page the fund's status chooses (D2 v139, « Rule for the build »). */
export const liquidationStage = (fund: Pick<FundDetail, 'status'>) =>
  fund.status === 'liquidation' ? 'liquidation' : fund.status === 'liquidated' ? 'done' : null

/** « 19,5 millions d'euros »: an estimate in millions, to one decimal, as the reports print it. */
export const millions = (cents: number, locale: Locale) =>
  say('partner.liq.millions', locale, { n: formatNumber(cents / 100_000_000, locale, 1) })

/** « +7,5 % »: a change in basis points, signed. */
export const changeOf = (bp: number, locale: Locale) =>
  formatPercent(bp / 100, { locale, decimals: 1, signed: true })

/**
 * The sentences under « Où en est la liquidation »: the liquidation's date, then the AMF's
 * approval, always in that order whichever came first (D2 v143), then what the fund does. A
 * report that prints no liquidation date gives no date sentence.
 */
export function sinceOf(l: Liquidation, locale: Locale) {
  const selling = say('partner.liq.selling', locale)
  if (l.since == null || l.regulatorApprovedOn == null) return selling
  const dates = say('partner.liq.since', locale, {
    since: day(l.since, locale),
    approved: day(l.regulatorApprovedOn, locale),
  })
  return `${dates} ${selling}`
}

const paidOf = (l: Liquidation, currency: string, locale: Locale) =>
  say(l.paidGross ? 'partner.liq.paid.gross' : 'partner.liq.paid.net', locale, {
    amount: money(l.paidPerUnit, locale, 2, currency),
  })

/**
 * The lines of « Où en est la liquidation »: left to sell, paid back per unit (and its share of
 * the unit's original value, when published), the original value, the net assets. On a phone the
 * unit's value leads them (state 3).
 */
export function whereLines(fund: FundDetail, locale: Locale, phone = false): Line[] {
  const l = fund.liquidation
  if (!l) return []
  const cls = firstClass(fund)
  const currency = cls?.currency ?? 'EUR'
  const nominal = cls?.nominal ?? null
  const times = l.payments >= 1 && l.payments <= 5 ? l.payments : null
  const paid = [
    paidOf(l, currency, locale),
    times ? say(`partner.liq.paid.times.${times}` as MessageKey, locale) : null,
    nominal
      ? say('partner.liq.paid.share', locale, {
          rate: formatPercent((l.paidPerUnit / nominal) * 100, {
            locale,
            decimals: l.paidPerUnit % (nominal / 100) === 0 ? 0 : 1,
          }),
        })
      : null,
  ]
    .filter((p): p is string => p !== null)
    .join(', ')
  const lines: (Line | null)[] = [
    phone && cls?.nav
      ? {
          label: say('partner.liq.nav', locale, { code: cls.code }),
          value: say('partner.liq.nav.value', locale, {
            nav: navText(cls.nav, currency, locale),
            date: day(cls.nav.date, locale),
            change: changeOf(l.returnSinceOriginBp, locale),
          }),
        }
      : null,
    {
      label: say('partner.liq.left', locale),
      value: counted('partner.liq.left', l.companiesLeft, locale, {
        value: millions(l.estimatedValue, locale),
      }),
    },
    { label: say('partner.liq.paid', locale), value: paid },
    nominal
      ? { label: say('partner.liq.nominal', locale), value: money(nominal, locale, 2, currency) }
      : null,
    { label: say('partner.liq.assets', locale), value: money(l.netAssets, locale, 2, currency) },
  ]
  return lines.filter((x): x is Line => x !== null)
}

/** What a client line already received: its units × the amount paid per unit, in cents. */
export const receivedOf = (line: FundClientLine, l: Liquidation) =>
  Math.round((line.unitsScaled * l.paidPerUnit) / 10 ** line.unitDecimals)

/** « Déjà reçu » of the firm's clients: the sum of their lines, gross when the report says so. */
export function receivedLine(fund: FundDetail, locale: Locale): Line | null {
  const l = fund.liquidation
  const lines = fund.clients?.lines ?? []
  if (!l || lines.length === 0) return null
  const total = lines.reduce((n, x) => n + receivedOf(x, l), 0)
  const amount = money(total, locale, 2, lines[0]?.currency)
  return {
    label: say('partner.liq.received', locale),
    value: l.paidGross ? say('partner.liq.received.gross', locale, { amount }) : amount,
  }
}

/**
 * The table's caption note on a fund in liquidation: the class's value as D2 v139 writes it (no
 * « émises »: every unit here is issued), then the amount per unit; `note` stands for several
 * classes.
 */
export function receivedNote(fund: FundDetail, note: string, locale: Locale) {
  const l = fund.liquidation
  if (!l) return note
  const cls = firstClass(fund)
  const codes = new Set((fund.clients?.lines ?? []).map((x) => x.code))
  const one = codes.size === 1 && cls?.nav && codes.has(cls.code)
  const head =
    one && cls?.nav
      ? say('partner.liq.table.class', locale, {
          code: cls.code,
          nav: navText(cls.nav, cls.currency, locale),
          date: day(cls.nav.date, locale),
        })
      : note
  const per = say(l.paidGross ? 'partner.liq.table.note' : 'partner.liq.table.note.net', locale, {
    amount: money(l.paidPerUnit, locale, 2, cls?.currency),
  })
  return `${head} ${per}`
}

/** The table's footnote: whose clients, then the amounts paid, gross or net as the report says. */
export const receivedFoot = (footnote: string, alone: boolean, gross: boolean, locale: Locale) =>
  `${alone ? say('partner.liq.table.mine', locale) : footnote} ${say(gross ? 'partner.liq.table.foot' : 'partner.liq.table.foot.net', locale)}`

/** The cell and the total of « Déjà reçu ». */
export const receivedCell = (line: FundClientLine, fund: FundDetail, locale: Locale) =>
  fund.liquidation ? money(receivedOf(line, fund.liquidation), locale, 2, line.currency) : ''
