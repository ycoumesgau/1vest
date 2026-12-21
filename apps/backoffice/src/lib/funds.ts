import { callCore, caller } from '@1vest/portal/server'

/**
 * BO-61 « Fiche fonds » and BO-62 « Valeurs liquidatives » (#572): the reads of `core` they
 * make, from the portal's server with the caller's session, and the conversions between what
 * a field shows and what `core` holds (cents, basis points, a weekly rule).
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** A read `core` could not answer (an error, not a missing object): the page says so. */
export const UNAVAILABLE = 'unavailable' as const
export type Unavailable = typeof UNAVAILABLE

/** What `core` gives, null when it answers that nothing exists, `UNAVAILABLE` otherwise. */
async function read<T>(
  path: string,
  query?: Record<string, string>,
): Promise<T | null | Unavailable> {
  const response = await callCore(`backoffice/${path}`, { ...(await caller()), query })
  if (response.status === 200) return (await response.json()) as T
  return response.status === 404 ? null : UNAVAILABLE
}

export type SheetClass = {
  id: string
  code: string
  isin: string | null
  currency: string
  minimumAmount: number | null
  entryFeeCapBp: number | null
  entryFeeDirectBp: number | null
  /** « Souscripteurs » (#615): the kinds of subscriber the class's rules open it to. */
  subscriberKinds: string[]
  professionalOnly: boolean
  /** The rest of « Qui peut souscrire » (#616, D3 v163), as `core` holds it. */
  minimumBasis: string | null
  minimumUnits: number | null
  /** « Maximum de souscription », on the minimum's basis; null, none (#790, D3 v186). */
  maximumAmount?: number | null
  /** « Sans minimum pour » (`aif`) and « Sans frais de commercialisation » (#790). */
  conditionsWaivedFor?: string[]
  noDistributionFee?: boolean
  holdingRoutes: string[]
  retrocessionKind: string | null
  eligibilitySource: string | null
  eligibilityDocumentId: string | null
  /** The document's words under each field, keyed as `core` keeps them. */
  eligibilityNotes: Partial<Record<EligibilityNote, string>> | null
  nominal: number | null
  unitDecimals: number
  redemptionRounding: string | null
  channels: string[]
  paymentMethods: string[]
  deliveryDays: number | null
  status: 'draft' | 'published' | string
  /** A draft's « Publier la part » off, and why, for this person (#897); null: on. */
  publishGate?: 'isin_missing' | 'kid_missing' | 'same_person' | null
  nav: { value: string; date: string } | null
  fees: { kind: string; rateBp: number | null }[]
  navHistory: { date: string; value: string }[]
}
export type SheetDocument = {
  id: string
  category: string
  title: string
  periodEnd?: string | null
  publishedAt?: string | null
  shareClassId: string | null
}
export type Sheet = {
  id: string
  code: string
  name: string
  shortName: string
  legalForm: string
  /** Who may subscribe the fund at all, from its legal form (#615); null where unread. */
  investorAccess: string | null
  status: string
  fundType: 'evergreen' | 'closed_ended'
  isEltif: boolean
  lockUpYears: number | null
  depositary: string | null
  withdrawalPeriodDays: number | null
  dealingCalendar: {
    subscriptionStart?: string | null
    subscriptionEnd?: string | null
    rule?: Rule | null
  } | null
  openForSubscription: boolean
  valuationFrequency: string | null
  liquidity: {
    redemption: string | null
    capBp: number | null
    from: string | null
    /** BO-61's other terms (#585), each null when the rules publish none. */
    cutOff?: CutOff | null
    notice?: 'previous_period' | null
    execution?: 'next_nav' | null
    paymentMonths?: number | null
  }
  video: {
    url: string
    title: string | null
    embedUrl: string
    /** « Image d'affiche » (#585): the fund's document; null, the player's own. */
    posterDocumentId?: string | null
  } | null
  dealing: { cutOff: string; dealingDate: string; rule: Rule } | null
  managementCompany: { id: string; legalName: string } | null
  shareClasses: SheetClass[]
  documents: SheetDocument[]
}
export type RetroRule = {
  shareClassId: string
  code: string
  base: string
  feeBp: number
  unit: 'pct_of_fee' | 'pct_of_nav'
  maxBp: number
  isMaximum: boolean
  pureRegisteredBp: number | null
  validUntil: string | null
  source: string
}
/** When a redemption window closes: « Dernier jour ouvré du mois, 17 h, heure de Paris ». */
export type CutOff = { day: 'last_business_day'; time: string; timeZone: string }
/** The video's poster as BO-61 names it: its file, its size in pixels, who filed it and when. */
export type Poster = {
  documentId: string
  title: string
  width: number | null
  height: number | null
  filedAt: string
  filedBy: string | null
}
export type Office = {
  fundId: string
  taxOption: string | null
  declarationCount: number
  retroRules: RetroRule[]
  poster?: Poster | null
  may: { fund: boolean; nav: boolean }
}
export type NavLine = {
  id: string
  date: string
  value: string
  source: string
  sourceDocumentId: string | null
  enteredBy: { userId: string; name: string | null } | null
  enteredAt: string
  usedBy: { centralisationId: string; cutOffDate: string } | null
}
export type FundRow = { id: string; name: string; shareClasses: { id: string; code: string }[] }

