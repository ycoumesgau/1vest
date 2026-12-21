import type { MessageKey } from '@1vest/i18n'
import { formOf, frenchFormOf, groupOf, legalOf, lineOf } from './catalogue'
import type { Fund, FundDocument, LocalText, Nav, ShareClass } from './core'
import { clockOf, longDay, weekdayOf } from './dealing'
import { titleOf } from './documents'
import { navText } from './positions'
import type { Texts } from './text'

/**
 * INV-31 « Fiche fonds » (D1 `Fonds`, `FondsConseiller`): what the page says of a fund, only as
 * `core` publishes it (rule 9, and the owner's rule of D1 v185): a line with no published value
 * is not shown, never filled with an example.
 */

export type Fact = {
  label: string
  value: string
  sub?: string
  risk?: number
  /** The lexicon's entry its label is marked with (D1 v141 `Fonds`): once per screen. */
  term?: string
}

/**
 * Why the session cannot start this fund alone, or `subscribe` when it can: through an adviser
 * only (D1 `FondsConseiller`), reserved to other investors, or its period ended.
 */
export type Access = 'subscribe' | 'adviser' | 'reserved' | 'closed'

export function accessOf(fund: Fund): Access {
  const group = groupOf(fund)
  if (group !== 'open') return group
  return fund.adviserOnly ? 'adviser' : 'subscribe'
}

/** A text kept in both languages, or one written once. */
export const local = (text: string | LocalText | null | undefined, x: Texts) =>
  text == null ? '' : typeof text === 'string' ? text : text[x.l]

/** « 1,80 % » as the documents write it: two decimals unless the rate is whole. */
export const rateOf = (bp: number, x: Texts) => x.rate(bp, bp % 100 === 0 ? 0 : 2)

/** The class the page speaks of: the first one open to the session, in the order of the codes. */
export const firstClass = (fund: Fund): ShareClass | null => fund.shareClasses[0] ?? null

/**
 * A class's maximum reached by what she subscribed in the fund (D1 v278 `MinimumBaseEtats`,
 * #1272): only on the « au total dans le fonds » basis, the one `core` counts (`heldOf`).
 */
export const maximumReached = (cls: ShareClass, subscribed: number | null | undefined) =>
  cls.maximumAmount != null &&
  cls.minimumBasis === 'cumulated' &&
  subscribed != null &&
  subscribed >= cls.maximumAmount

/** « 20 000 € »: a minimum in whole euros. */
const minimumOf = (cls: ShareClass, x: Texts) =>
  cls.minimumAmount == null ? null : x.euros(cls.minimumAmount, cls.currency)

/**
 * « FCPR evergreen », « Fonds evergreen », « ELTIF », « FCPR · ELTIF » (D1 v254); a fund with a
 * term in its published form (« FCPR fiscal », « FCPI », « FPS »), as D1 `FondsFerme` and
 * `FondsReserve` write it.
 */
export function formText(fund: Fund, x: Texts) {
  const form = formOf(fund)
  if (fund.isEltif && form) return form
  const evergreen = fund.fundType === 'evergreen'
  if (!evergreen) return legalOf(fund.legalForm, x)
  return form ? `${form} ${x.say('inv.fund.evergreen')}` : x.say('inv.fp.form.evergreen')
}

/**
 * Under « Forme », an FCPR approved as an ELTIF says since when (D1 v254 `FondsFormeEtats`): « Fonds
 * commun de placement à risques, agréé par l'AMF comme ELTIF (…) depuis le 10/04/2025. » Nothing
 * when `core` has no date of approval (Founders Club 2), or for an ELTIF with no French form.
 */
export function eltifMarkOf(fund: Fund, x: Texts): string | undefined {
  if (!fund.isEltif || !fund.eltifSince || frenchFormOf(fund) !== 'FCPR') return undefined
  return x.say('inv.fp.form.eltif.fcpr', { date: x.day(fund.eltifSince) })
}

/** The « Forme » fact, with its ELTIF mark when there is one. */
const formFact = (fund: Fund, x: Texts): Fact => {
  const sub = eltifMarkOf(fund, x)
  return { label: x.say('inv.fp.form'), value: formText(fund, x), ...(sub ? { sub } : {}) }
}

/** The line under the title, the catalogue card's (D1 `Fonds`, `FondsFerme`, `FondsReserve`). */
export const headLineOf = lineOf

