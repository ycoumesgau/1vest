import { readDay, showDay } from './paper'

/**
 * PAR-23 « Vérification du préremplissage » (D2 v153): what `core` read on the document dropped
 * in PAR-22 (`clients/prefill/readings`), and the review of each value by the adviser, who
 * accepts, corrects or leaves it empty. Nothing is saved without that (foundations 11.1, rule 3).
 * No import of `core`'s client, so that the review, a client component, reads it.
 */

export type PrefillAddress = {
  line1: string
  line2: string | null
  postalCode: string
  city: string
  country: string
}
export type Proposed<T> = {
  value: T
  page: number | null
  confidence: 'clear' | 'uncertain'
  /** What the page said of a bracket or the origins (« 180 000 € »): shown, never kept. */
  written?: string
  /** An amount written by hand (« 420 000 €, manuscrit »). */
  handwritten?: true
}
export type PrefillReading = {
  readingId: string
  pageCount: number | null
  pages: { page: number; title: string | null; fields: string[] }[]
  fields: {
    civility: Proposed<'M.' | 'Mme'> | null
    lastName: Proposed<string> | null
    firstNames: Proposed<string> | null
    birthDate: Proposed<string> | null
    birthPlace: Proposed<string> | null
    birthCountry: Proposed<string> | null
    nationality: Proposed<string> | null
    profession: Proposed<string> | null
    address: Proposed<PrefillAddress> | null
    email: Proposed<string> | null
    mobilePhone: Proposed<string> | null
    // D2 v208 `PAR-23-situation`; none from an older `core`.
    incomeBand?: Proposed<string> | null
    netWealthBand?: Proposed<string> | null
    financialAssetsBand?: Proposed<string> | null
    sourceOfFunds?: Proposed<string[]> | null
  }
}

/**
 * The fields of the review, in the screen's order. The address read as one value is reviewed
 * in its parts, as PAR-24 enters it (« Adresse », « Code postal », « Ville », « Pays »).
 */
export const REVIEW_FIELDS = [
  'civility',
  'lastName',
  'firstNames',
  'birthDate',
  'birthPlace',
  'birthCountry',
  'nationality',
  'profession',
  'addressLine',
  'postalCode',
  'city',
  'addressCountry',
  'email',
  'mobilePhone',
  // The « Situation » page (D2 v208), in PAR-24-situation's order.
  'incomeBand',
  'netWealthBand',
  'financialAssetsBand',
  'sourceOfFunds',
] as const
export type ReviewField = (typeof REVIEW_FIELDS)[number]

/** The situation read (D2 v208): brackets chosen in a list, the origins ticked, several. */
export const SITUATION_FIELDS: readonly ReviewField[] = [
  'incomeBand',
  'netWealthBand',
  'financialAssetsBand',
  'sourceOfFunds',
]
export const BAND_FIELDS: readonly ReviewField[] = [
  'incomeBand',
  'netWealthBand',
  'financialAssetsBand',
]
/** The origins ticked, as the review holds them: their codes, comma-joined. */
export const originsOf = (value: string) => value.split(',').filter(Boolean)

/** Asked by `core` to create the client (PAR-22): typed by the adviser when nothing was read. */
export const REQUIRED: readonly ReviewField[] = ['civility', 'lastName', 'firstNames', 'email']
/** A value chosen among the countries (a Combobox), not typed. */
export const COUNTRY_FIELDS: readonly ReviewField[] = [
  'birthCountry',
  'nationality',
  'addressCountry',
]

/** Where each field of the review comes from in what `core` read. */
const SOURCE: Record<ReviewField, keyof PrefillReading['fields']> = {
  civility: 'civility',
  lastName: 'lastName',
  firstNames: 'firstNames',
  birthDate: 'birthDate',
  birthPlace: 'birthPlace',
  birthCountry: 'birthCountry',
  nationality: 'nationality',
  profession: 'profession',
  addressLine: 'address',
  postalCode: 'address',
  city: 'address',
  addressCountry: 'address',
  email: 'email',
  mobilePhone: 'mobilePhone',
  incomeBand: 'incomeBand',
  netWealthBand: 'netWealthBand',
  financialAssetsBand: 'financialAssetsBand',
  sourceOfFunds: 'sourceOfFunds',
}

/**
 * One value under review, as ProposedField shows it: `proposed` (read, not yet accepted),
 * `accepted`, `corrected` (what was read differs from what stands), `unread` (nothing read: typed
 * or left), `empty` (read, then emptied by the adviser: it stays « À compléter »).
 */
export type Entry = {
  field: ReviewField
  state: 'proposed' | 'accepted' | 'corrected' | 'unread' | 'empty'
  /** What stands in the field, as the adviser sees it (« 22/07/1981 », a country's code). */
  value: string
  /** What was read, as shown, or null when nothing was. */
  read: string | null
  page: number | null
  confidence: 'clear' | 'uncertain'
  /** What the page said, for a bracket or the origins (« 180 000 € »). */
  written?: string
  /** An amount written by hand: the tag says « manuscrit ». */
  handwritten?: true
}

