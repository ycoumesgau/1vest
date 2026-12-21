import { countryOf } from '@1vest/places'
import { and, desc, eq, inArray, isNull } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { parisDay } from '../documents/received'
import type { Storage } from '../documents/storage'
import { proposedRib, type RibRead } from '../files/bank-reading'
import {
  BANDS,
  type Choices,
  PROFESSIONAL_STATUSES,
  PROOF_TYPES,
  SECTORS,
  WEALTH_ORIGINS,
} from '../files/fields'
import { IDENTITY_SIDES, type IdentityRead, proposedIdentity } from '../files/identity-reading'

export { IDENTITY_SIDES }

import { fileSettings } from '../files/parameters'
import { forbidden, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { record, type Writer, write } from '../write'
import { TERMINAL } from './machine'
import { ReadingUnavailable, type Scan, scanOf, spendReading } from './paper-reading'

/**
 * The automatic reading of what reached the middle office for a client of an order already sent
 * (D3 BO-21-saisir-envoye, « Lu dans l'e-mail : Nouvelle adresse … Envoyé le … »): the e-mail or
 * the letter, filed first as a document of the holder, read by the engine of the paper form
 * (#243) to pre-fill « Nouvelle adresse » and « Reçu le ». The middle office checks before it
 * saves the block (`files/blocks.ts`, `source`, `receivedAt`, `reason`); nothing is written to
 * her file here. It reads the residence address (BO-21-saisir-envoye), and for D3 v128 the
 * mobile, the professional situation, the four bands and the origin of the wealth, each in the
 * list its block accepts (BO-94's), and for D3 v130 a proof of address it carries (kind, date,
 * in her name, at the new address), or nothing when the piece does not say it.
 */
export const RECEIVED_CATEGORY = 'correspondence'
/** The line of a reading's proposal, staff-only: the document, the day, never the address. */
export const RECEIVED_PROPOSED = 'subscription.received_proposed'

export type ReceivedAddress = {
  line1: string | null
  line2: string | null
  postalCode: string | null
  city: string | null
  /** ISO 3166-1 alpha-2, the file's codes; null when the engine gave none it knows. */
  country: string | null
}
/** What block `wealth_and_source_of_funds` would take, by its keys; null when not read. */
export type ReceivedSituation = {
  professionalStatus: string | null
  profession: string | null
  sector: string | null
  /** The employer or the firm, as written (« Entreprise »). */
  company: string | null
  incomeBand: string | null
  netWealthBand: string | null
  financialAssetsBand: string | null
  debtServiceBand: string | null
  /** The origins read, none when none is (the block's `choices`). */
  sourceOfFunds: string[]
  sourceOfFundsDetail: string | null
}
/** A proof of address the letter carries (D3 v130 BO-21-saisir-justificatif), as read. */
export type ReceivedProofRead = {
  type: string | null
  date: string | null
  /** The name and the address the proof is in, as written. */
  name: string | null
  line1: string | null
  postalCode: string | null
  city: string | null
}
/**
 * What the reading proposes for block `contact`'s `proof`: its kind among `PROOF_TYPES`, its
 * date, and whether it is in her name and at the address entered, or else the new address read
 * (INV-42, rule 3); a check is null when one side is not known. The name and the address the
 * proof is in, as written, are given beside (D3 v138 BO-21-saisir-justificatif-etats cites them
 * when they differ): staff opened the piece, nothing new is shown.
 */
export type ReceivedProof = {
  type: string | null
  date: string | null
  nameMatches: boolean | null
  addressMatches: boolean | null
  name: string | null
  line1: string | null
  postalCode: string | null
  city: string | null
}
/** What a piece received holds, page by page (« 2 pages : une lettre et une facture »). */
export const RECEIVED_PARTS = [
  'letter',
  'invoice',
  'tax_notice',
  'insurance_certificate',
  'identity',
  'rib',
  'other',
] as const
/** The sentences read that carry the situation and the origin of the wealth, word for word. */
export type ReceivedQuotes = { situation: string | null; origin: string | null }
/** A tax notice's year and the year of the income it taxes (« Avis de 2026 sur les revenus de 2025 »). */
export type ReceivedTaxNotice = { noticeYear: number | null; incomeYear: number | null }
export type ReceivedContents = { pageCount: number | null; parts: string[] }
export type ReceivedRead = {
  /** The day the message was sent or the letter dated, `YYYY-MM-DD`; null when not read. */
  sentOn: string | null
  /** The hour written beside it, `HH:MM`, and the offset from UTC written with it, `±HH:MM`. */
  sentTime?: string | null
  sentOffset?: string | null
  quotes?: Partial<ReceivedQuotes> | null
  taxNotice?: Partial<ReceivedTaxNotice> | null
  contents?: { pageCount?: number | null; parts?: string[] | null } | null
  address: ReceivedAddress | null
  /** Block `contact`'s `phone`, international (`+33…`). */
  phone?: string | null
  situation?: ReceivedSituation | null
  proof?: ReceivedProofRead | ReceivedProof | null
  /** Block `tax_residence`'s countries, each with its number when one is written (#340). */
  residences?: ReceivedResidence[] | null
  /**
   * Block `identity`'s piece and person, as `files/identity-reading.ts` reads them (D3 v133), and
   * the sides received.
   */
  identity?: (IdentityRead & { sides?: string | null }) | null
  /** Block `bank_details`' account, as `files/bank-reading.ts` reads it (D3 v133). */
  rib?: RibRead | null
}
/** A country of tax residence read (ISO alpha-2), with its tax number or none. */
export type ReceivedResidence = { country: string; tin: string | null }
/**
 * What a reading answers: every field, the proof checked, the hour as an instant; and, for the
 * back office's eyes only, what helps it check them: the sentences quoted, the tax notice's years,
 * what the piece holds and the identity piece's sides. None of these is on the line.
 */
export type ReceivedProposal = Required<
  Omit<ReceivedRead, 'proof' | 'sentTime' | 'sentOffset' | 'quotes' | 'taxNotice' | 'contents'>
> & {
  proof: ReceivedProof | null
  /** The instant the message was sent, ISO 8601 with its offset (Paris' when none is written). */
  sentAt: string | null
  identity: (IdentityRead & { sides: string | null }) | null
  quotes: ReceivedQuotes
  taxNotice: ReceivedTaxNotice | null
  contents: ReceivedContents
}
/** The codes the engine may give, as the blocks accept them now (BO-94's bands and sectors). */
export type ReceivedLists = {
  professionalStatuses: readonly string[]
  sectors: readonly string[]
  bands: Choices['bands']
  origins: readonly string[]
}
export type ReceivedEngine = {
  received(scan: Scan, lists: ReceivedLists): Promise<ReceivedRead>
}

/** The lists of the blocks a save checks (`files/blocks.ts`), read once for the reading. */
export async function receivedLists(db: Database): Promise<ReceivedLists> {
  const settings = await fileSettings(db)
  return {
    professionalStatuses: PROFESSIONAL_STATUSES,
    sectors: settings.sectors.codes,
    bands: settings.bands,
    origins: WEALTH_ORIGINS,
  }
}
/** The defaults, for a caller with no database (tests of the shapes). */
export const DEFAULT_LISTS: ReceivedLists = {
  professionalStatuses: PROFESSIONAL_STATUSES,
  sectors: SECTORS,
  bands: BANDS,
  origins: WEALTH_ORIGINS,
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/
const line = (v: unknown, max: number) =>
  typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ').slice(0, max) : null

const oneOf = (v: unknown, list: readonly string[]) =>
  typeof v === 'string' && list.includes(v) ? v : null

/**
 * A mobile as block `contact` keeps it: international, digits only after `+` (`fields.ts`). A
 * French mobile written nationally (« 06 12 34 56 78 ») is the same number with `+33`, and the
 * « (0) » of « +33 (0)6 … » is dropped. Any other national number is none: a landline is no
 * mobile, « 0475 … » may be Belgian, and an overseas mobile (« 0692 … ») is not `+33`. A national number is French only when the address read
 * is in France or gives no country: « 079 123 45 67 » on a letter from Switzerland is none. A
 * French number given internationally must be a mobile (`+336`, `+337`); a number of another
 * country, given internationally, is taken as written.
 */
export function proposedPhone(v: unknown, country: string | null = null): string | null {
  if (typeof v !== 'string') return null
  const compact = v
    .replace(/[\s.()-]/g, '')
    .replace(/^00/, '+')
    .replace(/^\+330/, '+33')
  // An overseas mobile (« 0692 … » in Réunion, 069x, 0639) has its own country code, not +33.
  if (/^0(69|639)/.test(compact)) return null
  const french = country === null || country === 'FR'
  const international = french && /^0[1-9]\d{8}$/.test(compact) ? `+33${compact.slice(1)}` : compact
  if (!/^\+\d{6,15}$/.test(international)) return null
  return international.startsWith('+33') && !/^\+33[67]\d{8}$/.test(international)
    ? null
    : international
}

/**
 * The countries of tax residence read (#340, D3 v132 BO-21-saisir-fiscal), as block
 * `tax_residence` keeps them: a country the file knows, once, at most five, its number trimmed
 * and cut to 40, a French one only of 13 digits (INV-44, rule 3: a misread digit is never
 * proposed); null when none is read.
 */
export function proposedResidences(read: unknown): ReceivedResidence[] | null {
  if (!Array.isArray(read)) return null
  const kept: ReceivedResidence[] = []
  for (const r of read as { country?: unknown; tin?: unknown }[]) {
    const country = typeof r?.country === 'string' ? r.country.trim().toUpperCase() : ''
    if (!countryOf(country) || kept.some((k) => k.country === country)) continue
    const tin = line(r.tin, 40)
    kept.push({
      country,
      tin: country === 'FR' && tin && !/^\d{13}$/.test(tin.replace(/\s/g, '')) ? null : tin,
    })
    if (kept.length === 5) break
  }
  return kept.length > 0 ? kept : null
}

/** The situation in block `wealth_and_source_of_funds`'s lists; null when nothing is read. */
export function proposedSituation(
  read: Partial<ReceivedSituation> | null | undefined,
  lists: ReceivedLists,
): ReceivedSituation | null {
  if (!read) return null
  const origins = Array.isArray(read.sourceOfFunds)
    ? [...new Set(read.sourceOfFunds.filter((o) => lists.origins.includes(o)))]
    : []
  const situation: ReceivedSituation = {
    professionalStatus: oneOf(read.professionalStatus, lists.professionalStatuses),
    profession: line(read.profession, 100),
    sector: oneOf(read.sector, lists.sectors),
    company: line(read.company, 200),
    incomeBand: oneOf(read.incomeBand, lists.bands.income),
    netWealthBand: oneOf(read.netWealthBand, lists.bands.netWealth),
    financialAssetsBand: oneOf(read.financialAssetsBand, lists.bands.financialAssets),
    debtServiceBand: oneOf(read.debtServiceBand, lists.bands.debtService),
    sourceOfFunds: origins,
    sourceOfFundsDetail: line(read.sourceOfFundsDetail, 500),
  }
  return fieldsOf(situation) > 0 ? situation : null
}

/** A proposal with at least one value, else none. */
const someOf = <T extends Record<string, unknown>>(v: T): T | null =>
  Object.values(v).some((x) => x !== null) ? v : null
/** How many values a proposal gives. */
const valuesOf = (v: Record<string, unknown> | null | undefined) =>
  v ? Object.values(v).filter((x) => x !== null).length : 0

/** How many fields a situation gives: each value read, the origins as one. */
const fieldsOf = (s: ReceivedSituation | null | undefined) =>
  s ? Object.values(s).filter((v) => (Array.isArray(v) ? v.length > 0 : v !== null)).length : 0

/** Lower case, no accents, letters and digits only, one space: how two writings compare. */
const plain = (v: string) =>
  v
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/** Whether the proof is in her name: her last name and her first first name, as words. */
export function nameMatches(
  written: string | null,
  person: { firstNames: string; lastName: string } | null,
): boolean | null {
  if (!written?.trim() || !person) return null
  const words = new Set(plain(written).split(' '))
  const first = plain(person.firstNames).split(' ')[0] ?? ''
  const last = plain(person.lastName)
  return words.has(first) && last.split(' ').every((w) => words.has(w))
}

/** The address entered, as the check reads it: a street and a postal code, or none. */
function entered(v: { line1?: unknown; postalCode?: unknown } | null | undefined) {
  const line1 = line(v?.line1, 200)
  const postalCode = line(v?.postalCode, 20)
  return line1 && postalCode ? { line1, line2: null, postalCode, city: null, country: null } : null
}

/** Whether the proof is at the address: the same postal code and street line. */
export function addressMatches(
  proof: { line1: string | null; postalCode: string | null },
  address: ReceivedAddress | null,
): boolean | null {
  if (!address?.postalCode || !address.line1 || !proof.postalCode || !proof.line1) return null
  return (
    plain(proof.postalCode) === plain(address.postalCode) &&
    plain(proof.line1) === plain(address.line1)
  )
}

/** The proof in block `contact`'s shapes; null when nothing of one is read. */
export function proposedProof(
  read: Partial<ReceivedProofRead> | null | undefined,
  address: ReceivedAddress | null,
  person: { firstNames: string; lastName: string } | null,
  today: string,
): ReceivedProof | null {
  if (!read) return null
  const day = typeof read.date === 'string' && ISO_DAY.test(read.date) ? read.date : null
  const real = day && new Date(`${day}T00:00:00Z`).toISOString().startsWith(day) ? day : null
  const written = {
    name: line(read.name, 200),
    line1: line(read.line1, 200),
    postalCode: line(read.postalCode, 20),
    city: line(read.city, 100),
  }
  const proof: ReceivedProof = {
    type: oneOf(read.type, PROOF_TYPES),
    date: real && real <= today ? real : null,
    nameMatches: nameMatches(written.name, person),
    addressMatches: addressMatches(written, address),
    ...written,
  }
  return proof.type || proof.date ? proof : null
}

/** Paris' offset from UTC at a Paris day and hour, `±HH:MM`. */
function parisOffset(day: string, time: string): string {
  const at = (instant: number) => {
    const name = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Paris',
      timeZoneName: 'longOffset',
    })
      .formatToParts(new Date(instant))
      .find((p) => p.type === 'timeZoneName')?.value
    const o = /^GMT([+-])(\d{2}):(\d{2})$/.exec(name ?? '')
    return o ? (o[1] === '-' ? -1 : 1) * (Number(o[2]) * 60 + Number(o[3])) : 0
  }
  // The hour is Paris': its offset is the one in force at the instant it names, found from the
  // offset at the same hour taken as UTC, then once more (right on the days the clocks change).
  const local = Date.parse(`${day}T${time}:00Z`)
  const minutes = at(local - at(local) * 60_000)
  const sign = minutes < 0 ? '-' : '+'
  const abs = Math.abs(minutes)
  return `${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`
}

