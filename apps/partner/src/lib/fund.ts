import type { Locale, MessageKey } from '@1vest/i18n'
import { formatDate, formatPercent } from '@1vest/ui'
import type { FundClass, FundDetail, FundDocument, FundFacts, Nav, ShareClass } from './core'
import { day, money, say, sayMaybe } from './format'

/**
 * PAR-41 « Fiche fonds » (D2 v136): what the adviser's page says of a fund, only as `core`
 * publishes it (rule 9, the owner's rule of 30/11): a line with no published value is not shown,
 * never filled with an example.
 */

export type Klass = FundDetail['shareClasses'][number]
export type Fact = { label: string; value: string; sub?: string; risk?: number }

const tag = (locale: Locale) => (locale === 'en' ? 'en-GB' : 'fr-FR')

/** A rate in basis points as the documents write it: « 4 % », « 1,80 % ». */
export const rateOf = (bp: number, locale: Locale) =>
  formatPercent(bp / 100, { locale, decimals: bp % 100 === 0 ? 0 : 2 })

/** A fund as the helpers read it: its facts and the classes the firm sees. */
type Facts<C extends FundClass = FundClass> = FundFacts & { shareClasses: C[] }

/**
 * The classes open to the firm: those an adviser's order takes (`retailJourneys`), that its
 * distribution agreement covers (`openToFirm`, D2 v137). Without the flag, none.
 */
export const firmClasses = <C extends Pick<ShareClass, 'retailJourneys' | 'openToFirm'>>(fund: {
  shareClasses: C[]
}) => fund.shareClasses.filter((c) => c.retailJourneys && c.openToFirm === true)

/**
 * The class the page speaks of (« Part A »): the first one open to the firm, else the first
 * retail one, for a fund the firm cannot sell.
 */
export const firstClass = <C extends FundClass>(fund: Facts<C>): C | null =>
  firmClasses(fund)[0] ?? fund.shareClasses.find((c) => c.retailJourneys) ?? null

/**
 * The fund is open to subscription as published (« Souscription ouverte »), with a retail class:
 * D2 v137 lists 1vest Midcap Feeder Fund V there, though no firm may sell it.
 */
export const isOpen = (fund: Facts) =>
  fund.status === 'open' && fund.shareClasses.some((c) => c.retailJourneys)

/**
 * The fund's subscription period is over and its units live on: D2 v138 draws PAR-41 for such a
 * fund (« Souscription fermée », VFO 3); in pre-liquidation too, where the units still follow the
 * published values. A fund in liquidation or liquidated is not drawn.
 */
export const subscriptionEnded = (fund: Pick<FundFacts, 'status'>) =>
  fund.status === 'closed' || fund.status === 'pre_liquidation'

/** The fund takes an adviser's order: `core` takes orders on it, and a class is open to the firm. */
export const subscribable = (fund: Facts) =>
  isOpen(fund) && fund.openForSubscription && firmClasses(fund).length > 0

/** The French legal form in short (« FCPR », « FCPI », « FIP », « SLP »), or none. */
function frenchForm(fund: Pick<FundFacts, 'legalForm'>): string | null {
  const legal = fund.legalForm.toUpperCase()
  for (const form of ['FCPR', 'FCPI', 'FIP']) if (legal.startsWith(form)) return form
  if (/\bSLP\b/.test(legal)) return 'SLP'
  return null
}

/**
 * « FCPR », « FCPI », « SLP », else « ELTIF » for an ELTIF with no French form; null for a form D2
 * writes as published. An FCPR approved as an ELTIF is first an FCPR (its legal nature).
 */
export function shortForm(fund: FundFacts): string | null {
  return frenchForm(fund) ?? (fund.isEltif ? 'ELTIF' : null)
}

/**
 * The types the filter finds a fund under (D2 v169 `PAR-40-formes`): its French form, then
 * « ELTIF » for an ELTIF, so that an FCPR approved as an ELTIF is under both, counted once.
 */
export function kindsOf(fund: FundFacts): string[] {
  const french = frenchForm(fund)
  return [...(french ? [french] : []), ...(fund.isEltif ? ['ELTIF'] : [])]
}

/**
 * Under « Forme », an FCPR approved as an ELTIF says since when (D2 v169, D1 v254); nothing when
 * `core` has no date of approval, or for an ELTIF with no French form.
 */
