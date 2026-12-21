import { phoneProblem, phoneValueOf } from '@1vest/ui'
import { type BankTyped, bankData, type IdentityTyped, identityData } from './enter-identity'
import { pieceTitle } from './enter-piece'
import { type ProofMonths, proofData, proofMonthsOf } from './enter-proof'
import { proofRead, READ_FOR, type Reading } from './enter-reading'
import { typedDay, parisDay as typedToDay } from './paper'
import { ENDED } from './states'

// « Saisir pour le compte de » (D3 v114 `BO-21-saisir-envoye`, v127 `BO-21-saisir-*`): what the
// middle office enters in the holder's file from what reached it, by e-mail, post or phone, and
// what it sends `core` (`PUT files/{id}/blocks/{kind}` with `source`, `receivedAt`, `reason`, and
// by e-mail or post the piece received, `documentId`, which the save publishes; ADR
// `2026-11-30-backoffice-other-actions.md`). Pure, so that it is tested without a server.

/** The fields an entry's form holds (D3 v127 and v128, one frame each). */
export type EntryForm =
  | 'address'
  | 'phone'
  | 'work'
  | 'means'
  | 'origin'
  | 'tax'
  | 'identity'
  | 'bank'
  | 'none'

/** The block of the file an entry writes, and where its address sits in the block's data. */
type Entry = {
  key: string
  block: string | null
  form: EntryForm
  /** The address an entry writes: `contact.address`, `tax_residence.taxAddress`. */
  address?: 'address' | 'taxAddress'
}

/**
 * « Ce que vous saisissez », in D3's order (v127 `BO-21-saisir-liste`): each entry writes one part
 * of a block; « Une pièce reçue, sans champ » files the piece alone.
 */
export const ENTRIES: readonly Entry[] = [
  { key: 'identity', block: 'identity', form: 'identity' },
  { key: 'residence', block: 'contact', form: 'address', address: 'address' },
  { key: 'tax_address', block: 'tax_residence', form: 'address', address: 'taxAddress' },
  { key: 'phone', block: 'contact', form: 'phone' },
  { key: 'work', block: 'wealth_and_source_of_funds', form: 'work' },
  { key: 'means', block: 'wealth_and_source_of_funds', form: 'means' },
  { key: 'origin', block: 'wealth_and_source_of_funds', form: 'origin' },
  { key: 'tax', block: 'tax_residence', form: 'tax' },
  { key: 'bank', block: 'bank_details', form: 'bank' },
  { key: 'piece', block: null, form: 'none' },
]

/**
 * The entries this portal builds now: the two addresses, the mobile, the situation, the income
 * and wealth, the origin of wealth (D3 v128), the tax residence, the identity and its piece, the
 * bank details (v132, v133), and the piece alone (v136 `-piece`), which `core` publishes filed
 * held (`POST documents/{id}/publish`, #353). The list offers only what can be saved. The piece is read for every entry D3 v137 draws so
 * (`enter-reading.ts`); the mobile and the tax address are drawn unread.
 */
const BUILT = [
  'residence',
  'tax_address',
  'phone',
  'work',
  'means',
  'origin',
  'tax',
  'identity',
  'bank',
  'piece',
]

/** A mobile number in international format, its spaces, dots and dashes taken out. */
const PHONE = /^\+\d{6,15}$/

/** INV-44's reasons for a country without a tax number (`core`'s `NO_TIN_REASONS`). */
export const NO_TIN_REASONS = ['not_issued', 'not_yet_received', 'other'] as const
/** The most countries a file holds (`core`: `residences`, at most 5). */
export const MAX_RESIDENCES = 5

/** A country of tax residence as the dialog holds it: with a number, or without and why. */
export type Residence = {
  country: string
  /** « Avec un numéro » or « Sans numéro » (D3 v132 `-fiscal-pays`). */
  mode: 'tin' | 'none'
  tin: string
  reason: string
  other: string
}

/** INV-43's statuses (`core`'s `PROFESSIONAL_STATUSES`), in D1's order. */
export const WORK_STATUSES = [
  'employee',
  'executive',
  'self_employed',
  'civil_servant',
  'retired',
  'not_working',
  'student',
] as const
/** The statuses with no sector (INV-43; D3 v128 `-situation`). */
export const NO_SECTOR: readonly string[] = ['not_working', 'student']
/** INV-43's « D'où vient principalement votre patrimoine ? » (`core`'s `WEALTH_ORIGINS`). */
export const ORIGINS = [
  'professional_income',
  'savings',
  'inheritance_or_gift',
  'business_sale',
  'property_sale',
  'financial_gains',
  'other',
] as const
/** INV-43's four bands: the block's field, and its kind in BO-94's lists (`file-choices`). */
export const BAND_FIELDS = [
  ['incomeBand', 'income'],
  ['netWealthBand', 'netWealth'],
  ['financialAssetsBand', 'financialAssets'],
  ['debtServiceBand', 'debtService'],
] as const