/** How the screen names a civility (« Monsieur », « Madame »). */
export type CivilityWords = { 'M.': string; Mme: string }

/** A read value as the field shows it: a day as « 22/07/1981 », the rest as read. */
function shown(field: ReviewField, reading: PrefillReading, words: CivilityWords): string | null {
  const read = reading.fields[SOURCE[field]]
  if (!read) return null
  const value = read.value
  if (Array.isArray(value)) return value.length > 0 ? value.join(',') : null
  if (typeof value === 'object') {
    const address = value as PrefillAddress
    if (field === 'addressLine')
      return [address.line1, address.line2].filter(Boolean).join(', ') || null
    if (field === 'postalCode') return address.postalCode || null
    if (field === 'city') return address.city || null
    return address.country || null
  }
  if (field === 'birthDate') return showDay(value)
  if (field === 'civility') return words[value as 'M.' | 'Mme'] ?? value
  return value
}

/** The review as it starts: each value read proposed, each one not read left to type. */
export function entriesOf(reading: PrefillReading, words: CivilityWords): Entry[] {
  return REVIEW_FIELDS.map((field) => {
    const read = shown(field, reading, words)
    const source = reading.fields[SOURCE[field]]
    return {
      field,
      state: read === null ? 'unread' : 'proposed',
      value: read ?? '',
      read,
      page: read === null ? null : (source?.page ?? null),
      confidence: source?.confidence ?? 'clear',
      ...(read !== null && source?.written ? { written: source.written } : {}),
      ...(read !== null && source?.written && source.handwritten
        ? { handwritten: true as const }
        : {}),
    }
  })
}

/** The adviser accepts the value read, or takes back an acceptance. */
export const accept = (e: Entry): Entry => ({ ...e, state: 'accepted', value: e.read ?? e.value })
export const undo = (e: Entry): Entry => ({ ...e, state: 'proposed', value: e.read ?? '' })

/** The adviser types: a value read and changed is corrected, emptied it is left empty. */
export function typed(e: Entry, value: string): Entry {
  if (e.read === null) return { ...e, value }
  if (value.trim() === '') return { ...e, state: 'empty', value: '' }
  if (value.trim() === e.read) return { ...e, state: 'accepted', value }
  return { ...e, state: 'corrected', value }
}

/** What the adviser agreed to: accepted, corrected, or typed where nothing was read. */
export const settled = (e: Entry) =>
  e.state === 'accepted' || e.state === 'corrected' || (e.state === 'unread' && e.value.trim())

/** « 3 informations acceptées sur 9 »: the values read, and those accepted or corrected. */
export function counted(entries: Entry[]) {
  const read = informations(entries.filter((e) => e.read !== null))
  return {
    accepted: read.filter((i) => i.every((e) => e.state === 'accepted' || e.state === 'corrected'))
      .length,
    total: read.length,
  }
}

/** The parts of the address read as one value: one information, as D2 PAR-23 counts it. */
export const ADDRESS_PARTS: readonly ReviewField[] = [
  'addressLine',
  'postalCode',
  'city',
  'addressCountry',
]

/** The entries by information: the address's parts together, each other field alone. */
export function informations(entries: Entry[]): Entry[][] {
  const address = entries.filter((e) => ADDRESS_PARTS.includes(e.field))
  const out: Entry[][] = []
  for (const e of entries) {
    if (!ADDRESS_PARTS.includes(e.field)) out.push([e])
    else if (e === address[0]) out.push(address)
  }
  return out
}

/** Whether the document gave any of the « Situation » page (D2 v208, PAR-23). */
export const situationRead = (entries: Entry[]) =>
  entries.some((e) => SITUATION_FIELDS.includes(e.field) && e.read !== null)

/**
 * The fields the review leaves to the file: left empty, or neither read nor typed. A situation
 * the document does not give at all stays out: the file asks it as « Origine des fonds » alone.
 * A situation's value the reading found leaves the list for good, even emptied: PAR-24 asks it
 * (D2 v208 `PAR-23-situation-etats` state 2).
 */
export const leftToComplete = (entries: Entry[]) => {
  const situation = situationRead(entries)
  return entries.filter((e) =>
    SITUATION_FIELDS.includes(e.field)
      ? situation && e.state === 'unread' && !e.value.trim()
      : e.state === 'empty' || (e.state === 'unread' && !e.value.trim()),
  )
}

/** A civility as `core` takes it, from what the field shows. */
export function civilityOf(text: string): 'M.' | 'Mme' | null {
  const v = text.trim().toLocaleLowerCase('fr').replace(/\.$/, '')
  if (['m', 'monsieur', 'mr', 'mister'].includes(v)) return 'M.'
  if (['mme', 'madame', 'mrs', 'ms'].includes(v)) return 'Mme'
  return null
}

/** The longest address line `core` takes (`address.line1`, `address.line2`). */
export const ADDRESS_LINE_MAX = 200