/**
 * Whether the session opens a page of the fund: BO-61 and its redemptions under `fund.manage`,
 * BO-62 under `nav.manage`, as the screen inventory gives them; anyone else gets 404.
 */
export const opens = (
  office: Office | null | Unavailable,
  right: 'fund' | 'nav',
): office is Office => office !== null && office !== UNAVAILABLE && office.may[right]

/** BO-61: the fund, as `GET funds/{id}` gives it to the back office (drafts included). */
export const fundSheet = (id: string) => (UUID.test(id) ? read<Sheet>(`funds/${id}`) : null)
/** BO-61: what the page reads beside the fund (`funds/{id}/office`). */
export const fundOffice = (id: string) =>
  UUID.test(id) ? read<Office>(`funds/${id}/office`) : null
/** BO-62 « Historique »: a class's values, newest first, a page at a time. */
export const classNavs = (id: string, cursor?: string) =>
  UUID.test(id)
    ? read<{ items: NavLine[]; next: string | null }>(
        `share-classes/${id}/navs`,
        cursor ? { limit: '100', cursor } : { limit: '100' },
      )
    : null

/** BO-62's « Fonds »: every fund of the catalogue, open or not. */
export async function fundRows(): Promise<FundRow[]> {
  const rows: FundRow[] = []
  let cursor: string | null = null
  for (let page = 0; page < 10; page++) {
    const query: Record<string, string> = { open: 'false', limit: '100' }
    if (cursor) query.cursor = cursor
    const answer: { items: FundRow[]; next: string | null } | null | Unavailable = await read(
      'funds',
      query,
    )
    if (!answer || answer === UNAVAILABLE) break
    rows.push(...answer.items)
    cursor = answer.next
    if (!cursor) break
  }
  return rows
}

// ---------- What a field shows and what `core` holds ----------

const numberIn = (locale: 'fr' | 'en', digits: number) =>
  new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })

/** « 4,00 » from 400 basis points, as a field of percent shows it. */
export const percentField = (bp: number | null, locale: 'fr' | 'en') =>
  bp === null ? '' : numberIn(locale, 2).format(bp / 100)

/** « 50 » or « 35,70 » from basis points: the decimals the rules print, none when whole. */
export function rate(bp: number, locale: 'fr' | 'en') {
  return new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    minimumFractionDigits: bp % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(bp / 100)
}

/** « 20 000,00 » from cents, as a field of euros shows it. */
export const eurosField = (minor: number | null, locale: 'fr' | 'en') =>
  minor === null ? '' : numberIn(locale, 2).format(minor / 100)

/**
 * A number typed in French or English: spaces, a decimal separator, groups of three; null when it
 * is not one. With both a comma and a point, the last is the decimal one (« 1.234,56 »,
 * « 20,000.00 »). With one separator before exactly three digits, the caller's language decides:
 * « 25,000 » is 25 000 in English and 25 in French, « 1.000 » is 1 000 in French.
 */
export function typedNumber(text: string, locale: 'fr' | 'en' = 'fr'): number | null {
  const parts = typedParts(text, locale)
  if (!parts) return null
  const n = Number(`${parts.whole || '0'}.${parts.fraction || '0'}`)
  return Number.isFinite(n) ? n : null
}