export function eltifMarkOf(fund: FundFacts, locale: Locale): string | undefined {
  if (!fund.isEltif || !fund.eltifSince || frenchForm(fund) !== 'FCPR') return undefined
  return say('partner.fund.form.eltif.fcpr', locale, { date: day(fund.eltifSince, locale) })
}

/** The form: « FCPR evergreen », « ELTIF », « FCPR · ELTIF », « evergreen », else as published. */
export function formText(fund: FundFacts, locale: Locale) {
  if (fund.isEltif) return kindsOf(fund).join('\u00a0· ')
  const form = shortForm(fund)
  if (fund.fundType === 'evergreen')
    return form && form !== 'SLP'
      ? say('partner.fund.evergreen', locale, { form })
      : say('inv.fund.evergreen', locale)
  return fund.legalForm
}

/**
 * The line under the title: « Fonds commun de placement à risques géré par 1vest Asset
 * Management. Part A, code ISIN FR1V63091634. »
 */
export function subLineOf(fund: FundDetail, locale: Locale) {
  const { form, share } = subLinePartsOf(fund, locale)
  return share ? `${form} ${share}` : form
}

/** The line's two sentences: the form and the manager, then the class and its ISIN, if any. */
export function subLinePartsOf(fund: FundDetail, locale: Locale) {
  const short = shortForm(fund)
  const form = (short && sayMaybe(`partner.fund.legal.${short}`, locale)) || fund.legalForm
  const company = fund.managementCompany?.legalName
  const first = company
    ? say('partner.fund.sub', locale, { form, company })
    : say('partner.fund.sub.alone', locale, { form })
  const cls = firstClass(fund)
  return {
    form: first,
    share: cls?.isin
      ? say('partner.fund.sub.class', locale, { code: cls.code, isin: cls.isin })
      : null,
  }
}

/** « 12 h », « 12 h 30 » in French; « 12:00 » in English. */
export function clockOf(time: string, locale: Locale) {
  const [h = '0', m = '00'] = time.split(':')
  if (locale === 'en') return `${h.padStart(2, '0')}:${m}`
  return m === '00' ? `${Number(h)} h` : `${Number(h)} h ${m}`
}

/** The weekday of an ISO weekday number (1 Monday … 7 Sunday), lower case as in a sentence. */
export function weekdayOf(n: number, locale: Locale) {
  // 2024-01-01 is a Monday.
  const date = new Date(Date.UTC(2024, 0, n))
  return new Intl.DateTimeFormat(tag(locale), { weekday: 'long', timeZone: 'UTC' }).format(date)
}

/** The next dealing dates, a week apart from the next one `core` computed: three by default. */
export function nextDates(dealingDate: string, count = 3) {
  const first = new Date(dealingDate).getTime()
  return Array.from({ length: count }, (_, i) => new Date(first + i * 7 * 86_400_000).toISOString())
}

/** « A, B et C ». */
const listOf = (items: string[], locale: Locale) =>
  items.length < 2
    ? (items[0] ?? '')
    : say('inv.fp.and', locale, { list: items.slice(0, -1).join(', '), last: items.at(-1) ?? '' })

/** « 26/11, 03/12 et 10/12/2026 »: the year once, on the last date, when it is the same. */
export function datesText(dates: string[], locale: Locale) {
  const full = dates.map((d) => formatDate(d, locale))
  const year = (s: string) => s.slice(-4)
  const last = full.at(-1) ?? ''
  return listOf(
    full.map((d, i) => (i < full.length - 1 && year(d) === year(last) ? d.slice(0, -5) : d)),
    locale,
  )
}

export type Term = { label: string; value: string; key: string }

/** « Conditions pour votre cabinet »: the classes, the entry fee, the calendar, payment, units. */
export function termsOf(fund: FundDetail, locale: Locale): Term[] {
  // A fund that takes no order: no terms for the firm (D2 v138 draws the closed fund apart).
  if (!isOpen(fund) || !fund.openForSubscription) return []
  const classes = firmClasses(fund)
  const cls = classes[0]
  const terms: Term[] = []
  if (classes.length > 0)
    terms.push({
      key: 'classes',
      label: say('partner.fund.terms.classes', locale),
      value: classes
        .map((c) =>
          [say('partner.fund.terms.class', locale, { code: c.code }), c.isin]
            .filter(Boolean)
            .join(' · '),
        )
        // One class a line (`par-fund__terms` keeps the breaks).
        .join('\n'),
    })
  if (cls?.entryFeeCapBp != null)
    terms.push({
      key: 'entry',
      label: say('partner.fund.terms.entry', locale),
      value: say('partner.fund.terms.entry.value', locale, {
        rate: rateOf(cls.entryFeeCapBp, locale),
      }),
    })
  const calendar = calendarOf(fund, locale)
  if (calendar)
    terms.push({
      key: 'calendar',
      label: say('partner.fund.terms.calendar', locale),
      value: calendar,
    })
  if (subscribable(fund)) {
    terms.push({
      key: 'payment',
      label: say('partner.fund.terms.payment', locale),
      value: say('partner.fund.terms.payment.value', locale),
    })
    terms.push({
      key: 'units',
      label: say('partner.fund.terms.units', locale),
      value: say('partner.fund.terms.units.value', locale),
    })
  }
  return terms
}

