import type { Locale } from '@1vest/i18n'
import type { FundClientLine, FundDetail } from './core'
import { counted, day, money, say, units } from './format'
import { navText, rateOf } from './fund'

/**
 * PAR-41 on a fund closed to subscription (D2 v138): « Ce fonds pour votre cabinet » and
 * « Positions de vos clients », from the adviser's own clients' lines `core` gives. Values are
 * the published NAVs'; the rate is the firm's agreement's, shown only when it sets one.
 */

export type FirmLine = { label: string; value: string }

/** The classes the clients hold, in the order of their codes, with their units and NAV. */
function classesOf(lines: FundClientLine[]) {
  const byCode = new Map<
    string,
    { code: string; scaled: number; decimals: number; currency: string; nav: FundClientLine['nav'] }
  >()
  for (const l of lines) {
    const c = byCode.get(l.code) ?? {
      code: l.code,
      scaled: 0,
      decimals: l.unitDecimals,
      currency: l.currency,
      nav: l.nav,
    }
    c.scaled += l.unitsScaled
    byCode.set(l.code, c)
  }
  return [...byCode.values()].sort((a, b) => a.code.localeCompare(b.code))
}

/** « Vos clients », « Valeur de leurs parts », « Votre rétrocession »; empty with no client. */
export function firmLinesOf(fund: FundDetail, locale: Locale): FirmLine[] {
  const lines = fund.clients?.lines ?? []
  if (lines.length === 0) return []
  const classes = classesOf(lines)
  const holders = new Set(lines.map((l) => l.holderId)).size
  const held = classes
    .map((c) =>
      say('partner.fund.firm.units', locale, {
        units: units(c.scaled, c.decimals, locale),
        code: c.code,
      }),
    )
    .join(', ')
  const out: FirmLine[] = [
    {
      label: say('partner.fund.firm.clients', locale),
      value: counted('partner.fund.firm.clients', holders, locale, { units: held }),
    },
  ]
  const valued = lines.filter((l) => l.value != null && l.nav)
  if (valued.length > 0) {
    const total = valued.reduce((n, l) => n + (l.value ?? 0), 0)
    const date =
      valued
        .map((l) => l.nav?.date ?? '')
        .sort()
        .at(-1) ?? ''
    out.push({
      label: say('partner.fund.firm.value', locale),
      value: say('partner.fund.firm.value.at', locale, {
        value: money(total, locale, 2, valued[0]?.currency),
        date: day(date, locale),
      }),
    })
  }
  // The rate of the class the clients hold; of several (not drawn), that of the first class, in
  // the order of the codes, whose agreement sets one.
  const rate = classes
    .map((c) => fund.shareClasses.find((k) => k.code === c.code)?.retrocessionBp)
    .find((bp) => bp != null)
  if (rate != null)
    out.push({
      label: say('partner.fund.firm.rate', locale),
      value: say('partner.fund.firm.rate.value', locale, { rate: rateOf(rate, locale) }),
    })
  return out
}

/** The table's caption note, its units header and its total row. */
export function clientsTableOf(fund: FundDetail, locale: Locale) {
  const lines = fund.clients?.lines ?? []
  const classes = classesOf(lines)
  const one = classes.length === 1 ? classes[0] : null
  const note =
    one?.nav != null
      ? say('partner.fund.clients.note', locale, {
          code: one.code,
          nav: navText(one.nav, one.currency, locale),
          date: day(one.nav.date, locale),
        })
      : say('partner.fund.clients.note.many', locale)
  const unitsHeader = one
    ? say('partner.fund.clients.units', locale, { code: one.code })
    : say('partner.fund.clients.units.many', locale)
  const totalUnits = classes
    .map((c) =>
      one
        ? units(c.scaled, c.decimals, locale)
        : say('partner.fund.clients.units.cell', locale, {
            units: units(c.scaled, c.decimals, locale),
            code: c.code,
          }),
    )
    .join(', ')
  const valued = lines.filter((l) => l.value != null)
  const totalValue =
    valued.length > 0
      ? money(
          valued.reduce((n, l) => n + (l.value ?? 0), 0),
          locale,
          2,
          valued[0]?.currency,
        )
      : ''
  const others = fund.clients?.otherAdvisers ?? []
  const names =
    others.length <= 1
      ? (others[0] ?? '')
      : `${others.slice(0, -1).join(', ')}${say('partner.fund.clients.and', locale)}${others.at(-1)}`
  const footnote =
    others.length > 0
      ? say('partner.fund.clients.others', locale, { names })
      : say('partner.fund.clients.alone', locale)
  return { lines, one: one != null, note, unitsHeader, totalUnits, totalValue, footnote }
}