/** Foundations 14: a fund whose data is partly simulated says so, as the catalogue does. */
export function simulatedNoteOf(fund: Fund, x: Texts): string | null {
  return fund.simulated ? x.say('inv.cat.simulated', { names: fund.name }) : null
}

/** « Chaque jeudi », « à 12 h, heure de Paris »; « Chaque mois » for a fund valued monthly. */
export function dealingFact(fund: Fund, x: Texts): Fact | null {
  const label = x.say('inv.pos.fact.dealing')
  const term = 'date-de-prise-en-compte'
  const rule = fund.dealingCalendar?.rule
  if (rule)
    return {
      label,
      term,
      value: x.say('inv.pos.fact.dealing.value', { weekday: weekdayOf(rule.weekday, x) }),
      sub: x.say(
        rule.timeZone === 'Europe/Paris'
          ? 'inv.pos.fact.dealing.sub.paris'
          : 'inv.pos.fact.dealing.sub',
        { time: clockOf(rule.time, x) },
      ),
    }
  if (fund.valuationFrequency === 'monthly')
    return { label, term, value: x.say('inv.fp.dealing.monthly') }
  if (fund.valuationFrequency === 'quarterly')
    return { label, term, value: x.say('inv.fp.dealing.quarterly') }
  return null
}

/**
 * The four facts under the lead (D1 `Fonds`): risk, minimum, recommended period, liquidity. A
 * fund whose units are locked up says so in place of a redemption it does not offer.
 */
export function essentialsOf(fund: Fund, x: Texts): Fact[] {
  const facts: Fact[] = []
  const cls = firstClass(fund)
  if (fund.riskIndicator != null)
    facts.push({
      label: x.say('inv.fact.risk'),
      value: '',
      risk: fund.riskIndicator,
      term: 'indicateur-de-risque',
    })
  const min = cls && minimumOf(cls, x)
  if (cls && min)
    facts.push({
      label: x.say('inv.fp.min'),
      value: min,
      sub: x.say('inv.fp.part', { code: cls.code }),
    })
  if (fund.horizonYears)
    facts.push({
      label: x.say('inv.fact.horizon'),
      value: x.say('inv.fact.horizon.value', { n: fund.horizonYears }),
      sub: x.say('inv.fact.horizon.sub'),
    })
  const redemption = fund.liquidity?.redemption
  if (redemption && REDEMPTIONS.includes(redemption))
    facts.push({
      label: x.say('inv.fp.liquidity'),
      value: x.say(`inv.fp.liquidity.${redemption}` as MessageKey),
      sub: x.say('inv.fp.liquidity.sub'),
    })
  else if (fund.lockUpYears)
    facts.push({
      label: x.say('inv.fp.lockup'),
      value: x.say('inv.fact.horizon.value', { n: fund.lockUpYears }),
    })
  return facts
}

/** The unit value of the class, « au 13/11/2026 ». */
const navFact = (cls: ShareClass | null, x: Texts): Fact | null =>
  cls?.nav
    ? {
        label: x.say('inv.fp.nav'),
        term: 'valeur-liquidative',
        value: navText(cls.nav, cls.currency, x),
        sub: x.say('inv.fp.nav.at', { date: x.day(cls.nav.date) }),
      }
    : null

const sfdrFact = (fund: Fund, x: Texts): Fact | null =>
  fund.sfdrArticle
    ? { label: x.say('inv.fp.sfdr'), value: x.say('inv.fp.sfdr.value', { n: fund.sfdrArticle }) }
    : null

/**
 * « Informations clés » of a fund the session may subscribe (D1 `Fonds`), as rows: unit value,
 * entry fee, dealing date, form, ISIN, SFDR.
 */
export function keyRowsOf(fund: Fund, x: Texts): Fact[] {
  const cls = firstClass(fund)
  return [
    navFact(cls, x),
    cls?.entryFeeCapBp != null
      ? {
          label: x.say('inv.fact.entry'),
          value: x.say('inv.fp.fee.atmost', { rate: rateOf(cls.entryFeeCapBp, x) }),
        }
      : null,
    dealingFact(fund, x),
    formFact(fund, x),
    cls?.isin ? { label: x.say('inv.pos.fact.isin'), value: cls.isin } : null,
    sfdrFact(fund, x),
  ].filter((f): f is Fact => f !== null)
}