/**
 * « Centralisation chaque jeudi à 12 h, heure de Paris. Prochaines dates : 26/11, 03/12 et
 * 10/12/2026 »: the rule, then the next dates from `core`'s next dealing, a week apart.
 */
export function calendarOf(fund: FundDetail, locale: Locale): string | null {
  const dealing = fund.dealing
  const rule = dealing?.rule ?? fund.dealingCalendar?.rule
  if (!rule) return null
  const sentence = say(
    rule.timeZone === 'Europe/Paris'
      ? 'partner.fund.terms.calendar.rule.paris'
      : 'partner.fund.terms.calendar.rule',
    locale,
    { weekday: weekdayOf(rule.weekday, locale), time: clockOf(rule.time, locale) },
  )
  if (!dealing) return sentence
  const dates = say('partner.fund.terms.calendar.next', locale, {
    dates: datesText(nextDates(dealing.dealingDate), locale),
  })
  return `${sentence}. ${dates}`
}

const REDEMPTIONS = ['weekly', 'fortnightly', 'monthly', 'quarterly', 'half_yearly']

/** « 158,51 € »: a unit value always with its cents. */
export const navText = (nav: Nav, currency: string, locale: Locale) =>
  money(Math.round(Number(nav.value) * 100), locale, 2, currency)

/** The « Forme » fact, with its ELTIF mark when there is one. */
function formFact(fund: FundFacts, locale: Locale): Fact {
  const sub = eltifMarkOf(fund, locale)
  return {
    label: say('partner.fund.fact.form', locale),
    value: formText(fund, locale),
    ...(sub ? { sub } : {}),
  }
}

/**
 * « Chiffres clés » of the first class: unit value, minimum, entry fee, dealing, form, liquidity,
 * recommended period, risk. A fund whose units are locked up says so in place of a redemption.
 */
export function factsOf(fund: FundDetail, locale: Locale): Fact[] {
  const cls = firstClass(fund)
  // A fund closed to subscription (D2 v138): its value, form, valuation and risk; no minimum,
  // entry fee, centralisation nor holding period, which only serve an order.
  if (!isOpen(fund)) {
    const valued = every(fund.valuationFrequency, locale)
    return [
      navFact(cls, locale),
      formFact(fund, locale),
      valued ? { label: say('partner.funds.fact.valuation', locale), value: valued } : null,
      riskFact(fund, locale),
    ].filter((f): f is Fact => f !== null)
  }
  const facts: (Fact | null)[] = [
    navFact(cls, locale),
    cls?.minimumAmount != null
      ? {
          label: say('partner.fund.fact.min', locale),
          value: money(cls.minimumAmount, locale, 0, cls.currency),
          sub: say('partner.fund.fact.class', locale, { code: cls.code }),
        }
      : null,
    cls?.entryFeeCapBp != null
      ? {
          label: say('inv.fact.entry', locale),
          value: say('inv.fp.fee.atmost', locale, { rate: rateOf(cls.entryFeeCapBp, locale) }),
        }
      : null,
    dealingFact(fund, locale),
    formFact(fund, locale),
    liquidityFact(fund, locale),
    fund.horizonYears
      ? {
          label: say('inv.fact.horizon', locale),
          value: say('inv.fact.horizon.value', locale, { n: fund.horizonYears }),
          sub: say('inv.fact.horizon.sub', locale),
        }
      : null,
    riskFact(fund, locale),
  ]
  return facts.filter((f): f is Fact => f !== null)
}