/**
 * The instant the message was sent: its day kept, the hour written (`9:02`, `09h02`), and the
 * offset written with it (from -12:00 to +14:00, as zones go), else Paris'; never after now. Null
 * when no hour is read, or when an offset is written that is none of these (« EST »): the hour
 * would be wrong by as much.
 */
export function proposedSentAt(
  day: string | null,
  time: unknown,
  offset: unknown,
  now: Date,
): string | null {
  const hm = typeof time === 'string' ? /^(\d{1,2})[:hH](\d{2})$/.exec(time.trim()) : null
  if (!day || !hm || Number(hm[1]) > 23 || Number(hm[2]) > 59) return null
  const clock = `${hm[1]?.padStart(2, '0')}:${hm[2]}`
  // « +0100 », « GMT+1 », « UTC », « Z »: as written; none written is Paris'.
  const said = typeof offset === 'string' ? offset.trim().toUpperCase() : ''
  const written = /^(?:UTC|GMT)?([+-])(\d{1,2})(?::?(\d{2}))?$/.exec(said)
  const minutes = Number(written?.[2]) * 60 + Number(written?.[3] ?? 0)
  const zone = !said
    ? parisOffset(day, clock)
    : ['Z', 'UTC', 'GMT'].includes(said)
      ? '+00:00'
      : written &&
          Number(written[3] ?? 0) < 60 &&
          minutes <= (written[1] === '+' ? 14 * 60 : 12 * 60)
        ? `${written[1]}${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
        : null
  if (!zone) return null
  const at = `${day}T${clock}:00${zone}`
  return new Date(at).getTime() <= now.getTime() ? at : null
}

/**
 * The sentence quoted as read, only trimmed: « telle quelle », or none when blank or longer than
 * 300 characters (a sentence cut is no longer the one read).
 */
const quote = (v: unknown) => {
  const said = typeof v === 'string' ? v.trim() : ''
  return said && said.length <= 300 ? said : null
}

/** A year written as digits, in the range a notice of this house can bear. */
const yearOf = (v: unknown, thisYear: number) => {
  const n = typeof v === 'string' && /^\d{4}$/.test(v.trim()) ? Number(v) : v
  return typeof n === 'number' && Number.isInteger(n) && n >= 1990 && n <= thisYear ? n : null
}

/**
 * A tax notice's years: the notice's up to this one, the income's up to last year and before the
 * notice's (a notice taxes a past year's income); null when neither is read.
 */
export function proposedTaxNotice(
  read: Partial<ReceivedTaxNotice> | null | undefined,
  today: string,
): ReceivedTaxNotice | null {
  if (!read) return null
  const thisYear = Number(today.slice(0, 4))
  const noticeYear = yearOf(read.noticeYear, thisYear)
  // A notice taxes a past year's income: never this year's, never the notice's own or later.
  const income = yearOf(read.incomeYear, thisYear - 1)
  const incomeYear = income !== null && noticeYear !== null && income >= noticeYear ? null : income
  return noticeYear === null && incomeYear === null ? null : { noticeYear, incomeYear }
}

/** What the piece holds: a count of pages from 1 to 500, its parts among the list, once each. */
export function proposedContents(read: ReceivedRead['contents']): ReceivedContents {
  const pages = read?.pageCount
  const parts = Array.isArray(read?.parts) ? read.parts : []
  return {
    pageCount:
      typeof pages === 'number' && Number.isInteger(pages) && pages >= 1 && pages <= 500
        ? pages
        : null,
    parts: [...new Set(parts.filter((p) => (RECEIVED_PARTS as readonly string[]).includes(p)))],
  }
}

/** What a reading proposes, in the file's shapes: a real past day, known country, short lines. */
export function proposedReceived(
  read: ReceivedRead,
  /** The request's instant: today is its Paris day, and nothing read is after it. */
  now: Date,
  lists: ReceivedLists = DEFAULT_LISTS,
  person: { firstNames: string; lastName: string } | null = null,
  /** What was entered, which the proof is checked against before the address read. */
  typed: ReceivedAddress | null = null,
): ReceivedProposal {
  const today = parisDay(now)
  const day = typeof read.sentOn === 'string' && ISO_DAY.test(read.sentOn) ? read.sentOn : null
  const real = day && new Date(`${day}T00:00:00Z`).toISOString().startsWith(day) ? day : null
  const a = read.address
  const country = typeof a?.country === 'string' ? a.country.trim().toUpperCase() : ''
  const address: ReceivedAddress | null = a
    ? {
        line1: line(a.line1, 200),
        line2: line(a.line2, 200),
        postalCode: line(a.postalCode, 20),
        city: line(a.city, 100),
        country: countryOf(country) ? country : null,
      }
    : null
  // An address is a street or a town read: a country alone (the engine's « FR » by default) is
  // no new address.
  const any = address && (address.line1 !== null || address.city !== null)
  const kept = any ? address : null
  const sentOn = real && real <= today ? real : null
  const situation = proposedSituation(read.situation, lists)
  // D3 v133 BO-21-saisir-identite and -banque: as the file's own readings propose them.
  const identity = read.identity ? someOf(proposedIdentity(read.identity)) : null
  // A quote stands by a value read: the situation's by a status, a band…, the origin's by one.
  const { sourceOfFunds, sourceOfFundsDetail, ...rest } = situation ?? {
    sourceOfFunds: [],
    sourceOfFundsDetail: null,
  }
  return {
    sentOn,
    sentAt: proposedSentAt(sentOn, read.sentTime, read.sentOffset, now),
    address: kept,
    phone: proposedPhone(read.phone, kept?.country ?? null),
    situation,
    proof: proposedProof(read.proof as ReceivedProofRead | null, typed ?? kept, person, today),
    residences: proposedResidences(read.residences),
    identity: identity ? { ...identity, sides: oneOf(read.identity?.sides, IDENTITY_SIDES) } : null,
    rib: read.rib ? someOf(proposedRib(read.rib)) : null,
    quotes: {
      situation: valuesOf(rest) > 0 ? quote(read.quotes?.situation) : null,
      origin: sourceOfFunds.length > 0 || sourceOfFundsDetail ? quote(read.quotes?.origin) : null,
    },
    taxNotice: proposedTaxNotice(read.taxNotice, today),
    contents: proposedContents(read.contents),
  }
}

/**
 * `POST /v1/backoffice/subscriptions/{id}/received-reading` `{ documentId }`: what the engine read
 * on the message filed for the order's holder, and how many fields it gives. For a back-office
 * session that reads the order and may fill its holder's current file, on an order sent and not
 * ended (« Saisir pour le compte de », BO-21). The document is one of the holder's, of the
 * category `correspondence`, not deleted, filed by staff as it came (`email` or `post`): never a
 * piece the client or her adviser filed. `receivedAt` is the day staff gave when filing it
 * (« Reçu le »), `sentOn` the day the engine read (« Envoyé le »).
 */
export async function readReceived(
  db: Database,
  w: Writer,
  storage: Storage,
  engine: ReceivedEngine | null,
  id: string,
  input: {
    documentId?: string
    /**
     * The address the middle office entered, when it has one: the proof is checked against it
     * (INV-42, rule 3); else against the new address read in the same piece.
     */
    address?: { line1?: unknown; postalCode?: unknown } | null
  },
): Promise<
  Outcome<ReceivedProposal & { documentId: string; receivedAt: string | null; read: number }>
> {
  if (w.rights.audience !== 'backoffice') return notFound()
  const reads = await authorize(db, w.rights, 'subscription.read', { kind: 'subscription', id })
  if (!reads.allowed) return notFound()
  const [sub] = await db.select().from(t.subscription).where(eq(t.subscription.id, id))
  if (!sub?.holderId) return notFound()
  if (sub.status === 'draft' || TERMINAL.includes(sub.status)) return wrongStatus(sub.status)
  const [file] = await db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, sub.holderId), eq(t.investorFile.isCurrent, 'yes')))
  const fills =
    file && (await authorize(db, w.rights, 'file.fill', { kind: 'investor_file', id: file.id }))
  if (!fills?.allowed) return forbidden()
  const documentId = input.documentId
  const [doc] =
    documentId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(documentId)
      ? await db
          .select({ id: t.document.id })
          .from(t.document)
          .innerJoin(t.appUser, eq(t.appUser.id, t.document.uploadedBy))
          .where(
            and(
              eq(t.document.id, documentId),
              eq(t.document.holderId, sub.holderId),
              eq(t.document.category, RECEIVED_CATEGORY),
              isNull(t.document.deletedAt),
              inArray(t.document.source, ['email', 'post']),
              eq(t.appUser.audience, 'backoffice'),
            ),
          )
      : []
  if (!doc) return invalid({ documentId: 'required' })
  if (!engine) throw new ReadingUnavailable()
  const spent = await spendReading(db, w, sub, { received: doc.id })
  if (spent) return spent
  const lists = await receivedLists(db)
  // Her name, which a proof of address must bear (INV-42, rule 3).
  const [person] = await db
    .select({ firstNames: t.person.firstNames, lastName: t.person.lastName })
    .from(t.holder)
    .innerJoin(t.person, eq(t.person.id, t.holder.personId))
    .where(eq(t.holder.id, sub.holderId))
  const read = proposedReceived(
    await engine.received(await scanOf(db, storage, doc.id), lists),
    w.now,
    lists,
    person ?? null,
    entered(input.address),
  )
  // The timeline keeps forever: the line names the document and the day, never the address,
  // not even as a hash (an address can be tried back); the block saved after holds the one the
  // middle office kept.
  await write(db, (tx) =>
    record(tx, w, {
      subjectType: 'subscription',
      subjectId: sub.id,
      holderId: sub.holderId,
      action: RECEIVED_PROPOSED,
      // Whether a phone, a situation or a tax residence was read, never what: no band, origin,
      // country or number is kept here.
      after: {
        documentId: doc.id,
        sentOn: read.sentOn,
        addressRead: read.address !== null,
        phoneRead: read.phone !== null,
        situationRead: read.situation !== null,
        proofRead: read.proof !== null,
        residencesRead: read.residences !== null,
        identityRead: read.identity !== null,
        ribRead: read.rib !== null,
      },
      staffOnly: true,
    }),
  )
  const count =
    (read.sentOn ? 1 : 0) +
    (read.address ? Object.values(read.address).filter((v) => v !== null).length : 0) +
    (read.phone ? 1 : 0) +
    fieldsOf(read.situation) +
    (read.proof?.type ? 1 : 0) +
    (read.proof?.date ? 1 : 0) +
    (read.residences ?? []).reduce((n, r) => n + 1 + (r.tin ? 1 : 0), 0) +
    // The fields a block takes: the identity piece's sides, the quotes, the tax notice's years
    // and what the piece holds help check them, and are not counted.
    (read.identity ? valuesOf({ ...read.identity, sides: null }) : 0) +
    valuesOf(read.rib)
  // « Reçu le »: the day staff gave when filing it, on the document's line.
  const [added] = await db
    .select({ after: t.timelineEvent.after })
    .from(t.timelineEvent)
    .where(and(eq(t.timelineEvent.subjectId, doc.id), eq(t.timelineEvent.action, 'document.added')))
    .orderBy(desc(t.timelineEvent.occurredAt))
    .limit(1)
  const day = (added?.after as { receivedAt?: unknown } | null)?.receivedAt
  const receivedAt = typeof day === 'string' && ISO_DAY.test(day) ? day : null
  return ok({ documentId: doc.id, receivedAt, ...read, read: count })
}