/**
 * « Informations clés » of a fund subscribed only through an adviser (D1 `FondsConseiller`,
 * `FondsConseillerDirect`), as a grid: minimum, dealing date, form, risk, unit value, ISIN with
 * its class, SFDR.
 */
export function keyFactsOf(fund: Fund, x: Texts): Fact[] {
  const cls = firstClass(fund)
  const min = cls && minimumOf(cls, x)
  return [
    min ? { label: x.say('inv.fp.min'), value: min } : null,
    dealingFact(fund, x),
    formFact(fund, x),
    fund.riskIndicator != null
      ? {
          label: x.say('inv.fact.risk'),
          value: '',
          risk: fund.riskIndicator,
          term: 'indicateur-de-risque',
        }
      : null,
    navFact(cls, x),
    isinFact(cls, x),
    sfdrFact(fund, x),
  ].filter((f): f is Fact => f !== null)
}

const isinFact = (cls: ShareClass | null, x: Texts): Fact | null =>
  cls?.isin
    ? {
        label: x.say('inv.pos.fact.isin'),
        value: cls.isin,
        sub: x.say('inv.fp.part', { code: cls.code }),
      }
    : null

/**
 * The two facts under a closed fund's lead (D1 `FondsFerme`): its risk and its life. It takes no
 * order, so neither a minimum nor a liquidity is said.
 */
export function closedEssentialsOf(fund: Fund, x: Texts): Fact[] {
  const facts: Fact[] = []
  if (fund.riskIndicator != null)
    facts.push({
      label: x.say('inv.fact.risk'),
      value: '',
      risk: fund.riskIndicator,
      term: 'indicateur-de-risque',
    })
  if (fund.horizonYears)
    facts.push({
      label: x.say('inv.fp.life'),
      value: x.say('inv.fact.horizon.value', { n: fund.horizonYears }),
    })
  return facts
}

/**
 * « Informations clés » of a closed fund (D1 `FondsFerme`), as rows: unit value, form, ISIN with
 * its class, SFDR; no entry fee and no dealing date, since it takes no order.
 */
export const closedRowsOf = (fund: Fund, x: Texts): Fact[] =>
  [
    navFact(firstClass(fund), x),
    formFact(fund, x),
    isinFact(firstClass(fund), x),
    sfdrFact(fund, x),
  ].filter((f): f is Fact => f !== null)

/** A legal form in full where D1 writes it so (« Fonds professionnel spécialisé »). */
const LONG_LEGAL: Record<string, 'inv.fp.legal.slp'> = { SLP: 'inv.fp.legal.slp' }

/**
 * What a fund reserved to professional investors shows (D1 `FondsReserve`): only what the
 * register of the Autorité des marchés financiers publishes, its form, strategy, management
 * company, and for whom it is.
 */
export function reservedFactsOf(fund: Fund, x: Texts): Fact[] {
  const legal = LONG_LEGAL[fund.legalForm]
  return [
    legal ? { label: x.say('inv.fp.form'), value: x.say(legal) } : formFact(fund, x),
    fund.assetClass
      ? { label: x.say('inv.fp.strategy'), value: x.say(`inv.cat.class.${fund.assetClass}`) }
      : null,
    fund.managementCompany?.legalName
      ? { label: x.say('inv.fp.reserved.company'), value: fund.managementCompany.legalName }
      : null,
    { label: x.say('inv.fp.reserved.who'), value: x.say('inv.fp.reserved.who.value') },
  ].filter((f): f is Fact => f !== null)
}

/** The year a closed fund stopped taking subscriptions, where `core` has its last day. */
export const closedYearOf = (fund: Fund) =>
  fund.dealingCalendar?.subscriptionEnd?.slice(0, 4) ?? null

/** « C, D, E et L ». */
const listOf = (items: string[], x: Texts) =>
  items.length < 2
    ? (items[0] ?? '')
    : x.say('inv.fp.and', { list: items.slice(0, -1).join(', '), last: items.at(-1) ?? '' })