/** The whole and decimal digits of a number typed in the caller's language, as `typedNumber` reads it. */
function typedParts(text: string, locale: 'fr' | 'en'): { whole: string; fraction: string } | null {
  const clean = text.replace(/[\s\u00a0\u202f]/g, '').replace(/[€%]/g, '')
  if (clean === '' || !/^[\d.,]+$/.test(clean)) return null
  const marks = [...new Set(clean.replace(/\d/g, ''))]
  const grouped = (whole: string, mark: string) =>
    new RegExp(`^\\d{1,3}(\\${mark}\\d{3})+$`).test(whole)
  let whole = clean
  let fraction = ''
  if (marks.length === 2) {
    const last = Math.max(clean.lastIndexOf(','), clean.lastIndexOf('.'))
    const decimal = clean[last] as string
    const group = decimal === ',' ? '.' : ','
    whole = clean.slice(0, last)
    fraction = clean.slice(last + 1)
    if (fraction.includes(decimal) || whole.includes(decimal) || !grouped(whole, group)) return null
    whole = whole.replaceAll(group, '')
  } else if (marks.length === 1) {
    const mark = marks[0] as string
    const parts = clean.split(mark)
    const groupMark = locale === 'en' ? ',' : '.'
    if (parts.length > 2 || (mark === groupMark && parts[1]?.length === 3)) {
      if (!grouped(clean, mark)) return null
      whole = parts.join('')
    } else {
      whole = parts[0] ?? ''
      fraction = parts[1] ?? ''
    }
  }
  if (!/^\d*$/.test(whole) || !/^\d*$/.test(fraction) || `${whole}${fraction}` === '') return null
  return { whole, fraction }
}

/**
 * Hundredths from a field of two decimals (« 4,00 » %, « 20 000,00 » €): null when empty, NaN
 * when not a number or with more decimals than the field holds (« 0,125 » is refused, never
 * rounded).
 */
function hundredths(text: string, locale: 'fr' | 'en'): number | null {
  if (text.trim() === '') return null
  const n = typedNumber(text, locale)
  if (n === null) return Number.NaN
  const cents = Math.round(n * 100)
  return Math.abs(cents - n * 100) > 1e-6 ? Number.NaN : cents
}

/** Basis points from « 4,00 » (null when empty, NaN when not a number). */
export const typedBp = (text: string, locale: 'fr' | 'en' = 'fr') => hundredths(text, locale)

/** Cents from « 20 000,00 » (null when empty, NaN when not a number). */
export const typedCents = (text: string, locale: 'fr' | 'en' = 'fr') => hundredths(text, locale)

/** An ISIN whose check digit holds (ISO 6166: its letters as numbers, then Luhn's key). */
export function isinValid(isin: string): boolean {
  if (!/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(isin)) return false
  const digits = [...isin].map((c) => (/[A-Z]/.test(c) ? String(c.charCodeAt(0) - 55) : c)).join('')
  let sum = 0
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i])
    if (i % 2 === 1) {
      d *= 2
      if (d > 9) d -= 9
    }
    sum += d
  }
  return sum % 10 === 0
}

/**
 * An exact decimal for `core` (« 158.51 ») from « 158,51 », read in the caller's language as
 * `typedNumber` reads it (« 1,058.51 » in English), six decimals at most; null otherwise.
 */
export function typedDecimal(text: string, locale: 'fr' | 'en' = 'fr'): string | null {
  const parts = typedParts(text, locale)
  if (!parts || parts.whole === '' || parts.fraction.length > 6) return null
  const whole = parts.whole.replace(/^0+(?=\d)/, '')
  return parts.fraction ? `${whole}.${parts.fraction}` : whole
}

/** The words a field of whole years or days may follow its number with, and say « none » with. */
const UNITS = {
  years: ['an', 'ans', 'annee', 'annees', 'year', 'years'],
  days: ['jour', 'jours', 'day', 'days'],
  months: ['mois', 'month', 'months'],
} as const
const NONE = ['aucun', 'aucune', 'none', 'sans']
const plain = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

/**
 * A whole number of a field (« 10 », « 5 ans », « 14 days »): null when empty or « Aucune », NaN
 * when it is not a whole number of the field's own unit (« 18 mois », « 1,5 »).
 */
export function typedWhole(text: string, unit: keyof typeof UNITS): number | null {
  const t = plain(text)
  if (t === '' || NONE.includes(t)) return null
  const m = t.match(/^(\d+)(?:\s*([a-z]+))?$/)
  if (!m || (m[2] !== undefined && !(UNITS[unit] as readonly string[]).includes(m[2])))
    return Number.NaN
  return Number(m[1])
}