const navFact = (cls: Klass | null, locale: Locale): Fact | null =>
  cls?.nav
    ? {
        label: say('partner.fund.fact.nav', locale),
        value: navText(cls.nav, cls.currency, locale),
        sub: say('inv.fp.nav.at', locale, { date: day(cls.nav.date, locale) }),
      }
    : null

const riskFact = (fund: FundDetail, locale: Locale): Fact | null =>
  fund.riskIndicator != null
    ? {
        label: say('inv.fact.risk', locale),
        value: '',
        risk: fund.riskIndicator,
        sub: say('partner.fund.fact.risk.sub', locale),
      }
    : null

const RHYTHMS = ['weekly', 'fortnightly', 'monthly', 'quarterly', 'half_yearly', 'yearly']
/** « Chaque mois », « Deux fois par mois »: a published rhythm, or null. */
export const every = (rhythm: string | null, locale: Locale) =>
  rhythm && RHYTHMS.includes(rhythm)
    ? say(`partner.funds.every.${rhythm}` as MessageKey, locale)
    : null

/** « Chaque jeudi », « à 12 h, heure de Paris »; « Chaque mois » for a fund valued monthly. */
function dealingFact(fund: FundDetail, locale: Locale): Fact | null {
  // A fund that takes no order has no subscription to centralise.
  if (!isOpen(fund) || !fund.openForSubscription) return null
  const label = say('partner.fund.fact.dealing', locale)
  const rule = fund.dealing?.rule ?? fund.dealingCalendar?.rule
  if (rule)
    return {
      label,
      value: say('partner.fund.fact.dealing.value', locale, {
        weekday: weekdayOf(rule.weekday, locale),
      }),
      sub: say(
        rule.timeZone === 'Europe/Paris'
          ? 'inv.pos.fact.dealing.sub.paris'
          : 'inv.pos.fact.dealing.sub',
        locale,
        { time: clockOf(rule.time, locale) },
      ),
    }
  if (fund.valuationFrequency === 'monthly')
    return { label, value: say('inv.fp.dealing.monthly', locale) }
  if (fund.valuationFrequency === 'quarterly')
    return { label, value: say('inv.fp.dealing.quarterly', locale) }
  return null
}

/** « Rachat chaque mois », « dans la limite de 5 % de l'actif net par trimestre, sans garantie ». */
function liquidityFact(fund: FundDetail, locale: Locale): Fact | null {
  const redemption = fund.liquidity?.redemption
  if (redemption && REDEMPTIONS.includes(redemption)) {
    const cap = fund.liquidity.capBp
    return {
      label: say('inv.fp.liquidity', locale),
      value: say(`inv.fp.liquidity.${redemption}` as MessageKey, locale),
      sub:
        cap != null
          ? say('partner.fund.fact.liquidity.cap', locale, { rate: rateOf(cap, locale) })
          : say('partner.fund.fact.liquidity.free', locale),
    }
  }
  if (fund.lockUpYears)
    return {
      label: say('inv.fp.lockup', locale),
      value: say('inv.fact.horizon.value', locale, { n: fund.lockUpYears }),
    }
  return null
}

export type FeeRow = { name: string; rate: string; base: string }

const KINDS = ['entry', 'management', 'operating', 'performance', 'exit']
const BASES = [
  'amount_subscribed',
  'net_assets',
  'net_asset_increase',
  'performance_above_hurdle',
  'amount_redeemed',
]

/**
 * The fees of the class as published (#238): an example fee is never shown. Without the list,
 * the entry fee alone, which `core` has always published.
 */
export function feeRowsOf(cls: Klass, locale: Locale): FeeRow[] {
  const fees = cls.fees ?? []
  if (fees.length === 0) {
    if (cls.entryFeeCapBp == null) return []
    return [
      {
        name: say('inv.fp.fee.entry', locale),
        rate: say('inv.fp.fee.atmost', locale, { rate: rateOf(cls.entryFeeCapBp, locale) }),
        base: say('inv.fp.basis.amount_subscribed', locale),
      },
    ]
  }
  return (
    fees
      // A fee the page cannot name is left out, never shown half empty (rule 9).
      .filter((fee) => !fee.example && KINDS.includes(fee.kind) && BASES.includes(fee.basis))
      .map((fee) => {
        const rate = rateOf(fee.rateBp, locale)
        return {
          name: say(`inv.fp.fee.${fee.kind}` as MessageKey, locale),
          rate:
            fee.rateBp === 0
              ? say('inv.fp.fee.none', locale)
              : fee.kind === 'entry' || fee.kind === 'exit'
                ? say('inv.fp.fee.atmost', locale, { rate })
                : // A performance fee is a share of the yearly rise its base names, not « par an ».
                  fee.perYear && fee.kind !== 'performance'
                  ? say('inv.fp.fee.peryear', locale, { rate })
                  : rate,
          base: say(`inv.fp.basis.${fee.basis}` as MessageKey, locale, {
            rate: fee.hurdleBp != null ? rateOf(fee.hurdleBp, locale) : '',
          }),
        }
      })
  )
}