/** The sentence under « Parts ouvertes pour vous »: the reserved classes by code, else counted. */
export function reservedLine(fund: Fund, x: Texts) {
  const codes = fund.reservedClassCodes ?? []
  if (codes.length > 0)
    return x.say(codes.length === 1 ? 'inv.fp.classes.code' : 'inv.fp.classes.codes', {
      codes: listOf(codes, x),
    })
  if (fund.reservedClasses === 1) return x.say('inv.fp.classes.one')
  if (fund.reservedClasses > 1) return x.say('inv.fp.classes.n', { n: fund.reservedClasses })
  return undefined
}

export type ClassRow = {
  id: string
  part: string
  isin: string
  min: string
  entry: string
  /** « Maximum atteint » in « Pour vous » instead of « Ouverte » (#1272). */
  full: boolean
}

/** One row per class open to the session. */
export const classRowsOf = (fund: Fund, x: Texts): ClassRow[] =>
  fund.shareClasses.map((cls) => ({
    id: cls.id,
    part: x.say('inv.order.class', { code: cls.code }),
    isin: cls.isin ?? '',
    min: minimumOf(cls, x) ?? '',
    full: maximumReached(cls, fund.subscribedInFund),
    entry:
      cls.entryFeeCapBp != null
        ? x.say('inv.fp.fee.atmost', { rate: rateOf(cls.entryFeeCapBp, x) })
        : '',
  }))

export type FeeRow = { name: string; rate: string; base: string }

/**
 * The fees of the class as published (#238): an example fee is never shown (D1 v185). Without
 * the list, the entry fee alone, which `core` has always published.
 */
/** The fee kinds, bases and redemption rhythms the page has words for (#238's codes). */
const KINDS = ['entry', 'management', 'operating', 'performance', 'exit']
const BASES = [
  'amount_subscribed',
  'net_assets',
  'net_asset_increase',
  'performance_above_hurdle',
  'amount_redeemed',
]
const REDEMPTIONS = ['weekly', 'fortnightly', 'monthly', 'quarterly', 'half_yearly']

export function feeRowsOf(cls: ShareClass, x: Texts): FeeRow[] {
  const fees = cls.fees
  if (!fees) {
    if (cls.entryFeeCapBp == null) return []
    return [
      {
        name: x.say('inv.fp.fee.entry'),
        rate: x.say('inv.fp.fee.atmost', { rate: rateOf(cls.entryFeeCapBp, x) }),
        base: x.say('inv.fp.basis.amount_subscribed'),
      },
    ]
  }
  return (
    fees
      // A fee the page cannot name is left out, never shown half empty (rule 9).
      .filter((fee) => !fee.example && KINDS.includes(fee.kind) && BASES.includes(fee.basis))
      .map((fee) => {
        const rate = rateOf(fee.rateBp, x)
        return {
          name: x.say(`inv.fp.fee.${fee.kind}` as MessageKey),
          rate:
            fee.rateBp === 0
              ? x.say('inv.fp.fee.none')
              : fee.kind === 'entry' || fee.kind === 'exit'
                ? x.say('inv.fp.fee.atmost', { rate })
                : fee.perYear
                  ? x.say('inv.fp.fee.peryear', { rate })
                  : rate,
          base: x.say(`inv.fp.basis.${fee.basis}` as MessageKey, {
            rate: fee.hurdleBp != null ? rateOf(fee.hurdleBp, x) : '',
          }),
        }
      })
  )
}

/** « février 2026 »: the month of an edition, as a caption says it. */
export const monthOf = (at: string, x: Texts) =>
  new Intl.DateTimeFormat(x.l === 'en' ? 'en-GB' : 'fr-FR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Paris',
  }).format(new Date(at))

