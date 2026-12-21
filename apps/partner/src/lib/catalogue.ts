import type { Locale, MessageKey } from '@1vest/i18n'
import { pluralForm } from '@1vest/ui'
import type { CatalogueFund, FundClass } from './core'
import { day, money, say, sayMaybe } from './format'
import {
  clockOf,
  every,
  firmClasses,
  firstClass,
  formText,
  isOpen,
  kindsOf,
  navText,
  rateOf,
  subscribable,
  weekdayOf,
} from './fund'

/**
 * PAR-40 « Fonds » (D2 v137): the catalogue as the adviser's firm sees it. The open funds with
 * the classes its distribution agreement opens; the closed ones, those its clients hold first.
 * Only what `core` publishes is written: a line with no published value is not shown.
 */

export type CardFact = { label: string; value: string; risk?: number }

/** One card, as the client component draws it: plain data, its texts already written. */
export type Card = {
  id: string
  name: string
  /** What the search reads: the name and the short name, without accents or case. */
  search: string
  /** « FCPR », « FCPI », « ELTIF », « SLP », for the type filter; both « FCPR » and « ELTIF » for an FCPR approved as an ELTIF. */
  kinds: string[]
  line: string
  /** The fund's asset class (D0 v147): its card's picture and pill. */
  family: CatalogueFund['assetClass']
  badge: { label: string; tone: 'success' | 'plain' }
  description: string | null
  facts: CardFact[]
  asOf: string[]
  why: { text: string; icon: 'lock' | 'person' } | null
  action: { label: string; href: string; primary: boolean }
  open: boolean
  openToFirm: boolean
  held: boolean
}

/** The types the filter offers (D2 v137), in its order. */
export const KINDS = ['FCPR', 'FCPI', 'ELTIF', 'SLP'] as const

/** A text compared without accents or case. */
export const folded = (text: string) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('fr').trim()

/** « Private Equity · FCPR evergreen », « Dette privée · ELTIF ». */
function lineOf(fund: CatalogueFund, locale: Locale) {
  const kind = fund.assetClass ? sayMaybe(`inv.cat.class.${fund.assetClass}`, locale) : null
  return [kind, formText(fund, locale)].filter(Boolean).join(' · ')
}

/** « Chaque jeudi, 12 h », « Période ouverte », « Chaque mois ». */
function subscriptionOf(fund: CatalogueFund, locale: Locale): string | null {
  // A fund `core` takes no order on has no subscription to describe (Midcap Feeder V, D2 v137).
  if (!fund.openForSubscription) return null
  const rule = fund.dealing?.rule ?? fund.dealingCalendar?.rule
  if (rule)
    return say('partner.funds.fact.subscription.rule', locale, {
      weekday: weekdayOf(rule.weekday, locale),
      time: clockOf(rule.time, locale),
    })
  if (fund.fundType !== 'evergreen') return say('partner.funds.fact.subscription.period', locale)
  return every(fund.valuationFrequency, locale)
}

/**
 * The fifth fact (D2 v137): an evergreen fund's redemption with its published cap, else its
 * recommended period; a closed-ended fund's lock-up; else how often it is valued.
 */
function termOf(fund: CatalogueFund, locale: Locale): CardFact | null {
  const { redemption, capBp } = fund.liquidity ?? { redemption: null, capBp: null }
  const rhythm = every(redemption, locale)
  if (fund.fundType === 'evergreen' && rhythm && capBp != null)
    return {
      label: say('partner.funds.fact.redemption', locale),
      value: say('partner.funds.fact.redemption.cap', locale, {
        rhythm,
        rate: rateOf(capBp, locale),
      }),
    }
  if (fund.fundType === 'evergreen' && fund.horizonYears)
    return {
      label: say('partner.funds.fact.horizon', locale),
      value: say('inv.fact.horizon.value', locale, { n: fund.horizonYears }),
    }
  if (fund.fundType !== 'evergreen' && fund.lockUpYears)
    return {
      label: say('partner.funds.fact.lockup', locale),
      value: say('inv.fact.horizon.value', locale, { n: fund.lockUpYears }),
    }
  const valued = every(fund.valuationFrequency, locale)
  return valued ? { label: say('partner.funds.fact.valuation', locale), value: valued } : null
}

const riskFact = (fund: CatalogueFund, locale: Locale): CardFact | null =>
  fund.riskIndicator != null
    ? { label: say('partner.funds.fact.risk', locale), value: '', risk: fund.riskIndicator }
    : null

/** « Part A : 158,51 € au 13/11/2026. » */
const navLine = (cls: FundClass | null, locale: Locale) =>
  cls?.nav
    ? say('partner.funds.nav', locale, {
        code: cls.code,
        value: navText(cls.nav, cls.currency, locale),
        date: day(cls.nav.date, locale),
      })
    : null

