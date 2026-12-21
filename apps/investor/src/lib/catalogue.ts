import type { BadgeTone } from '@1vest/ui'
import type { Fund } from './core'
import { weekdayOf } from './dealing'
import type { Texts } from './text'

/** The forms the type filter offers (D1 `Catalogue`: « FCPR », « FCPI », « ELTIF »). */
export const FORMS = ['FCPR', 'FCPI', 'ELTIF'] as const
export type Form = (typeof FORMS)[number]

/** One fund card of INV-30, its texts ready: what the page hands to its filters. */
export type Card = {
  id: string
  name: string
  href: string
  /** « Private Equity · FCPR evergreen ». */
  line: string
  /** The fund's asset class (D0 v147): its card's picture and pill. */
  family: NonNullable<Fund['assetClass']> | null
  /** « FCPR » and « ELTIF » for an FCPR approved as an ELTIF (D1 v254): the filter finds it under both. */
  forms: Form[]
  /**
   * Open to this session (open for subscription, with a share class it may subscribe), reserved
   * to other investors (open, no class for it), or closed (D1 `CatalogueTous`'s three sections).
   */
  group: Group
  badge: { tone: BadgeTone; label: string }
  summary: string | null
  facts: { label: string; value: string; risk?: number }[]
  asOf?: string
  why?: string
  /** A person for an adviser, a lock for a reserved fund, a clock for a closed one. */
  whyIcon: 'person' | 'lock' | 'clock'
  /** Secondary: « Voir le fonds » on a fund open to her while her file is restricted. */
  action: { label: string; primary: boolean; secondary?: boolean }
  /** Name and short name, lower case and without accents, for the search. */
  words: string
  simulated: boolean
}

export type Group = 'open' | 'reserved' | 'closed'

/** The fund page (INV-31): the card's name and its action both open it. */
export const fundHref = (id: string) => `/souscrire/fonds/${id}`

/** Lower case, accents dropped: « Écrire » and « ecrire » find each other. */
export const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

/** The French legal form a fund's rules give it (« FCPR », « FCPI »), or none (a foreign fund). */
export function frenchFormOf(fund: Pick<Fund, 'legalForm'>): 'FCPR' | 'FCPI' | null {
  const legal = fund.legalForm.toUpperCase()
  if (legal.startsWith('FCPR')) return 'FCPR'
  if (legal.startsWith('FCPI')) return 'FCPI'
  return null
}

/**
 * The forms of a fund, as the filter and the card's line name them: the French legal form, then
 * the European label (D1 v254 `FondsFormeEtats`, « FCPR · ELTIF »); « ELTIF » alone for an ELTIF
 * with no French form (VYC); none for another form.
 */
export function formsOf(fund: Pick<Fund, 'legalForm' | 'isEltif'>): Form[] {
  const french = frenchFormOf(fund)
  return [...(french ? [french] : []), ...(fund.isEltif ? (['ELTIF'] as const) : [])]
}

/** The forms in one text, « FCPR · ELTIF », or null for a form the filter does not name. */
export function formOf(fund: Pick<Fund, 'legalForm' | 'isEltif'>): string | null {
  const forms = formsOf(fund)
  return forms.length > 0 ? forms.join('\u00a0· ') : null
}

/** A published legal form, in the short words D1 writes (« SLP » is a « FPS »). */
const LEGAL: Record<string, 'inv.cat.legal.slp' | 'inv.cat.legal.scsp'> = {
  SLP: 'inv.cat.legal.slp',
  'SCSp SICAV-RAIF': 'inv.cat.legal.scsp',
  SCSp: 'inv.cat.legal.scsp',
}
/** A legal form in D1's short words (« FPS », « SCSp luxembourgeoise »), else as published. */
export const legalOf = (form: string, x: Texts) => (LEGAL[form] ? x.say(LEGAL[form]) : form)

/**
 * « Private Equity · FCPR evergreen », « Secondaire · evergreen », « Dette privée · ELTIF »,
 * « Private Equity · FCPR · ELTIF » (D1 v254); a closed fund in its published form
 * (« Secondaire · FCPR fiscal », D1 `CatalogueTous`, `FondsFerme`), but an ELTIF's.
 */
export function lineOf(fund: Fund, x: Texts) {
  const form = formOf(fund)
  const evergreen = fund.fundType === 'evergreen' && !fund.isEltif
  const published = groupOf(fund) === 'closed' && !evergreen && !fund.isEltif
  const kind = published
    ? legalOf(fund.legalForm, x)
    : [form, evergreen ? x.say('inv.fund.evergreen') : null].filter(Boolean).join(' ')
  const parts = [
    fund.assetClass ? x.say(`inv.cat.class.${fund.assetClass}`) : null,
    kind || legalOf(fund.legalForm, x),
  ]
  return parts.filter(Boolean).join(' · ')
}

/** The session may subscribe it: open, and a share class of its own (INV-31's rule). */
export const openToYou = (fund: Fund) =>
  fund.openForSubscription && fund.status === 'open' && fund.shareClasses.length > 0

/** Open to the session, reserved to other investors (open, no class of its own), or closed. */
export const groupOf = (fund: Fund): Group =>
  openToYou(fund)
    ? 'open'
    : fund.openForSubscription && fund.status === 'open'
      ? 'reserved'
      : 'closed'