/** The caption of the fee table, dated by the key information document the fees come from. */
export function feeNoteOf(fund: Fund, cls: ShareClass, x: Texts) {
  const docs = fund.documents ?? []
  const kid =
    docs.find((d) => d.id === cls.feeDocumentId) ??
    docs.find((d) => d.category === 'kid' && d.shareClassId === cls.id) ??
    docs.find((d) => d.category === 'kid' && !d.shareClassId)
  return kid?.publishedAt
    ? x.say('inv.fp.fees.note', { month: monthOf(kid.publishedAt, x) })
    : x.say('inv.fp.fees.note.undated')
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export type DocLine = { id: string; title: string; meta: string }

/**
 * The fund's documents for the session (D1 `Fonds`): the KID of each class open to it and the
 * fund's own, in D1's order, newest first within a kind. The KID by its class and month (« Février 2026 »), a report by its
 * year and the end of its period, the others by their date.
 */
export function docLinesOf(fund: Fund, x: Texts): DocLine[] {
  const classes = new Map(fund.shareClasses.map((c) => [c.id, c.code]))
  return (fund.documents ?? [])
    .filter((d) => !d.shareClassId || classes.has(d.shareClassId))
    .sort(
      (a, b) => rankOf(a) - rankOf(b) || (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''),
    )
    .map((d) => ({ id: d.id, title: docTitle(d, classes, x), meta: docMeta(d, x) }))
}

/**
 * D1 `Fonds` and `FondsFerme`: the key information document, the rules, the reports, the
 * prospectus, then the rest.
 */
const ORDER = ['kid', 'regulation', 'annual_report', 'periodic_report', 'prospectus']
const rankOf = (d: FundDocument) => {
  const i = ORDER.indexOf(d.category)
  return i === -1 ? ORDER.length : i
}

function docTitle(d: FundDocument, classes: Map<string, string>, x: Texts) {
  const code = d.shareClassId ? classes.get(d.shareClassId) : undefined
  if (d.category === 'kid')
    return code ? x.say('inv.kid.class', { code }) : x.say('inv.doc.cat.kid')
  if (d.category === 'annual_report' && d.periodEnd)
    return `${x.say('inv.doc.cat.annual_report')} ${d.periodEnd.slice(0, 4)}`
  if (d.category === 'regulation') return x.say('inv.doc.cat.regulation')
  if (d.category === 'periodic_report') return x.say('inv.fp.doc.periodic')
  if (d.category === 'prospectus') return x.say('inv.fp.doc.prospectus')
  return titleOf({ ...d, publishedAt: null }, x)
}

function docMeta(d: FundDocument, x: Texts) {
  // « Rapport de gestion · Août 2026 » (D1 `FondsFerme`): the month it reports on.
  if (d.category === 'periodic_report' && (d.periodEnd ?? d.publishedAt))
    return capital(monthOf((d.periodEnd ?? d.publishedAt) as string, x))
  if (d.periodEnd && d.category === 'annual_report')
    return x.say('inv.fp.doc.period', { date: x.day(d.periodEnd) })
  if (!d.publishedAt) return ''
  return d.category === 'kid' ? capital(monthOf(d.publishedAt, x)) : x.day(d.publishedAt)
}

/** « Jeudi 26/11/2026, à 12 h »: the next dealing of the class, as the side box writes it. */
export function nextDealing(fund: Fund, x: Texts) {
  const dealing = fund.dealing
  if (!dealing) return undefined
  const date = longDay(dealing.dealingDate, x)
  return dealing.rule
    ? x.say('inv.dealing.next', { date, time: clockOf(dealing.rule.time, x) })
    : date
}

/**
 * What a class's history shows (D1 v204): the curve from two published values; one value alone,
 * its date and the curve to come; nothing published, the empty state.
 */
export function historyOf(
  cls: Pick<ShareClass, 'nav' | 'navHistory'> | null | undefined,
): { kind: 'curve'; history: Nav[] } | { kind: 'one'; nav: Nav } | { kind: 'none' } {
  const history = cls?.navHistory ?? []
  if (history.length > 1) return { kind: 'curve', history }
  const nav = cls?.nav ?? history[0]
  return nav ? { kind: 'one', nav } : { kind: 'none' }
}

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

/** « 26 % »: a weight in basis points, rounded to the whole percent as published. */
export const weightOf = (bp: number, x: Texts) => x.rate(Math.round(bp / 100) * 100, 0)

/**
 * The video block of a fund page (D1 `Fonds`, `FondsFerme`, INV-31): the fund's published video
 * behind a poster of ours, VCE 3's own, else the house variant; « Exemple de démonstration »
 * over the playing video, as decided (ADR `2026-11-30-fund-facts.md`). None without a video.
 */
export function videoOf(fund: Fund) {
  if (!fund.video) return null
  const own = fund.code === 'onevest-capital-europe-3'
  return {
    src: fund.video.embedUrl,
    hostHref: fund.video.url,
    poster: own ? '/fonds/affiche-video-vce3.jpg' : '/fonds/affiche-video-variante.jpg',
  }
}