/** A card of the catalogue: an open fund's terms, or a closed fund's last value. */
export function cardOf(fund: CatalogueFund, locale: Locale): Card {
  const open = isOpen(fund)
  const toFirm = subscribable(fund)
  const cls = firstClass(fund)
  const held = Boolean(fund.heldByClients)
  const base = {
    id: fund.id,
    name: fund.name,
    search: folded(`${fund.name} ${fund.shortName ?? ''}`),
    kinds: kindsOf(fund),
    line: lineOf(fund, locale),
    family: fund.assetClass,
    description: fund.texts?.card?.[locale] ?? null,
    open,
    openToFirm: toFirm,
    held,
  }
  const see = { label: say('partner.funds.see', locale), href: `/fonds/${fund.id}`, primary: false }
  if (!open) {
    const facts: (CardFact | null)[] = [
      cls?.nav
        ? {
            label: say('partner.funds.fact.nav', locale, { code: cls.code }),
            value: navText(cls.nav, cls.currency, locale),
          }
        : null,
      cls?.nav
        ? { label: say('partner.funds.fact.nav.date', locale), value: day(cls.nav.date, locale) }
        : null,
      riskFact(fund, locale),
    ]
    return {
      ...base,
      badge: {
        label:
          (fund.status !== 'open' && fund.status !== 'closed'
            ? (sayMaybe(`partner.funds.status.${fund.status}`, locale) ??
              sayMaybe(`inv.fund.status.${fund.status}`, locale))
            : null) ?? say('partner.funds.card.closed', locale),
        tone: 'plain',
      },
      facts: facts.filter((f): f is CardFact => f !== null),
      asOf: [],
      why: held ? { text: say('partner.funds.why.held', locale), icon: 'person' } : null,
      action: see,
    }
  }
  const codes = firmClasses(fund).map((c) => c.code)
  const subscription = subscriptionOf(fund, locale)
  const facts: (CardFact | null)[] = [
    {
      label: say('partner.funds.fact.classes', locale),
      value: codes.length > 0 ? codes.join(', ') : say('partner.funds.fact.classes.none', locale),
    },
    cls?.minimumAmount != null
      ? {
          label: say('partner.funds.fact.min', locale),
          value: money(cls.minimumAmount, locale, 0, cls.currency),
        }
      : null,
    cls?.entryFeeCapBp != null
      ? {
          label: say('partner.funds.fact.entry', locale),
          value: say('inv.fp.fee.atmost', locale, { rate: rateOf(cls.entryFeeCapBp, locale) }),
        }
      : null,
    subscription
      ? { label: say('partner.funds.fact.subscription', locale), value: subscription }
      : null,
    termOf(fund, locale),
    riskFact(fund, locale),
  ]
  const dealing = fund.dealing
  const asOf = toFirm
    ? [
        dealing
          ? say('partner.funds.next', locale, {
              date: `${weekdayOf(dealing.rule.weekday, locale)} ${day(dealing.dealingDate, locale)}`,
              time: clockOf(dealing.rule.time, locale),
            })
          : null,
        navLine(cls, locale),
      ].filter((l): l is string => l !== null)
    : []
  return {
    ...base,
    badge: toFirm
      ? { label: say('partner.funds.card.open', locale), tone: 'success' }
      : { label: say('partner.fund.notfirm', locale), tone: 'plain' },
    facts: facts.filter((f): f is CardFact => f !== null),
    asOf,
    why: toFirm ? null : { text: say('partner.funds.why.agreement', locale), icon: 'lock' },
    action:
      toFirm && cls
        ? {
            label: say('partner.client.new_subscription', locale),
            href: `/souscriptions/nouvelle?part=${cls.id}`,
            primary: true,
          }
        : see,
  }
}

/**
 * The catalogue's two lists: the open funds in `core`'s order (D1's rank, then the name), the
 * firm's first; the closed ones, those its clients hold first. A fund with no class the firm
 * sees (one for institutional investors only) is not the firm's to see.
 */
export function catalogueOf(funds: CatalogueFund[], locale: Locale) {
  const cards = funds.filter((f) => f.shareClasses.length > 0).map((f) => cardOf(f, locale))
  const open = cards.filter((c) => c.open)
  const firmFirst = [...open.filter((c) => c.openToFirm), ...open.filter((c) => !c.openToFirm)]
  const closed = cards.filter((c) => !c.open)
  return {
    open: firmFirst,
    closed: [...closed.filter((c) => c.held), ...closed.filter((c) => !c.held)],
  }
}

/** « 6 fonds, dont 4 ouverts à votre cabinet ». */
export function openCount(cards: Card[], locale: Locale) {
  const firm = cards.filter((c) => c.openToFirm).length
  const form = firm === 0 ? 'none' : pluralForm(firm, locale)
  return say(`partner.funds.open.count.${form}` as MessageKey, locale, {
    total: cards.length,
    count: firm,
  })
}

/** « 33 fonds, dont 5 détenus par vos clients » and the rest of the sentence (`count`, `first`). */
export function closedCount(cards: Card[], which: 'count' | 'first', locale: Locale) {
  const held = cards.filter((c) => c.held).length
  const form = held === 0 ? 'none' : pluralForm(held, locale)
  return say(`partner.funds.closed.${which}.${form}` as MessageKey, locale, {
    total: cards.length,
    count: held,
  })
}