/**
 * The entries offered: those built whose block `core` lets this session enter on the holder's
 * file now (`staffEnters`). None when `core` offers none.
 */
export function entriesOf(staffEnters: readonly string[]): Entry[] {
  if (staffEnters.length === 0) return []
  return ENTRIES.filter(
    (e) => BUILT.includes(e.key) && (e.block === null || staffEnters.includes(e.block)),
  )
}

/**
 * The entries whose lists are BO-94's (the sectors, the bands) need them read: without them, the
 * dialog would offer codes `core` may no longer take. « Situation professionnelle » and
 * « Revenus et patrimoine » are then not offered; the others are.
 */
export function withChoices<E extends Pick<Entry, 'form'>>(
  offered: readonly E[],
  choices: unknown,
): E[] {
  return choices ? [...offered] : offered.filter((e) => e.form !== 'work' && e.form !== 'means')
}

/**
 * Whether « Saisir pour le compte de » is offered on an order: an entry offered on the holder's
 * file, on an order sent and not ended, as `core`'s reading of a received piece asks.
 */
export function enterable(status: string, offered: readonly Entry[]) {
  return offered.length > 0 && status !== 'draft' && !ENDED.includes(status)
}

/** The entry the dialog opens on: the one asked, else the residence address as drawn, else the
 * first offered. */
export function entryOf(asked: string | undefined, offered: readonly Entry[]) {
  return (
    offered.find((e) => e.key === asked) ??
    offered.find((e) => e.key === 'residence') ??
    offered[0] ??
    null
  )
}

/** « E-mail », « Courrier », « Téléphone » (D3 v127): a call files no piece. */
export const SOURCES = ['email', 'post', 'phone'] as const
export type Source = (typeof SOURCES)[number]
/**
 * The entries that rest on a piece take none by phone (D3, 01/12/2026: « Ces entrées partent
 * d'une pièce : sans elle, il n'y a rien à saisir »): « Téléphone » is not offered for them.
 */
const FROM_A_PIECE: readonly string[] = ['identity', 'bank', 'piece']
export const sourcesOf = (entryKey: string): readonly Source[] =>
  FROM_A_PIECE.includes(entryKey) ? SOURCES.filter((s) => s !== 'phone') : SOURCES
/** Whom the person spoke with on the phone (`core`'s `CALLEES`). */
export const CALLEES = ['client', 'adviser'] as const
/** « À », an hour of the day as `core` keeps it. */
const HOUR = /^([01]\d|2[0-3]):[0-5]\d$/

/**
 * Whether « {adviser}, son conseiller » can be whom staff spoke with: an order an adviser follows.
 * A direct order may name the holder's referent adviser; the call is still the holder's.
 */
export const adviserCallable = (s: { channel?: string | null; adviserUserId?: string | null }) =>
  s.channel !== 'direct' && !!s.adviserUserId

/** An address as the file keeps it (`core`'s `address`). */
export type Address = {
  line1: string
  line2?: string
  postalCode: string
  city: string
  country: string
}

const text = (v: unknown) => (typeof v === 'string' ? v : '')

/** The address an entry shows as « aujourd'hui », from the block's current data. */
export function addressIn(entry: Entry, data: Record<string, unknown> | null): Address | null {
  if (!entry.address || !data) return null
  const a = data[entry.address]
  if (typeof a !== 'object' || a === null) return null
  const r = a as Record<string, unknown>
  if (!text(r.line1) && !text(r.city)) return null
  return {
    line1: text(r.line1),
    line2: text(r.line2) || undefined,
    postalCode: text(r.postalCode),
    city: text(r.city),
    country: text(r.country),
  }
}

/** The longest reason `core` keeps (`REASON_MAX`). */
export const REASON_MAX = 1000