/** A day typed « JJ/MM/AAAA » (or ISO), as `core` takes it; null when it is not one. */
export function typedDay(text: string): string | null {
  const t = text.trim()
  const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  const fr = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  const [y, m, d] = iso
    ? [iso[1], iso[2], iso[3]]
    : fr
      ? [fr[3], fr[2]?.padStart(2, '0'), fr[1]?.padStart(2, '0')]
      : []
  if (!y || !m || !d) return null
  const day = `${y}-${m}-${d}`
  const at = new Date(`${day}T00:00:00Z`)
  return Number.isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== day ? null : day
}

// ---------- The weekly rule of « Calendrier de centralisation » ----------

export type Rule = { weekday: number; time: string; timeZone: string }

const WEEKDAYS: Record<'fr' | 'en', string[]> = {
  fr: ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'],
  en: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'],
}

/** « jeudi » for 4 (ISO weekday). */
export const weekdayName = (weekday: number, locale: 'fr' | 'en') =>
  locale === 'en'
    ? (WEEKDAYS.en[weekday - 1] ?? '').replace(/^./, (c) => c.toUpperCase())
    : (WEEKDAYS.fr[weekday - 1] ?? '')

/** « 12 h » or « 12 h 30 » (French), « 12:00 » (English), from « 12:00 ». */
export function clockOf(time: string, locale: 'fr' | 'en') {
  const [h, m] = time.split(':')
  if (locale === 'en') return `${h}:${m}`
  return m === '00' ? `${Number(h)} h` : `${Number(h)} h ${m}`
}

/**
 * The rule a sentence of the field names (« Chaque jeudi à 12 h, heure de Paris », « Every
 * Thursday at 12:30 »): its weekday and time, in Paris; null when it names neither.
 */
export function typedRule(text: string): Rule | null {
  const lower = text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  const day = [WEEKDAYS.fr, WEEKDAYS.en]
    .map((names) => names.findIndex((n) => new RegExp(`\\b${n}\\b`).test(lower)))
    .find((i) => i >= 0)
  // A 12-hour clock is not read (« 2:30 pm » is not « 02:30 »), nor a minute of one digit.
  if (/\d\s*(?:am|pm|a\.m\.|p\.m\.)/.test(lower)) return null
  const clock = lower.match(/(\d{1,2})\s*(?:h|:)\s*(\d{2})?(?!\s*\d)/)
  if (day === undefined || !clock) return null
  const hour = Number(clock[1])
  const minute = Number(clock[2] ?? '0')
  if (hour > 23 || minute > 59) return null
  return {
    weekday: day + 1,
    time: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    timeZone: 'Europe/Paris',
  }
}