/** « février 2026 »: the month of an edition, as a caption says it. */
export const monthOf = (at: string, locale: Locale) =>
  new Intl.DateTimeFormat(tag(locale), {
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Paris',
  }).format(new Date(at))

/** « 02/2026 », in Paris. */
const monthNumber = (at: string) => {
  const [year, month] = day(at, 'fr').split('/').reverse()
  return `${month}/${year}`
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** The key information document of a class: its own, else the fund's. */
const kidOf = (fund: FundDetail, cls: Klass) =>
  fund.documents.find((d) => d.category === 'kid' && d.shareClassId === cls.id) ??
  fund.documents.find((d) => d.category === 'kid' && !d.shareClassId)

/** The caption of the fee table, dated by the key information document. */
export function feeNoteOf(fund: FundDetail, cls: Klass, locale: Locale) {
  // The fees' own source when it is a key information document; a rule book never dates it.
  const kid =
    fund.documents.find(
      (d) => d.category === 'kid' && cls.fees?.some((f) => f.documentId === d.id),
    ) ?? kidOf(fund, cls)
  return kid?.publishedAt
    ? say('inv.fp.fees.note', locale, { month: monthOf(kid.publishedAt, locale) })
    : say('inv.fp.fees.note.undated', locale)
}

export type DocLine = {
  id: string
  title: string
  meta: string
  type: string
  /** The day `core` published it, and whether the caller opened it (PAR-50's « Nouveau »). */
  publishedAt?: string | null
  openedByMe?: boolean
}

/** D2 PAR-41: the sales kit is the brochure and the key information documents. */
const KIT = ['brochure', 'kid']
/** The regulatory documents in D2's order, newest first within a kind. */
const ORDER = [
  'regulation',
  'periodic_report',
  'annual_report',
  'prospectus',
  'sfdr',
  'brochure',
  'kid',
]
const rankOf = (d: FundDocument) => {
  const i = ORDER.indexOf(d.category)
  return i === -1 ? ORDER.length : i
}

const TYPE: Record<string, string> = {
  'application/pdf': 'PDF',
  'image/jpeg': 'JPG',
  'image/png': 'PNG',
}

/**
 * The fund's documents of the classes open to the firm, split as D2 draws them: « Documents
 * réglementaires » and « Kit commercial ». A document of a class the firm cannot sell is left out.
 */
export function docsOf(fund: FundDetail, locale: Locale, form: 'page' | 'list' = 'page') {
  // On a closed fund there is no sales kit: its key information document is a regulatory one
  // (D2 v138).
  // (D2 v138); in liquidation, nor (D2 v139).
  const kit = fund.status === 'open' ? KIT : ['brochure']
  const classes = new Map(firmClasses(fund).map((c) => [c.id, c.code]))
  const lines = fund.documents
    .filter((d) => !d.shareClassId || classes.has(d.shareClassId))
    .sort(
      (a, b) =>
        rankOf(a) - rankOf(b) ||
        (b.periodEnd ?? b.publishedAt ?? '').localeCompare(a.periodEnd ?? a.publishedAt ?? ''),
    )
    .map((d) => ({ doc: d, line: lineOf(fund, d, classes, locale, form) }))
  return {
    regulatory: lines.filter((l) => !kit.includes(l.doc.category)).map((l) => l.line),
    kit: lines.filter((l) => kit.includes(l.doc.category)).map((l) => l.line),
  }
}

function lineOf(
  fund: FundDetail,
  d: FundDocument,
  classes: Map<string, string>,
  locale: Locale,
  /** PAR-41's lines (`page`), or PAR-50's (`list`): « Version du 20/10/2026 », « Version 02/2026 ». */
  form: 'page' | 'list' = 'page',
): DocLine {
  const type = TYPE[d.mimeType] ?? 'PDF'
  const line = (title: string, meta: string) => ({
    id: d.id,
    title,
    meta,
    type,
    publishedAt: d.publishedAt,
    openedByMe: d.openedAt != null,
  })
  const dated = d.publishedAt ? day(d.publishedAt, locale) : ''
  switch (d.category) {
    case 'regulation':
      return line(
        say('inv.doc.cat.regulation', locale),
        form === 'list' && dated ? say('partner.docs.version.day', locale, { date: dated }) : dated,
      )
    case 'periodic_report': {
      const at = d.periodEnd ?? d.publishedAt
      return line(
        say('inv.fp.doc.periodic', locale),
        at ? say('partner.fund.doc.periodic.meta', locale, { date: day(at, locale) }) : '',
      )
    }
    case 'annual_report':
      return d.periodEnd
        ? line(
            `${say('inv.doc.cat.annual_report', locale)} ${d.periodEnd.slice(0, 4)}`,
            say('inv.fp.doc.period', locale, { date: day(d.periodEnd, locale) }),
          )
        : line(say('inv.doc.cat.annual_report', locale), dated)
    case 'prospectus':
      return line(say('inv.fp.doc.prospectus', locale), dated)
    case 'sfdr':
      return line(
        say('partner.fund.doc.sfdr', locale),
        fund.sfdrArticle
          ? say('partner.fund.doc.sfdr.meta', locale, { n: fund.sfdrArticle })
          : dated,
      )
    case 'brochure':
      return line(
        say('partner.fund.doc.brochure', locale),
        say('partner.fund.doc.brochure.meta', locale),
      )
    case 'kid': {
      const code = d.shareClassId ? classes.get(d.shareClassId) : undefined
      return line(
        code ? say('inv.kid.class', locale, { code }) : say('inv.doc.cat.kid', locale),
        !d.publishedAt
          ? ''
          : form === 'list'
            ? say('partner.docs.version.month', locale, { month: monthNumber(d.publishedAt) })
            : capital(monthOf(d.publishedAt, locale)),
      )
    }
    default:
      return line(sayMaybe(`partner.document.category.${d.category}`, locale) ?? d.title, dated)
  }
}

/** The regulation, for « Lire le règlement du fonds »: the newest. */
export const regulationOf = (fund: FundDetail) =>
  [...fund.documents]
    .filter((d) => d.category === 'regulation')
    .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''))[0] ?? null