export type Posted = {
  entry: string
  source: string
  documentId: string
  /**
   * The piece whose reading the entry took (`core` #344, `readingOf`): its own `documentId` when
   * the reading proposed values for it, else empty.
   */
  readingOf?: string
  /** BO-94's longest ages of a proof of address, in months (`file-choices`). */
  proofMonths?: ProofMonths
  /** A card's other side, dropped as its own piece (D3 v137 `-identite-recto`). */
  otherSide?: { documentId: string; side: string }
  received: string
  reason: string
  /** The entry's own fields, by the block's names (`line1`, `phone`, `incomeBand`…). */
  fields: Record<string, string>
  /** « D'où vient principalement son patrimoine ? »: the boxes ticked. */
  origins: readonly string[]
  /** The countries of tax residence, in their order. */
  residences?: readonly Residence[]
  /** « Identité et pièce d'identité »: its fields, posted as `id.{name}`. */
  identity?: Partial<IdentityTyped>
  /** « Coordonnées bancaires »: its fields, posted as `bank.{name}`. */
  bank?: Partial<BankTyped>
  /** « Une pièce reçue, sans champ »: « Titre dans ses documents » (D3 v136 `-piece`). */
  title?: string
}

/**
 * The block's data an entry sends, merged into its current data so that the rest of the block
 * stays as it is, or the first field it misses. The lists of BO-94 (bands, sectors) are
 * `core`'s to check.
 */
function entryData(
  entry: Entry,
  posted: Posted,
  current: Record<string, unknown>,
  piece: { source: Source; receivedOn: string; today: string },
): { data: Record<string, unknown>; title?: string } | { error: string } {
  const f = (name: string) => (posted.fields[name] ?? '').trim()
  const data: Record<string, unknown> = { ...current }
  switch (entry.form) {
    case 'address': {
      if (!entry.address) return { error: 'invalid' }
      const address = {
        line1: f('line1'),
        line2: f('line2'),
        postalCode: f('postalCode'),
        city: f('city'),
        country: f('country'),
      }
      for (const field of ['line1', 'postalCode', 'city', 'country'] as const) {
        if (!address[field]) return { error: `invalid.${field}.required` }
      }
      const { line2, ...rest } = address
      data[entry.address] = line2 ? { ...rest, line2 } : rest
      // The proof the piece carries, when the reading found one (D3 v137 `-justificatif`).
      if (entry.key === 'residence' && (f('proofType') || f('proofDate'))) {
        const proof = proofData(
          { proofType: f('proofType'), proofDate: f('proofDate') },
          { documentId: posted.documentId, ...piece },
          posted.proofMonths ?? proofMonthsOf(null),
        )
        if ('error' in proof) return proof
        if (proof.proof) data.proof = proof.proof
      }
      // A tax address apart is no longer the residence's.
      if (entry.address === 'taxAddress') data.sameAddress = false
      return { data }
    }
    case 'phone': {
      if (!f('phone')) return { error: 'invalid.phone.required' }
      // « Au format international » (D3 v128 `-mobile`), as `core` checks it (`international_format`):
      // a number `core` would save with a blocking point, or the mask the back office reads, is
      // refused here.
      const phone = f('phone').replace(/[\s.-]/g, '')
      // The kit's check (a mobile of the country the number names), then `core`'s rule.
      if (phoneProblem(phoneValueOf(phone)) !== null || !PHONE.test(phone))
        return { error: 'invalid.phone.invalid' }
      data.phone = phone
      return { data }
    }
    case 'work': {
      const status = WORK_STATUSES.find((s) => s === f('professionalStatus'))
      if (!status) return { error: 'invalid.professionalStatus.required' }
      if (!f('profession')) return { error: 'invalid.profession.required' }
      data.professionalStatus = status
      data.profession = f('profession')
      // The sector goes for « Sans activité » and « Étudiante »; the company is a director's.
      if (NO_SECTOR.includes(status)) delete data.sector
      else if (!f('sector')) return { error: 'invalid.sector.required' }
      else data.sector = f('sector')
      if (status !== 'executive') delete data.company
      else if (!f('company')) return { error: 'invalid.company.required' }
      else data.company = f('company')
      return { data }
    }
    case 'means': {
      for (const [field] of BAND_FIELDS) {
        if (!f(field)) return { error: `invalid.${field}.required` }
        data[field] = f(field)
      }
      return { data }
    }
    case 'origin': {
      const origins = ORIGINS.filter((o) => posted.origins.includes(o))
      if (origins.length === 0) return { error: 'invalid.sourceOfFunds.required' }
      data.sourceOfFunds = origins
      // « Autre » opens a field to say what (D3 v128 `-origine`).
      if (!origins.includes('other')) delete data.sourceOfFundsDetail
      else if (!f('sourceOfFundsDetail')) return { error: 'invalid.sourceOfFundsDetail.required' }
      else data.sourceOfFundsDetail = f('sourceOfFundsDetail')
      return { data }
    }
    case 'identity': {
      const other = posted.otherSide
      const side = other && (['front', 'back'] as const).find((s) => s === other.side)
      if (other?.documentId && (!side || other.documentId === posted.documentId)) {
        return { error: 'invalid' }
      }
      const named = {
        documentId: posted.documentId,
        ...piece,
        ...(other?.documentId && side ? { other: { documentId: other.documentId, side } } : {}),
      }
      return identityData(posted.identity ?? {}, current, named, piece.today)
    }
    case 'bank':
      return bankData(posted.bank ?? {}, current, { documentId: posted.documentId, ...piece })
    case 'none': {
      // The piece alone: no field of the file, the title she reads in her documents.
      const titled = pieceTitle(posted.title)
      return 'error' in titled ? titled : { data: {}, title: titled.title }
    }
    case 'tax': {
      const rows = posted.residences ?? []
      if (rows.length === 0) return { error: 'invalid.residences.required' }
      if (rows.length > MAX_RESIDENCES) return { error: 'invalid.residences.too_many' }
      const residences: Record<string, string>[] = []
      for (const row of rows) {
        const country = row.country.trim()
        if (!country) return { error: 'invalid.residence.country.required' }
        // A country once: two rows of one country would leave the file two numbers to choose from.
        if (residences.some((r) => r.country === country)) {
          return { error: 'invalid.residence.country.duplicate' }
        }
        if (row.mode === 'none') {
          const reason = NO_TIN_REASONS.find((r) => r === row.reason)
          if (!reason) return { error: 'invalid.residence.reason.required' }
          // « Autre raison » opens « Précisez la raison » (D3 v132, D1 `ResidenceFiscalePays`).
          if (reason !== 'other') residences.push({ country, noTinReason: reason })
          else if (!row.other.trim()) return { error: 'invalid.residence.other.required' }
          else residences.push({ country, noTinReason: reason, noTinOther: row.other.trim() })
          continue
        }
        // France's number loses its spaces (INV-44, rule 3); another keeps the form it was given.
        const tin = country === 'FR' ? row.tin.replace(/\s/g, '') : row.tin.trim()
        if (!tin) return { error: 'invalid.residence.tin.required' }
        // INV-44, rule 3: 13 digits for France, as `core` checks it (`tin_format`).
        if (country === 'FR' && !/^\d{13}$/.test(tin))
          return { error: 'invalid.residence.tin.format' }
        residences.push({ country, tin })
      }
      data.residences = residences
      return { data }
    }
    default:
      return { error: 'invalid' }
  }
}