/** A field saved: the review's, and the address's second line, kept when accepted as read. */
export type SavedField = ReviewField | 'addressLine2'

/**
 * The values to save, by field, of the entries the adviser agreed to; the refusals by field. The
 * address line read as two lines is shown joined; accepted as read, it is saved as the two lines
 * read, so that the second is not lost (`reading` names them).
 */
export function agreed(
  entries: Entry[],
  reading: PrefillReading | null = null,
): {
  values: Partial<Record<SavedField, string>>
  refused: Partial<Record<ReviewField, 'unsettled' | 'invalid'>>
} {
  const values: Partial<Record<SavedField, string>> = {}
  const refused: Partial<Record<ReviewField, 'unsettled' | 'invalid'>> = {}
  const address = reading?.fields.address?.value ?? null
  for (const e of entries) {
    if (!settled(e)) {
      if (REQUIRED.includes(e.field)) refused[e.field] = 'unsettled'
      continue
    }
    const value = e.value.trim()
    if (e.field === 'civility') {
      const civility = civilityOf(value)
      if (civility) values.civility = civility
      else refused.civility = 'invalid'
    } else if (e.field === 'birthDate') {
      const day = readDay(value)
      if (day) values.birthDate = day
      else refused.birthDate = 'invalid'
    } else if (e.field === 'addressLine' && e.state === 'accepted' && address?.line2) {
      if (address.line1.length > ADDRESS_LINE_MAX || address.line2.length > ADDRESS_LINE_MAX)
        refused.addressLine = 'invalid'
      else {
        values.addressLine = address.line1
        values.addressLine2 = address.line2
      }
    } else if (e.field === 'sourceOfFunds') {
      if (originsOf(value).length > 0) values.sourceOfFunds = value
    } else if (e.field === 'addressLine' && value.length > ADDRESS_LINE_MAX)
      refused.addressLine = 'invalid'
    else values[e.field] = value
  }
  return { values, refused }
}

/**
 * The blocks of the client's file the values go to (PAR-24's steps), each with what the adviser
 * agreed to and the fields it holds: the identity, the address and the mobile, the profession. A
 * block with nothing is not saved. The address goes whole or not at all: `core` takes no address
 * in part.
 */
export function blocksOf(values: Partial<Record<SavedField, string>>) {
  const identity: Record<string, unknown> = {}
  const identityFields: ReviewField[] = []
  for (const key of ['civility', 'lastName', 'firstNames', 'birthDate', 'birthPlace'] as const) {
    if (values[key]) {
      identity[key] = values[key]
      identityFields.push(key)
    }
  }
  if (values.birthCountry) {
    identity.birthCountry = values.birthCountry
    identityFields.push('birthCountry')
  }
  if (values.nationality) {
    identity.nationalities = [values.nationality]
    identityFields.push('nationality')
  }
  const contact: Record<string, unknown> = {}
  const contactFields: ReviewField[] = []
  if (values.addressLine && values.postalCode && values.city && values.addressCountry) {
    contact.address = {
      line1: values.addressLine,
      ...(values.addressLine2 ? { line2: values.addressLine2 } : {}),
      postalCode: values.postalCode,
      city: values.city,
      country: values.addressCountry,
    }
    contactFields.push(...ADDRESS_PARTS)
  }
  if (values.mobilePhone) {
    contact.phone = values.mobilePhone
    contactFields.push('mobilePhone')
  }
  // The situation read (D2 v208): the brackets and the origins agreed to, as PAR-24 holds them.
  const wealth: Record<string, unknown> = values.profession ? { profession: values.profession } : {}
  const wealthFields: ReviewField[] = values.profession ? ['profession'] : []
  for (const key of ['incomeBand', 'netWealthBand', 'financialAssetsBand'] as const) {
    if (values[key]) {
      wealth[key] = values[key]
      wealthFields.push(key)
    }
  }
  if (values.sourceOfFunds) {
    wealth.sourceOfFunds = originsOf(values.sourceOfFunds)
    wealthFields.push('sourceOfFunds')
  }
  return [
    { kind: 'identity', data: identity, fields: identityFields },
    { kind: 'contact', data: contact, fields: contactFields },
    {
      kind: 'wealth_and_source_of_funds',
      data: wealth,
      fields: wealthFields,
    },
  ].filter((b) => Object.keys(b.data).length > 0)
}

/**
 * The fields the adviser accepted as read, unchanged: only a write made of these alone is the
 * reading's proposal accepted (foundations 11.1, rule 3); a value corrected or typed is the
 * adviser's (as `2026-11-30-paper-form-from-the-adviser.md` records a line).
 */
export const asRead = (entries: Entry[]): ReviewField[] =>
  entries.filter((e) => e.state === 'accepted' && e.read !== null).map((e) => e.field)

/** Whether a write holding these fields is the reading's proposal accepted. */
export const fromReading = (fields: readonly ReviewField[], accepted: readonly ReviewField[]) =>
  fields.length > 0 && fields.every((f) => accepted.includes(f))