/** The lowest minimum of the classes the session sees, in cents. */
const minimumOf = (fund: Fund) => {
  const mins = fund.shareClasses.map((c) => c.minimumAmount).filter((m): m is number => m != null)
  return mins.length > 0 ? Math.min(...mins) : null
}

/**
 * The subscription window: the last day of a period, else continuous with the day orders are
 * taken into account where `core` has it (« chaque jeudi », « chaque mois »).
 */
export function windowOf(fund: Fund, x: Texts) {
  const calendar = fund.dealingCalendar
  if (calendar?.subscriptionEnd)
    return x.say('inv.cat.until', { date: x.day(calendar.subscriptionEnd) })
  if (fund.fundType !== 'evergreen') return undefined
  if (calendar?.rule)
    return x.say('inv.cat.continuous.weekly', { weekday: weekdayOf(calendar.rule.weekday, x) })
  if (fund.valuationFrequency === 'monthly') return x.say('inv.cat.continuous.monthly')
  return x.say('inv.cat.continuous')
}

/** A closed fund's latest published value of its first class, its date and the year it closed. */
function closedFacts(fund: Fund, x: Texts): Card['facts'] {
  const facts: Card['facts'] = []
  const cls = fund.shareClasses.find((c) => c.nav)
  if (cls?.nav) {
    facts.push({
      label: x.say('inv.cat.nav'),
      value: x.money(Math.round(Number(cls.nav.value) * 100), cls.currency),
    })
    facts.push({ label: x.say('inv.cat.nav.date'), value: x.day(cls.nav.date) })
  }
  const end = fund.dealingCalendar?.subscriptionEnd
  if (end) facts.push({ label: x.say('inv.cat.closed.since'), value: end.slice(0, 4) })
  return facts
}

/**
 * A fund's card, only as `core` publishes it (rule 9): a fact `core` does not have is left out.
 * A fund the session cannot subscribe says why in plain words (INV-31, D1 `CatalogueTous`):
 * through an adviser only, reserved to professional investors, or its period ended.
 */
export function cardOf(fund: Fund, x: Texts, advised: boolean, restricted = false): Card {
  const group = groupOf(fund)
  const base = {
    id: fund.id,
    name: fund.name,
    href: fundHref(fund.id),
    line: lineOf(fund, x),
    family: fund.assetClass ?? null,
    forms: formsOf(fund),
    group,
    summary: fund.texts?.card?.[x.l] ?? null,
    words: fold(`${fund.name} ${fund.shortName}`),
    simulated: fund.simulated,
  }
  const see = { label: x.say('inv.cat.see'), primary: false }
  if (group === 'reserved')
    return {
      ...base,
      badge: { tone: 'plain', label: x.say('inv.cat.badge.reserved') },
      facts: [],
      why: x.say('inv.cat.why.reserved'),
      whyIcon: 'lock',
      action: see,
    }
  if (group === 'closed')
    return {
      ...base,
      badge: { tone: 'plain', label: x.say('inv.cat.badge.closed') },
      facts: closedFacts(fund, x),
      why: x.say('inv.cat.why.closed'),
      whyIcon: 'clock',
      action: see,
    }

  const facts: Card['facts'] = []
  const min = minimumOf(fund)
  if (min != null)
    facts.push({
      label: x.say('inv.cat.min'),
      value: x.euros(min, fund.shareClasses[0]?.currency ?? 'EUR'),
    })
  // A lock-up first (« Durée de blocage »), else the recommended period (« Durée recommandée »).
  const years = fund.lockUpYears ?? fund.horizonYears
  if (years)
    facts.push({
      label: x.say(fund.lockUpYears ? 'inv.cat.lockup' : 'inv.cat.horizon'),
      value: x.say('inv.cat.years', { n: years }),
    })
  if (fund.riskIndicator)
    facts.push({ label: x.say('inv.cat.risk'), value: '', risk: fund.riskIndicator })
  const byAdviser = fund.adviserOnly === true
  return {
    ...base,
    badge: byAdviser
      ? {
          tone: 'info',
          label: x.say(advised ? 'inv.cat.badge.adviser' : 'inv.cat.badge.adviser.direct'),
        }
      : { tone: 'success', label: x.say('inv.cat.badge.open') },
    facts,
    asOf: byAdviser ? undefined : windowOf(fund, x),
    why: byAdviser ? x.say('inv.cat.why.adviser') : undefined,
    whyIcon: 'person',
    // A restricted file (D1 v228 `CatalogueRestreinte`): the fund is seen, not subscribed.
    action: restricted
      ? { ...see, secondary: true }
      : byAdviser
        ? see
        : { label: x.say('inv.cat.subscribe'), primary: true },
  }
}

export type View = 'open' | 'all'

/** The cards a view, a form and a search keep, in the catalogue's order. */
export function shown(cards: Card[], view: View, form: Form | '', query: string) {
  const words = fold(query).split(/\s+/).filter(Boolean)
  return cards.filter(
    (c) =>
      (view === 'all' || c.group === 'open') &&
      (!form || c.forms.includes(form)) &&
      words.every((w) => c.words.includes(w)),
  )
}