/**
 * What « Enregistrer la saisie » sends `core`, or what the form misses, first missing first:
 * - the source, and the piece received by e-mail or post (filed before, `documentId`);
 * - « Reçu le », a day not after today;
 * - the entry's fields (`entryData`), merged into the block's current data;
 * - the reason, required, at most 1,000 characters.
 * The piece alone (`piece`) writes no block: `core` publishes it, under the title she reads.
 */
export function enterBody(
  posted: Posted,
  offered: readonly Entry[],
  current: Record<string, unknown> | null,
  today: string,
  /** The hour in Paris now (`HH:MM`): a call today is not after it, as `core` checks it. */
  now = '23:59',
):
  | {
      kind: string | null
      body: {
        data: Record<string, unknown>
        source: Source
        receivedAt: string
        reason: string
        /** By e-mail or post: the piece received, which the save publishes (`core` #344). */
        documentId?: string
        /** The same piece, when its reading proposed the values saved: `ai_proposal_accepted`. */
        readingOf?: string
        /** By phone (D3 v127 `-telephone`): whom and when, on the day `receivedAt` gives. */
        callee?: (typeof CALLEES)[number]
        calledAt?: string
        /** The piece alone (D3 v136 `-piece`): the title she reads in her documents. */
        title?: string
      }
    }
  | { error: string } {
  const entry = offered.find((e) => e.key === posted.entry)
  if (!entry) return { error: 'invalid' }
  const source = sourcesOf(entry.key).find((s) => s === posted.source)
  if (!source) return { error: 'invalid.source.required' }
  // An e-mail or a letter comes with its piece, filed first; a call with whom and when.
  const call = source === 'phone'
  if (!call && !posted.documentId) return { error: 'invalid.document.required' }
  const callee = CALLEES.find((c) => c === posted.fields.callee)
  if (call && !callee) return { error: 'invalid.callee.required' }
  // On a call, the day is « Appel du », and its refusals say so.
  const day = call ? 'calledOn' : 'receivedAt'
  if (!posted.received.trim()) return { error: `invalid.${day}.required` }
  const receivedAt = typedToDay(posted.received)
  if (!receivedAt) return { error: `invalid.${day}.invalid` }
  if (receivedAt > today) return { error: `invalid.${day}.future` }
  const calledAt = (posted.fields.calledAt ?? '').trim()
  if (call && !calledAt) return { error: 'invalid.calledAt.required' }
  if (call && !HOUR.test(calledAt)) return { error: 'invalid.calledAt.invalid' }
  if (call && receivedAt === today && calledAt > now) return { error: 'invalid.calledAt.future' }
  const made = entryData(entry, posted, current ?? {}, { source, receivedOn: receivedAt, today })
  if ('error' in made) return made
  const { data } = made
  const reason = posted.reason.trim()
  if (!reason) return { error: 'invalid.reason_required' }
  if (reason.length > REASON_MAX) return { error: 'invalid.reason.too_long' }
  return {
    kind: entry.block,
    body: {
      data,
      source,
      receivedAt,
      reason,
      // The piece the entry rests on, held by `core` until this save publishes it (#344).
      ...(call ? {} : { documentId: posted.documentId }),
      // A reading is of the piece the save names, never of another (`core` #344, `readingOf`).
      ...(!call &&
      READ_FOR.includes(posted.entry) &&
      posted.readingOf &&
      posted.readingOf === posted.documentId
        ? { readingOf: posted.readingOf }
        : {}),
      ...(call && callee ? { callee, calledAt } : {}),
      ...(made.title ? { title: made.title } : {}),
    },
  }
}