/** A sentence as fields compare it: `plain`, its apostrophes and spaces made one. */
const sentence = (text: string) => plain(text).replace(/[’']/g, "'").replace(/\s+/g, ' ')

/**
 * The cut-off a sentence of « Jour et heure de centralisation » names (« Dernier jour ouvré du
 * mois, 17 h, heure de Paris », « Last business day of the month, 17:00 »): the last business
 * day, the only day `core` holds, and its time; null when it names neither.
 */
export function typedCutOff(text: string, timeZone = 'Europe/Paris'): CutOff | null {
  const lower = sentence(text)
  if (!/dernier jour ouvre|last business day/.test(lower)) return null
  if (/\d\s*(?:am|pm|a\.m\.|p\.m\.)/.test(lower)) return null
  const clock = lower.match(/(\d{1,2})\s*(?:h|:)\s*(\d{2})?(?!\s*\d)/)
  if (!clock) return null
  const hour = Number(clock[1])
  const minute = Number(clock[2] ?? '0')
  if (hour > 23 || minute > 59) return null
  const time = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
  return { day: 'last_business_day', time, timeZone }
}

/** « Demandes reçues le mois précédent », in either language and for any period. */
export const typedNotice = (text: string): 'previous_period' | null =>
  /(mois|trimestre|semestre|annee) precedent|(semaine|quinzaine) precedente|previous (week|fortnight|month|quarter|half-year|year)/.test(
    sentence(text),
  )
    ? 'previous_period'
    : null

/** « À la valeur liquidative qui suit la centralisation », in either language. */
export const typedExecution = (text: string): 'next_nav' | null =>
  /valeur liquidative qui suit|net asset value that follows|next (net asset value|nav)/.test(
    sentence(text),
  )
    ? 'next_nav'
    : null

/** The same sentence, whatever its case, accents or spaces (« Aucun blocage »). */
export const sameSentence = (a: string, b: string) => sentence(a) === sentence(b)

/** « Souscripteurs » in the order D3 v163 draws them (#616). */
export const SUBSCRIBER_KINDS = [
  'natural_person',
  'legal_person',
  'insurer',
  'financial_institution',
  'management_team',
] as const
/** « Modes de détention » in the order D3 v163 draws them. */
export const HOLDING_ROUTES = [
  'pure_registered',
  'securities_account',
  'unit_linked',
  'lux_unit_linked',
  'pea_pme',
] as const
export const MINIMUM_BASES = ['initial', 'cumulated'] as const
export const RETROCESSION_KINDS = ['standard', 'reduced', 'none'] as const
/** The fields of « Qui peut souscrire » a document's words are kept under (`core`). */
export type EligibilityNote =
  | 'subscriberKinds'
  | 'professionalOnly'
  | 'minimum'
  | 'minimumBasis'
  | 'retrocessionKind'
  | 'holdingRoutes'

/** The known values a form posted, each once, in the given order. */
export const knownOf = <T extends string>(posted: readonly string[], known: readonly T[]): T[] =>
  known.filter((k) => posted.includes(k))

export { insurersOnly, neverOffered } from './eligibility'

/** A number of units typed « 1 000 » or « 1 000 parts »; null when empty, NaN when not one. */
export function typedUnits(text: string): number | null {
  const t = plain(text).replace(/[\s\u00a0\u202f]/g, '')
  if (t === '') return null
  const m = t.match(/^(\d+)(parts?|units?)?$/)
  // Core keeps units in an `integer` column: a larger number is refused here, as there.
  return m && Number(m[1]) <= 2_147_483_647 ? Number(m[1]) : Number.NaN
}

/**
 * What BO-61's form shows of a class and its fund, as the page read it: posted with the form
 * (`was`), so that a save sends only what the user changed, never a colleague's change since.
 */
export function asRead(fund: Sheet, cls: SheetClass) {
  return {
    minimumAmount: cls.minimumAmount,
    entryFeeCapBp: cls.entryFeeCapBp,
    entryFeeDirectBp: cls.entryFeeDirectBp,
    subscriberKinds: [...cls.subscriberKinds],
    professionalOnly: cls.professionalOnly,
    minimumUnits: cls.minimumUnits,
    minimumBasis: cls.minimumBasis,
    maximumAmount: cls.maximumAmount ?? null,
    conditionsWaivedFor: [...(cls.conditionsWaivedFor ?? [])],
    noDistributionFee: cls.noDistributionFee ?? false,
    retrocessionKind: cls.retrocessionKind,
    holdingRoutes: [...cls.holdingRoutes],
    eligibilityDocumentId: cls.eligibilityDocumentId,
    eligibilitySource: cls.eligibilitySource,
    unitDecimals: cls.unitDecimals,
    channels: [...cls.channels],
    paymentMethods: [...cls.paymentMethods],
    deliveryDays: cls.deliveryDays,
    fundType: fund.fundType,
    isEltif: fund.isEltif,
    lockUpYears: fund.lockUpYears,
    withdrawalPeriodDays: fund.withdrawalPeriodDays,
  }
}
export type AsRead = ReturnType<typeof asRead>

/** The values a form posted as read, each kept only when of the type `asRead` gives it. */
export function postedAsRead(posted: string, fallback: AsRead): AsRead {
  let parsed: unknown
  try {
    parsed = JSON.parse(posted)
  } catch {
    return fallback
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return fallback
  const out: Record<string, unknown> = { ...fallback }
  for (const key of Object.keys(fallback) as (keyof AsRead)[]) {
    if (!Object.hasOwn(parsed, key)) continue
    const v = (parsed as Record<string, unknown>)[key]
    const ref = fallback[key]
    const sameKind = Array.isArray(ref)
      ? Array.isArray(v) && v.every((x) => typeof x === 'string')
      : v === null || typeof v === typeof ref || ref === null
    if (sameKind) out[key] = v
  }
  return out as AsRead
}