export type Period = '1y' | '3y' | 'all'

/** The points of a period, counted back from the latest published value. */
export function pointsOf(history: Nav[], period: Period) {
  const sorted = [...history].sort((a, b) => a.date.localeCompare(b.date))
  const last = sorted.at(-1)
  if (!last || period === 'all') return sorted
  const from = new Date(last.date)
  from.setUTCFullYear(from.getUTCFullYear() - (period === '1y' ? 1 : 3))
  const start = from.toISOString().slice(0, 10)
  return sorted.filter((n) => n.date >= start)
}

export type HistoryPeriod = {
  value: string
  label: string
  points: { date: string; value: number }[]
  summary: string
}

/** The periods of the curve that have two values at least: « 1 an », « 3 ans », « Depuis l'origine ». */
export function periodsOf(history: Nav[], currency: string, locale: Locale): HistoryPeriod[] {
  const out: HistoryPeriod[] = []
  for (const period of ['1y', '3y', 'all'] as Period[]) {
    const navs = pointsOf(history, period)
    const first = navs[0]
    const last = navs.at(-1)
    if (navs.length < 2 || !first || !last) continue
    out.push({
      value: period,
      label: say(`inv.fp.period.${period}`, locale),
      points: navs.map((n) => ({ date: n.date, value: Number(n.value) })),
      summary: say('inv.pos.nav.summary', locale, {
        first: navText(first, currency, locale),
        from: day(first.date, locale),
        last: navText(last, currency, locale),
        to: day(last.date, locale),
      }),
    })
  }
  return out
}

/**
 * The video block (D2 PAR-41, its states from the kit): the fund's published video behind a
 * poster of ours, VCE 3's own, else the house variant; « Exemple de démonstration » over the
 * playing video (ADR `2026-11-30-fund-facts.md`). None without a video (state 4: the poster alone).
 */
export function videoOf(fund: FundDetail) {
  const poster =
    fund.code === 'onevest-capital-europe-3'
      ? '/affiches/video-vce3.jpg'
      : '/affiches/video-variante.jpg'
  return fund.video ? { src: fund.video.embedUrl, hostHref: fund.video.url, poster } : { poster }
}