export type { Reading } from './enter-reading'

/**
 * The reading's outcome as the dialog shows it (D3 v127): read, with the address and the day
 * it gives (`-envoye`); nothing read (`-echec`); the engine unavailable (`-indispo`).
 */
export function readingState(
  answer: { status: number; body: Partial<Reading> & { error?: string } } | null,
): { state: 'read'; reading: Reading } | { state: 'empty' } | { state: 'unavailable' } {
  if (answer?.status !== 200 || !answer.body.documentId) return { state: 'unavailable' }
  const reading = answer.body as Reading
  // Nothing read: no address, no day, and none of the values `core` counts (`read`).
  if (!reading.address && !reading.sentOn && !(reading.read > 0)) return { state: 'empty' }
  return { state: 'read', reading }
}

/** « Pays » as the dialog opens (D3 v127 `-depot`: « France »). */
export const FIRST_COUNTRY = 'FR'

/** The fields of an address as the dialog holds them, and « Reçu le ». */
/** What the dialog's fields hold, by the block's names, « Reçu le » included. */
export const TYPED_KEYS = [
  'line1',
  'line2',
  'postalCode',
  'city',
  'country',
  'received',
  'phone',
  'professionalStatus',
  'profession',
  'sector',
  'company',
  'incomeBand',
  'netWealthBand',
  'financialAssetsBand',
  'debtServiceBand',
  'sourceOfFundsDetail',
  'proofType',
  'proofDate',
  'callee',
  'calledAt',
] as const
export type TypedKey = (typeof TYPED_KEYS)[number]
export type Typed = Record<TypedKey, string>

/**
 * What an entry's form starts from: the block's current answers where the entry changes some of
 * a set (the situation, the four bands, the origins), nothing for a new address or number.
 */
export function startOf(
  entry: Pick<Entry, 'form'>,
  data: Record<string, unknown> | null,
): { fields: Partial<Typed>; origins: string[]; residences?: Residence[] } {
  const d = data ?? {}
  const pick = (keys: readonly TypedKey[]) =>
    Object.fromEntries(keys.filter((k) => typeof d[k] === 'string').map((k) => [k, d[k]]))
  if (entry.form === 'work') {
    return { fields: pick(['professionalStatus', 'profession', 'sector', 'company']), origins: [] }
  }
  if (entry.form === 'means') {
    return { fields: pick(BAND_FIELDS.map(([field]) => field)), origins: [] }
  }
  if (entry.form === 'origin') {
    const origins = Array.isArray(d.sourceOfFunds)
      ? ORIGINS.filter((o) => (d.sourceOfFunds as unknown[]).includes(o))
      : []
    return { fields: pick(['sourceOfFundsDetail']), origins }
  }
  if (entry.form === 'tax') return { fields: {}, origins: [], residences: residencesIn(d) }
  return { fields: {}, origins: [] }
}

/**
 * The country of the tax address (INV-44, rule 8): its own when the file keeps one apart
 * (`sameAddress` false), else the residence's; null when the file holds neither.
 */
export function taxCountryOf(
  tax: Record<string, unknown> | null,
  contact: Record<string, unknown> | null,
): string | null {
  const entry = (key: string) => ENTRIES.find((e) => e.key === key) as Entry
  const address =
    tax?.sameAddress === false
      ? addressIn(entry('tax_address'), tax)
      : addressIn(entry('residence'), contact)
  return address?.country || null
}

/** The countries of tax residence the file holds, as the dialog holds them. */
export function residencesIn(data: Record<string, unknown> | null): Residence[] {
  const rows = Array.isArray(data?.residences) ? (data.residences as unknown[]) : []
  return rows.slice(0, MAX_RESIDENCES).flatMap((row) => {
    if (typeof row !== 'object' || row === null) return []
    const r = row as Record<string, unknown>
    const noTin = text(r.noTinReason)
    return [
      {
        country: text(r.country),
        mode: noTin ? ('none' as const) : ('tin' as const),
        tin: text(r.tin),
        reason: noTin,
        other: text(r.noTinOther),
      },
    ]
  })
}

/**
 * The fields a reading fills (D3 v127 `-lecture`: « Les champs se remplissent à la fin de la
 * lecture. Vous pouvez aussi les saisir sans attendre. »): only those still empty, so that what
 * the person typed meanwhile stays. « Reçu le » takes the day an e-mail was sent.
 */
export function prefilled(typed: Typed, reading: Reading, source: Source): Typed {
  const a = reading.address
  const keep = (now: string, read: string | null | undefined) => (now.trim() ? now : (read ?? now))
  return {
    ...typed,
    line1: keep(typed.line1, a?.line1),
    line2: keep(typed.line2, a?.line2),
    postalCode: keep(typed.postalCode, a?.postalCode),
    city: keep(typed.city, a?.city),
    // « Pays » starts at France (D3 v127 `-depot`): the country read replaces it while no other
    // line of the address was typed.
    country:
      a?.country && !typed.line1.trim() && !typed.postalCode.trim() && !typed.city.trim()
        ? a.country
        : keep(typed.country, a?.country),
    // An e-mail arrives the day it is sent (D3 v127 `-envoye`); a letter's date is not the day
    // it came, so « Reçu le » waits for the person. A call is read nothing.
    received: keep(
      typed.received,
      source === 'email' && reading.sentOn ? typedDay(reading.sentOn) : null,
    ),
    // The proof of address the piece carries (D3 v137 `-justificatif`).
    proofType: keep(typed.proofType, reading.proof?.type),
    proofDate: keep(typed.proofDate, reading.proof?.date ? typedDay(reading.proof.date) : null),
  }
}

/**
 * What the reading gave, as the file's row counts it: « 1 adresse et 1 date lues », « 1 adresse
 * et 1 justificatif de domicile lus » (D3 v137 `-justificatif`).
 */
export function readCount(reading: Pick<Reading, 'address' | 'sentOn' | 'proof'>) {
  const base =
    reading.address && reading.sentOn
      ? ('both' as const)
      : reading.address
        ? ('address' as const)
        : reading.sentOn
          ? ('date' as const)
          : null
  if (!proofRead(reading)) return base ?? 'date'
  return base ? (`${base}.proof` as const) : ('proof' as const)
}
export const READ_COUNTS = [
  'both',
  'address',
  'date',
  'both.proof',
  'address.proof',
  'date.proof',
  'proof',
] as const

/** An address on one line: « 8 rue des Tanneurs, 69005 Lyon, France ». */
export function addressText(
  a: { [K in keyof Address]?: string | null },
  countryName: (iso2: string) => string,
) {
  return [
    a.line1,
    a.line2,
    [a.postalCode, a.city].filter(Boolean).join(' '),
    a.country ? countryName(a.country) : null,
  ]
    .filter((part) => !!part)
    .join(', ')
}
