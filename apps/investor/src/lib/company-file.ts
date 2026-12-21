import type { MessageKey } from '@1vest/i18n'
import type { GraphEdge, GraphNode } from '@1vest/ui'
import type { Block, Requirement } from '@/lib/core'
import type { EntityFunds } from '@/lib/entity-funds'
import type { EntityIdentity } from '@/lib/entity-identity'
import { drawing, type EntityOwnership, markOf, percent } from '@/lib/entity-ownership'
import { type EntityPeople, nameOf } from '@/lib/entity-people'
import { ruleOf } from '@/lib/entity-people-view'
import { countryName, type EntityTax } from '@/lib/entity-tax'
import type { Texts } from '@/lib/text'

/**
 * The file of a firm's company, as its legal representative confirms and signs it in the retail
 * space (#1247, D1 (suite) v64 `SocieteDossier`, `SocieteDossierEtats`, `MSocieteDossier`): the
 * shapes of `core`'s reads (`GET holders/{id}/company-file`, `GET companies`), and the five
 * blocks as the page shows them, each value with the mark of where it comes from. Pure: the page
 * reads `core` from the server (`company-file-read.ts`) and gives the reads here.
 */

export const COMPANY_SECTIONS = [
  'identity',
  'ownership',
  'people',
  'tax',
  'funds_and_account',
] as const
export type CompanySection = (typeof COMPANY_SECTIONS)[number]
/** The order of the page (D1 `SocieteDossier`): the person's block beside the identity's. */
export const PAGE_ORDER: CompanySection[] = [
  'identity',
  'people',
  'ownership',
  'tax',
  'funds_and_account',
]
export const COMPANY_DOCUMENTS = [
  'beneficial_owners_declaration',
  'tax_self_certification',
] as const
export type CompanyDocument = (typeof COMPANY_DOCUMENTS)[number]

type Name = { userId: string | null; name: string }

export type CompanySectionView = {
  key: CompanySection
  state: 'to_confirm' | 'confirmed' | 'reported' | 'checking' | 'unchanged'
  confirmedAt: string | null
  report: { field: string; text: string; at: string; documentId: string | null } | null
  corrected: { at: string; by: Name } | null
  answer: { text: string; at: string; by: Name } | null
  transmittedAt: string | null
  onevest: { outcome: 'retained' | 'corrected'; text: string | null; at: string } | null
  changedAt: string | null
  changedBy: Name | null
  before?: {
    at: string
    by: Name | null
    approved: boolean
    changes: { kind: string; field: string; before: unknown; after: unknown }[]
  } | null
}

export type CompanyReview = {
  holderId: string
  fileId: string
  name: string
  registrationNumber: string | null
  status: string
  sentAt: string | null
  approvedAt: string | null
  preparedBy: Name | null
  signer: {
    personId: string
    name: string
    role: 'legal_representative' | 'authorised_signatory'
    powersAcceptedAt: string | null
    /** His office on the register (`president`…), for « au titre de la présidence » (#756). */
    office?: string | null
  }
  /** `approvedAt`: the approval it started from, absent from an older `core` (v70 6 a). */
  update: { openedAt: string; signs: boolean; approvedAt?: string | null } | null
  /** The update the last approval closed (D1 (suite) v70 6 c); absent from an older `core`. */
  updateApproved?: { at: string; sections: CompanySection[] } | null
  sections: CompanySectionView[]
  documents: { key: CompanyDocument; version: string; readAt: string | null }[]
  signed: { at: string; method: 'email_code' | 'face_id' } | null
  extract: {
    on: string
    documentId: string | null
    title: string | null
    readFields: string[]
    source: string | null
    receivedOn: string | null
    compared: string | null
    replaces: { on: string; legalName: string | null } | null
    /** Where it differs from the national register (D1 (suite) v70 4 a); absent from an older `core`. */
    differs?: {
      consultedAt: string
      fields: { field: 'legalName' | 'president'; read: string; register: string }[]
      agree: ('legalName' | 'president')[]
    } | null
  } | null
  lock: 'sections' | 'reports' | 'documents' | 'status' | null
  /** The register of beneficial owners against the file's: at submission, else consulted now. */
  beneficialOwners?: {
    consultedAt: string
    same: boolean
    names: string[]
    /** A difference's two sides (D1 (suite) v70 5 a); absent from an older `core`. */
    registered?: { name: string; percentageBp: number | null }[]
    declared?: { name: string; percentageBp: number | null; civility?: string | null }[]
  } | null
}

export type MyCompany = {
  holderId: string
  name: string
  fileId: string
  state: 'to_sign' | 'correction' | 'update' | 'in_review' | 'up_to_date'
  preparedBy: string | null
  sentAt: string | null
  approvedAt: string | null
  /** When 1vest accepted his powers; absent from an older `core`. */
  powersAcceptedAt?: string | null
  role: 'legal_representative' | 'authorised_signatory'
  /** His office on the register: « vous en avez la présidence » (#756). */
  office?: string | null
  changed: { section: CompanySection; at: string; by: string }[]
  /** The profile's facts (D1 (suite) v70 1 a to 2 a); absent from an older `core`. */
  corrected?: { by: string; at: string; blocks: number } | null
  answered?: { by: string; at: string; blocks: number; onevest: boolean } | null
  checking?: number
  signedAt?: string | null
  updated?: boolean
}

/** The file's statuses in which the representative still has it (`core`'s `SUBMITTABLE`). */
const WITH_HIM = ['draft', 'info_requested', 'update_due', 'restricted']
export const withHim = (status: string) => WITH_HIM.includes(status)

export type Provenance = { icon: 'document' | 'person' | 'id-card' | 'check'; text: string }
export type Row = { key: string; label: string; value: string; mark: Provenance | null }

export type BlockView = {
  key: CompanySection
  title: string
  /** `corrected`: sent back, to confirm again (« Corrigé, à confirmer »); `changed`: an update's. */
  state:
    | 'to_confirm'
    | 'corrected'
    | 'changed'
    | 'confirmed'
    | 'reported'
    | 'checking'
    | 'unchanged'
  badge: { tone: 'warning' | 'success' | 'info' | 'error'; label: string }
  rows: Row[]
  /** « Avant » and its « après » (D1 2 d, 5 b), the kit's comparison. */
  compare: {
    before: { source: string; value: string }
    after: { source: string; value: string }
  } | null
  /** The register's word under the rows (« Concorde avec le registre … », « Conforme au registre
   * des bénéficiaires effectifs »): its bold title, then its sentence. */
  note: { title: string | null; text: string } | null
  /** A plain footnote under the rows (« Vous la certifiez en signant pour la société … »). */
  footnote: string | null
  /** The rows after the note (Détention: the extract and the statutes, under the register's word). */
  pieces: Row[]
  /** « Ce qui vient de votre dossier se change dans Mon dossier investisseur. » */
  ownFile: boolean
  graph: { label: string; subject: string; nodes: GraphNode[]; edges: GraphEdge[] } | null
  /** « Ouvrir l'extrait », « Ouvrir les statuts ». */
  opens: { label: string; documentId: string }[]
  /** His report on the block (2 c), and where it stands. */
  report: { title: string; quote: string; status: string } | null
  /** The adviser's answer or 1vest's, under his report (D1 (suite) v70 3 a, 3 b). */
  answer: { title: string; quote: string | null } | null
  /** A value of the register passed on to 1vest (2 a): who, when, and why 1vest checks it. */
  transmitted: { title: string; text: string } | null
  /** The register disagrees (4 a, 5 a): the warning under the values, then what to do. */
  warning: { title: string; text: string; after: string } | null
  confirmedOn: string | null
  /** The values « Quelle information est inexacte ? » offers (2 b). */
  fields: { value: string; label: string }[]
}

/** The reads the page gives: `core`'s, as the representative may see them. */
export type CompanyReads = {
  review: CompanyReview
  blocks: (Block & { enteredByName?: string | null })[]
  requirements: Requirement[]
  identity: EntityIdentity | null
  people: EntityPeople | null
  ownership: EntityOwnership | null
  tax: EntityTax | null
  funds: EntityFunds | null
}

/** « 900 000 074 ». */
export const siren = (n: string) =>
  /^\d{9}$/.test(n) ? `${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}` : n
/** « FR76 0000 0000 … ». */
export const spacedIban = (iban: string) =>
  iban
    .replace(/\s+/g, '')
    .replace(/(.{4})/g, '$1 ')
    .trim()
/** A demo company's number: the frames say « (fictif) » after it (rule 9). */
export const fictitious = (n: string) => /^(0000|9000)/.test(n.replace(/\s/g, ''))
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null)
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/** The words of the signer's function: « au titre de la présidence » (#756). */
export function titleOf(
  review: Pick<CompanyReview, 'signer'>,
  office: string | null,
  x: Texts,
  its = false,
): string {
  const key = office && OFFICES.includes(office) ? office : review.signer.role
  return x.say(`inv.cf.${its ? 'its_title' : 'title'}.${key}` as MessageKey)
}
const OFFICES = ['president', 'chief_executive', 'manager']

/** The register's office of the signer, as « Personnes » reads it. */
export function signerOffice(reads: Pick<CompanyReads, 'people' | 'review'>): string | null {
  if (reads.review.signer.office) return reads.review.signer.office
  const p = reads.people?.persons.find((q) => q.id === reads.review.signer.personId)
  return p?.office ?? null
}

/** The origin codes a block lists, in words: « Cession d'actif et trésorerie d'exploitation ». */
function origins(v: unknown, x: Texts): string | null {
  const list = Array.isArray(v) ? v.filter((c): c is string => typeof c === 'string') : []
  const words = list.map((c) =>
    ORIGINS.includes(c) ? x.say(`inv.cf.origin.${c}` as MessageKey) : c,
  )
  if (words.length === 0) return null
  if (words.length === 1) return words[0] ?? null
  return x.say('inv.cf.origin.and', {
    first: words.slice(0, -1).join(', '),
    second: words.at(-1) ?? '',
  })
}
const ORIGINS = [
  'operating_cash',
  'asset_sale',
  'subsidiary_dividends',
  'shareholder_contribution',
  'partner_contribution',
  'borrowing',
  'loan',
  'other',
]
/** `core`'s kinds of evidence (`EVIDENCE_KINDS`), each said by `inv.cf.evidence.kind.*`. */
const EVIDENCE_KINDS = [
  'sale_certificate',
  'sale_deed',
  'notarial_deed',
  'business_sale_deed',
  'gift_or_inheritance_deed',
  'bank_statement',
  'payslip',
  'tax_notice',
  'other',
]
const KINDS = [
  'operating',
  'holding',
  'listed',
  'regulated',
  'investment_fund',
  'association',
  'other',
]

/**
 * A block's top-level value, as the row it feeds says it: the row's key and its words, or null
 * where no row shows it (the comparison then names who changed the block and when).
 */
export function changeRow(
  kind: string,
  field: string,
  value: unknown,
  x: Texts,
): { key: string; label: string; value: string | null } | null {
  const none = x.say('inv.cf.none')
  switch (`${kind}.${field}`) {
    case 'wealth_and_source_of_funds.sourceOfFunds':
      return { key: 'origin', label: x.say('inv.cf.row.origin'), value: origins(value, x) ?? none }
    case 'wealth_and_source_of_funds.sourceOfFundsDetail':
      return { key: 'details', label: x.say('inv.cf.row.details'), value: str(value) ?? none }
    case 'bank_details.iban':
      return {
        key: 'account',
        label: x.say('inv.cf.row.account'),
        value: str(value)
          ? x.say('inv.cf.row.account.value', { iban: spacedIban(String(value)) })
          : none,
      }
    case 'identity.legalName':
      return { key: 'name', label: x.say('inv.cf.row.name'), value: str(value) ?? none }
    case 'identity.registrationNumber':
      return {
        key: 'siren',
        label: x.say('inv.cf.row.siren'),
        value: str(value) ? siren(String(value)) : none,
      }
    case 'identity.entityKind':
      return {
        key: 'nature',
        label: x.say('inv.cf.row.nature'),
        value:
          typeof value === 'string' && KINDS.includes(value)
            ? x.say(`inv.cf.kind.${value}` as MessageKey)
            : none,
      }
    case 'identity.registryExtract':
      return {
        key: 'extract',
        label: x.say('inv.cf.row.extract'),
        value:
          isObject(value) && typeof value.on === 'string'
            ? x.say('inv.cf.row.extract.value', { date: x.day(value.on) })
            : none,
      }
    default:
      return null
  }
}

/** The mark of a value read on the register: on its extract if one is filed, else the register. */
function registerMark(reads: CompanyReads, x: Texts): Provenance | null {
  const on = reads.review.extract?.on
  if (on) return { icon: 'document', text: x.say('inv.cf.mark.extract', { date: x.day(on) }) }
  const consulted = reads.identity?.registry.consultedOn
  return consulted
    ? { icon: 'document', text: x.say('inv.cf.mark.register', { date: x.day(consulted) }) }
    : null
}

const entered = (name: string | null | undefined, at: string | null | undefined, x: Texts) =>
  name && at
    ? ({ icon: 'person', text: x.say('inv.cf.mark.entered', { name, date: x.day(at) }) } as const)
    : null

/** The adviser who prepared the file, by name; « » when `core` does not name him. */
const adviserOf = (reads: CompanyReads) => reads.review.preparedBy?.name || ''

function identityRows(reads: CompanyReads, x: Texts): Row[] {
  const v = reads.identity
  const rows: Row[] = []
  if (!v) return rows
  const reg = v.registry
  const mark = registerMark(reads, x)
  if (reg.legalName)
    rows.push({ key: 'name', label: x.say('inv.cf.row.name'), value: reg.legalName, mark })
  if (reg.registrationNumber)
    rows.push({
      key: 'siren',
      label: x.say('inv.cf.row.siren'),
      value: fictitious(reg.registrationNumber)
        ? x.say('inv.cf.row.siren.value', { number: siren(reg.registrationNumber) })
        : siren(reg.registrationNumber),
      mark,
    })
  if (reg.address)
    rows.push({
      key: 'seat',
      label: x.say('inv.cf.row.seat'),
      value: [
        reg.address.country === 'FR' && /^\d{5}$/.test(reg.address.postalCode)
          ? `${reg.address.city} (${reg.address.postalCode.slice(0, 2)})`
          : reg.address.city,
        countryName(reg.address.country, x),
      ]
        .filter(Boolean)
        .join(', '),
      mark,
    })
  if (reg.registeredOn)
    rows.push({
      key: 'registered',
      label: x.say('inv.cf.row.registered'),
      value: x.say('inv.cf.row.registered.value', { date: x.day(reg.registeredOn) }),
      mark,
    })
  const block = reads.blocks.find((b) => b.kind === 'identity')
  const kind = v.nature?.kind ?? str(block?.data.entityKind)
  if (kind && KINDS.includes(kind)) {
    const by = v.nature?.chosen?.by?.name ?? block?.enteredByName ?? null
    const at = v.nature?.chosen?.at ?? block?.createdAt ?? null
    rows.push({
      key: 'nature',
      label: x.say('inv.cf.row.nature'),
      value: x.say(`inv.cf.kind.${kind}` as MessageKey),
      mark:
        by && at
          ? {
              icon: 'person',
              text: x.say('inv.cf.mark.entered.activity', { name: by, date: x.day(at) }),
            }
          : null,
    })
  }
  const decided = v.categoryDecision?.value
  const proposed = v.proposal?.category
  if (decided || proposed)
    rows.push({
      key: 'category',
      label: x.say('inv.cf.row.category'),
      value: x.say(`inv.cf.category.${decided ?? proposed}` as MessageKey),
      mark: decided
        ? { icon: 'person', text: x.say('inv.cf.mark.decided') }
        : adviserOf(reads)
          ? { icon: 'person', text: x.say('inv.cf.mark.proposed', { name: adviserOf(reads) }) }
          : null,
    })
  return rows
}

/** An update's identity (D1 5 b): the values read on the new extract, said unchanged or not. */
function extractRows(reads: CompanyReads, changed: Set<string>, x: Texts): Row[] {
  const e = reads.review.extract
  if (!e) return []
  const read = (key: string) => {
    const base = x.say('inv.cf.mark.extract.short', { date: x.day(e.on) })
    return {
      icon: 'document' as const,
      text: changed.has(key) ? base : x.say('inv.cf.mark.unchanged', { mark: base }),
    }
  }
  const reg = reads.identity?.registry
  const president = reg?.officers.find((o) => o.role === 'president')?.name ?? null
  const rows: Row[] = []
  const name = reg?.legalName ?? reads.review.name
  rows.push({ key: 'name', label: x.say('inv.cf.row.name'), value: name, mark: read('name') })
  const number = reg?.registrationNumber ?? reads.review.registrationNumber
  if (number)
    rows.push({
      key: 'siren',
      label: x.say('inv.cf.row.siren'),
      value: fictitious(number)
        ? x.say('inv.cf.row.siren.value', { number: siren(number) })
        : siren(number),
      mark: read('siren'),
    })
  if (president)
    rows.push({
      key: 'president',
      label: x.say('inv.cf.row.president'),
      value: president,
      mark: read('president'),
    })
  return rows
}

function peopleRows(reads: CompanyReads, x: Texts): Row[] {
  const people = reads.people
  if (!people) return []
  const rows: Row[] = []
  const reg = registerMark(reads, x)
  const adviser = adviserOf(reads)
  const many = people.persons.length > 1
  for (const p of people.persons) {
    const me = p.id === reads.review.signer.personId
    const prefix = (label: string) =>
      many ? x.say('inv.cf.pair', { label: nameOf(p), value: label }) : label
    const functions = [
      p.office && OFFICES.includes(p.office)
        ? x.say(`inv.cf.office.${p.office}` as MessageKey)
        : p.entityFunction,
      p.representative ? x.say('inv.cf.function.representative') : null,
      p.signatory ? x.say('inv.cf.function.signatory') : null,
    ].filter((f): f is string => Boolean(f))
    if (functions.length)
      rows.push({
        key: `functions.${p.id}`,
        label: prefix(x.say('inv.cf.row.functions')),
        value: functions.join(', '),
        mark: p.office
          ? reg
          : adviser
            ? { icon: 'person', text: x.say('inv.cf.mark.deposited', { name: adviser }) }
            : null,
      })
    const c = reads.ownership?.candidates.find((q) => q.personId === p.id && !q.toValidate)
    rows.push({
      key: `owner.${p.id}`,
      label: prefix(x.say('inv.cf.row.owner')),
      value: !c
        ? x.say('inv.cf.row.owner.no')
        : c.basis === 'legal_representative'
          ? x.say('inv.cf.row.owner.rep')
          : c.shareBp !== null
            ? x.say('inv.cf.row.owner.yes', { percent: percent(c.shareBp, x.l) })
            : x.say('inv.cf.row.owner.yes.bare'),
      mark: adviser
        ? { icon: 'person', text: x.say('inv.cf.mark.holding', { name: adviser }) }
        : null,
    })
    if (p.idDocument)
      rows.push({
        key: `piece.${p.id}`,
        label: prefix(x.say('inv.cf.row.piece')),
        value: (() => {
          const type = DOCS.includes(p.idDocument.type)
            ? x.say(`inv.cf.doc.${p.idDocument.type}` as MessageKey)
            : p.idDocument.type
          return p.idDocument.expiresOn
            ? x.say('inv.cf.row.piece.value', { type, date: x.day(p.idDocument.expiresOn) })
            : x.say('inv.cf.row.piece.bare', { type })
        })(),
        mark: me
          ? { icon: 'id-card', text: x.say('inv.cf.mark.own_file') }
          : adviser
            ? { icon: 'person', text: x.say('inv.cf.mark.deposited', { name: adviser }) }
            : null,
      })
    if (p.publicFunction)
      rows.push({
        key: `pep.${p.id}`,
        label: prefix(x.say('inv.cf.row.pep')),
        value:
          p.publicFunction.isPep || p.publicFunction.closeToPep
            ? x.say('inv.cf.row.pep.yes')
            : x.say('inv.cf.row.pep.no'),
        mark: me
          ? { icon: 'id-card', text: x.say('inv.cf.mark.answered') }
          : adviser
            ? { icon: 'person', text: x.say('inv.cf.mark.deposited', { name: adviser }) }
            : null,
      })
  }
  const rule = ruleOf(people, x)
  if (rule.who)
    rows.push({
      key: 'rule',
      label: x.say('inv.cf.row.rule'),
      value: rule.who,
      mark: people.rule.reference
        ? {
            icon: 'document',
            text: x.say('inv.cf.mark.statutes', { reference: people.rule.reference }),
          }
        : null,
    })
  return rows
}
const DOCS = ['identity_card', 'passport', 'residence_permit']

/** A piece of the file, by the item that asks it: its document, if given. */
const pieceOf = (reads: CompanyReads, kind: string) =>
  reads.requirements.find((r) => r.kind === kind && r.documentId)?.documentId ?? null

function ownershipRows(reads: CompanyReads, x: Texts): Row[] {
  const o = reads.ownership
  if (!o) return []
  const w = { say: x.say, day: (at: string) => x.day(at), l: x.l }
  const rows: Row[] = []
  for (const c of o.candidates.filter((q) => !q.toValidate)) {
    const link = o.links.find((l) => l.from === c.personId && l.to === o.subject)
    const mark = link ? markOf(link, w) : ''
    rows.push({
      key: `holder.${c.personId}`,
      label: c.name ?? x.say('inv.cf.row.holder'),
      value:
        c.basis === 'legal_representative'
          ? x.say('inv.cf.row.owner.rep')
          : c.shareBp !== null
            ? x.say('inv.cf.row.holder.chain', { percent: percent(c.shareBp, x.l) })
            : x.say('inv.cf.row.owner.yes.bare'),
      mark: mark ? { icon: link?.origin === 'register' ? 'document' : 'person', text: mark } : null,
    })
  }
  return rows
}

/** Three months back from `today`, as a day (« moins de trois mois », D1 `SocieteDossier`). */
function recent(on: string, today: Date) {
  const limit = new Date(today)
  limit.setMonth(limit.getMonth() - 3)
  return on.slice(0, 10) >= limit.toISOString().slice(0, 10)
}

/** The ownership's pieces, under the register's word: the extract and the statutes. */
function ownershipPieces(reads: CompanyReads, x: Texts, today: Date): Row[] {
  const rows: Row[] = []
  const adviser = adviserOf(reads)
  const extract = reads.review.extract?.documentId ?? pieceOf(reads, 'registration_extract')
  if (extract)
    rows.push({
      key: 'extract',
      label: x.say('inv.cf.row.extract'),
      value: reads.review.extract
        ? x.say(
            recent(reads.review.extract.on, today)
              ? 'inv.cf.row.extract.recent'
              : 'inv.cf.row.extract.on',
            { date: x.day(reads.review.extract.on) },
          )
        : x.say('inv.cf.row.extract'),
      mark: adviser
        ? { icon: 'person', text: x.say('inv.cf.mark.deposited', { name: adviser }) }
        : null,
    })
  const statutes = pieceOf(reads, 'articles_of_association')
  if (statutes)
    rows.push({
      key: 'statutes',
      label: x.say('inv.cf.row.statutes'),
      value:
        reads.people?.rule.articles.find((a) => a.id === statutes)?.title ??
        reads.people?.rule.articles[0]?.title ??
        x.say('inv.cf.row.statutes'),
      mark: adviser
        ? { icon: 'person', text: x.say('inv.cf.mark.deposited.many', { name: adviser }) }
        : null,
    })
  return rows
}

function taxRows(reads: CompanyReads, x: Texts): Row[] {
  const v = reads.tax
  if (!v) return []
  const rows: Row[] = []
  const by = entered(v.answeredBy?.name, v.savedAt, x)
  const first = v.residences[0]
  const city = reads.identity?.registry.address?.city ?? null
  if (first?.country)
    rows.push({
      key: 'residence',
      label: x.say('inv.cf.row.residence'),
      value: countryName(first.country, x),
      mark:
        first.tinFrom === 'register' && city
          ? { icon: 'document', text: x.say('inv.cf.mark.residence', { city }) }
          : by,
    })
  if (first?.tin)
    rows.push({
      key: 'tin',
      label: x.say('inv.cf.row.tin'),
      value:
        first.tinFrom === 'register'
          ? x.say('inv.cf.row.tin.siren', { number: siren(first.tin) })
          : first.tin,
      mark: first.tinFrom === 'register' ? registerMark(reads, x) : by,
    })
  if (v.answers.us)
    rows.push({
      key: 'us',
      label: x.say('inv.cf.row.us'),
      value: x.say(v.answers.us === 'yes' ? 'inv.cf.yes' : 'inv.cf.no'),
      mark: by,
    })
  if (v.taxStatus)
    rows.push({
      key: 'status',
      label: x.say('inv.cf.row.status'),
      value: x.say(`inv.cf.status.${v.taxStatus}`),
      mark: by,
    })
  if (v.controlling.state === 'list' && v.controlling.persons.length)
    rows.push({
      key: 'controlling',
      label: x.say(
        v.controlling.persons.length > 1 ? 'inv.cf.row.controlling.many' : 'inv.cf.row.controlling',
      ),
      value: v.controlling.persons
        .map((p) =>
          p.country
            ? x.say('inv.cf.row.controlling.value', {
                name: p.name,
                country: countryName(p.country, x),
              })
            : p.name,
        )
        .join(' ; '),
      mark: { icon: 'person', text: x.say('inv.cf.mark.controlling') },
    })
  return rows
}

function fundsRows(reads: CompanyReads, x: Texts): Row[] {
  const rows: Row[] = []
  const block = reads.blocks.find((b) => b.kind === 'wealth_and_source_of_funds')
  const by = entered(block?.enteredByName, block?.createdAt, x)
  // The evidence the values were read on (« d'après l'acte de vente », « Lu sur l'acte de vente
  // du 18/03/2026 »), where the block keeps its kind and its day.
  const kindCode = str(block?.data.evidenceKind)
  const kind =
    kindCode && EVIDENCE_KINDS.includes(kindCode)
      ? x.say(`inv.cf.evidence.kind.${kindCode}` as MessageKey)
      : null
  const on = str(block?.data.evidenceOn)
  const name = block?.enteredByName
  const fromEvidence: Provenance | null =
    kind && name && block?.createdAt
      ? {
          icon: 'person',
          text: x.say('inv.cf.mark.entered.evidence', {
            name,
            date: x.day(block.createdAt),
            kind,
          }),
        }
      : by
  const readOn: Provenance | null =
    kind && on
      ? { icon: 'document', text: x.say('inv.cf.mark.evidence.on', { kind, date: x.day(on) }) }
      : by
  const origin = origins(block?.data.sourceOfFunds, x)
  if (origin)
    rows.push({
      key: 'origin',
      label: x.say('inv.cf.row.origin'),
      value: origin,
      mark: fromEvidence,
    })
  const detail = str(block?.data.sourceOfFundsDetail)
  if (detail)
    rows.push({ key: 'details', label: x.say('inv.cf.row.details'), value: detail, mark: readOn })
  const adviser = adviserOf(reads)
  const evidence = reads.funds?.evidence?.document
  if (evidence)
    rows.push({
      key: 'evidence',
      label: x.say('inv.cf.row.evidence'),
      value: evidence.pages
        ? x.say(evidence.pages === 1 ? 'inv.cf.row.evidence.page' : 'inv.cf.row.evidence.pages', {
            name: evidence.name,
            n: evidence.pages,
          })
        : evidence.name,
      mark: adviser
        ? { icon: 'person', text: x.say('inv.cf.mark.deposited', { name: adviser }) }
        : null,
    })
  const account = reads.funds?.account
  if (account?.iban)
    rows.push({
      key: 'account',
      label: x.say('inv.cf.row.account'),
      value: x.say(
        account.fictitious ? 'inv.cf.row.account.fictitious' : 'inv.cf.row.account.value',
        {
          iban: spacedIban(account.iban),
        },
      ),
      mark: account.accountHolder
        ? { icon: 'document', text: x.say('inv.cf.mark.rib', { holder: account.accountHolder }) }
        : null,
    })
  return rows
}

/** A row's key as `core` takes a reported field (`[a-z][a-z0-9_.]{0,59}`). */
export const fieldKey = (key: string) =>
  key
    .replace(/[^a-z0-9_.]/gi, '_')
    .slice(0, 60)
    .toLowerCase()

/** The words of the reported field: the row's label, else the block's. */
export function fieldLabel(rows: Row[], field: string, title: string) {
  return rows.find((r) => fieldKey(r.key) === field)?.label ?? title
}

/**
 * The five blocks as the page draws them (D1 2 a to 2 e, 5 b): the values and their marks, the
 * badge of the state `core` reads, « Avant » beside what came back, his report and its answer.
 * In an update, only the blocks it changed.
 */
export function blocksOf(reads: CompanyReads, x: Texts, today = new Date()): BlockView[] {
  const { review } = reads
  const adviser = adviserOf(reads)
  const update = review.update !== null
  return PAGE_ORDER.flatMap((key): BlockView[] => {
    const s = review.sections.find((q) => q.key === key)
    if (!s || (update && s.state === 'unchanged')) return []
    const changes = s.before?.changes ?? []
    const changed = new Set(
      changes.flatMap((c) => {
        const r = changeRow(c.kind, c.field, c.after, x)
        return r ? [r.key] : []
      }),
    )
    const withExtract = update && key === 'identity' && review.extract !== null
    let rows =
      key === 'identity'
        ? withExtract
          ? extractRows(reads, changed, x)
          : identityRows(reads, x)
        : key === 'people'
          ? peopleRows(reads, x)
          : key === 'ownership'
            ? ownershipRows(reads, x)
            : key === 'tax'
              ? taxRows(reads, x)
              : fundsRows(reads, x)
    const people = reads.people?.persons ?? []
    const title =
      key === 'people' && people.length > 0
        ? x.say('inv.cf.block.people.named', { names: people.map(nameOf).join(', ') })
        : x.say(`inv.cf.block.${key}`)
    const back = Boolean(s.corrected || s.answer || s.onevest)
    // Answered without a change (D1 (suite) v70 3 a, 3 b): by the adviser, or 1vest kept the
    // register's value.
    const answered =
      s.state === 'to_confirm' &&
      !s.corrected &&
      (s.answer !== null || s.onevest?.outcome === 'retained')
    const state: BlockView['state'] =
      s.state === 'to_confirm'
        ? update && s.changedAt
          ? 'changed'
          : back || s.changedAt
            ? 'corrected'
            : 'to_confirm'
        : s.state
    // « Avant » and « après » (2 d, 5 b): the values that changed, then the block's other rows.
    let compare: BlockView['compare'] = null
    if (s.before && (state === 'corrected' || state === 'changed')) {
      const pairs = changes.flatMap((c) => {
        const before = changeRow(c.kind, c.field, c.before, x)
        const after = changeRow(c.kind, c.field, c.after, x)
        return before && after
          ? [
              {
                key: after.key,
                label: after.label,
                before: before.value ?? '',
                after: after.value ?? '',
              },
            ]
          : []
      })
      const one = pairs.length === 1
      const words = (side: 'before' | 'after') =>
        pairs
          .map((p) => (one ? p[side] : x.say('inv.cf.pair', { label: p.label, value: p[side] })))
          .join(' · ')
      const beforeSource =
        s.before.approved && review.approvedAt
          ? x.say('inv.cf.before.approved', { date: x.day(review.approvedAt) })
          : s.before.by?.name
            ? x.say('inv.cf.before.entered', { name: s.before.by.name, date: x.day(s.before.at) })
            : x.say('inv.cf.before.bare')
      const received =
        withExtract && review.extract?.source
          ? x.say(
              review.extract.source === 'email'
                ? 'inv.cf.extract.received.email'
                : review.extract.source === 'post'
                  ? 'inv.cf.extract.received.post'
                  : 'inv.cf.extract.received.other',
            )
          : ''
      const afterSource =
        state === 'corrected' && s.corrected
          ? x.say('inv.cf.after.corrected', {
              name: s.corrected.by.name || adviser,
              date: x.day(s.corrected.at),
            })
          : state === 'corrected' && s.onevest?.outcome === 'corrected'
            ? // 1vest reads the register the day it corrects (D1 (suite) v70 2 a, 2 d).
              x.say('inv.cf.after.onevest.corrected', {
                date: x.day(s.onevest.at),
                register: x.day(s.onevest.at),
              })
            : s.changedAt
              ? `${x.say('inv.cf.after.changed', { name: s.changedBy?.name || adviser, date: x.day(s.changedAt) })}${received}`
              : ''
      if (pairs.length)
        compare = {
          before: { source: beforeSource, value: words('before') },
          after: { source: afterSource, value: words('after') },
        }
      // The values compared are said once, above the block's other rows.
      const shown = new Set(pairs.map((p) => p.key))
      if (!withExtract) rows = rows.filter((r) => !shown.has(r.key))
    }
    const pieces = key === 'ownership' ? ownershipPieces(reads, x, today) : []
    const reportLabel = s.report ? fieldLabel([...rows, ...pieces], s.report.field, title) : ''
    // The reported value, unchanged after the answer (3 a, 3 b).
    if (answered && s.report) {
      const mark = { icon: 'check' as const, text: x.say('inv.cf.mark.kept') }
      const field = s.report.field
      rows = rows.map((r) => (fieldKey(r.key) === field ? { ...r, mark } : r))
    }
    const report =
      s.report && (s.state === 'reported' || s.state === 'checking' || answered)
        ? {
            title: x.say('inv.cf.report.yours', { date: x.day(s.report.at) }),
            quote: x.say('inv.cf.report.quote', { field: reportLabel, text: s.report.text }),
            status: x.say(
              s.state === 'checking' ? 'inv.cf.report.checking' : 'inv.cf.report.waiting',
              {
                adviser,
              },
            ),
          }
        : null
    const quote = (text: string | null) => (text ? x.say('inv.cf.answer.quote', { text }) : null)
    const answer: BlockView['answer'] = !answered
      ? null
      : s.onevest?.outcome === 'retained'
        ? {
            title: x.say('inv.cf.answer.onevest', { date: x.day(s.onevest.at) }),
            quote: quote(s.onevest.text),
          }
        : s.answer
          ? {
              title: x.say('inv.cf.answer.adviser', {
                name: s.answer.by.name || adviser,
                date: x.day(s.answer.at),
              }),
              quote: quote(s.answer.text),
            }
          : null
    const transmitted: BlockView['transmitted'] =
      s.state === 'checking' && s.transmittedAt
        ? {
            title: x.say('inv.cf.transmitted', { adviser, date: x.day(s.transmittedAt) }),
            text: x.say('inv.cf.transmitted.why', { field: reportLabel }),
          }
        : null
    const opens: BlockView['opens'] = []
    const extractId = review.extract?.documentId ?? pieceOf(reads, 'registration_extract')
    if ((key === 'ownership' || withExtract) && extractId)
      opens.push({ label: x.say('inv.cf.open.extract'), documentId: extractId })
    const statutes = pieceOf(reads, 'articles_of_association')
    if (key === 'ownership' && statutes)
      opens.push({ label: x.say('inv.cf.open.statutes'), documentId: statutes })
    const o = reads.ownership
    const graph =
      key === 'ownership' && o && o.nodes.length > 1
        ? {
            label: x.say('inv.cf.graph.label', { company: review.name }),
            subject: o.subject,
            ...drawing(o, { say: x.say, day: (at: string) => x.day(at), l: x.l }, (iso) =>
              countryName(iso, x),
            ),
          }
        : null
    // The register's word: an update's extract read against it (5 b), the register of beneficial
    // owners against the ownership (2 a). A difference is no state drawn for him: no word then.
    const bo = review.beneficialOwners
    const note: BlockView['note'] = withExtract
      ? review.extract?.compared === 'match'
        ? { title: null, text: x.say('inv.cf.compared.match') }
        : null
      : key === 'ownership' && bo?.same && bo.names.length > 0
        ? {
            title: x.say('inv.cf.rbe.match'),
            text: x.say(
              bo.names.length === 1 ? 'inv.cf.rbe.consulted.one' : 'inv.cf.rbe.consulted.many',
              {
                date: x.day(bo.consultedAt),
                names:
                  bo.names.length === 1
                    ? (bo.names[0] ?? '')
                    : x.say('inv.cf.origin.and', {
                        first: bo.names.slice(0, -1).join(', '),
                        second: bo.names.at(-1) ?? '',
                      }),
              },
            ),
          }
        : null
    // The register disagrees: an update's extract (4 a), the register of beneficial owners (5 a).
    // Nothing is blocked: 1vest checks the difference at its review.
    const gaps = withExtract ? review.extract?.differs : null
    const warning: BlockView['warning'] = gaps
      ? {
          title: x.say('inv.cf.register.differs'),
          text: [
            x.say('inv.cf.register.consulted', {
              date: x.day(gaps.consultedAt),
              gaps: gaps.fields
                .map((g) =>
                  x.say(`inv.cf.register.gap.${g.field}`, { register: g.register, read: g.read }),
                )
                .join(' ; '),
            }),
            gaps.agree.length
              ? x.say(
                  gaps.agree.length > 1
                    ? 'inv.cf.register.agree.both'
                    : 'inv.cf.register.agree.one',
                  { field: x.say(`inv.cf.register.field.${gaps.agree[0] ?? 'legalName'}`) },
                )
              : '',
          ]
            .filter(Boolean)
            .join(' '),
          after: x.say('inv.cf.register.differs.after', {
            field: gaps.fields
              .map((g) => x.say(`inv.cf.register.field.${g.field}`).toLowerCase())
              .join(x.say('inv.cf.register.or')),
            adviser,
          }),
        }
      : key === 'ownership' && bo && !bo.same && bo.registered && bo.declared
        ? rbeWarning(bo.consultedAt, bo.registered, bo.declared, adviser, x)
        : null
    return [
      {
        key,
        title,
        state,
        badge: {
          tone:
            state === 'confirmed'
              ? 'success'
              : state === 'reported' || state === 'to_confirm'
                ? 'warning'
                : 'info',
          label: x.say(
            state === 'corrected' && answered
              ? 'inv.cf.badge.answered'
              : `inv.cf.badge.${state === 'unchanged' ? 'confirmed' : state}`,
          ),
        },
        rows,
        compare,
        note,
        footnote: key === 'tax' && !update ? x.say('inv.cf.tax.note') : null,
        pieces,
        ownFile: key === 'people',
        graph,
        opens,
        report,
        answer,
        transmitted,
        warning,
        confirmedOn: s.confirmedAt,
        fields: [...rows, ...pieces]
          .filter((r) => !r.key.startsWith('holder.'))
          .map((r) => ({ value: fieldKey(r.key), label: r.label })),
      },
    ]
  })
}

/**
 * « Ne concorde pas avec le registre des bénéficiaires effectifs » (D1 (suite) v70 5 a): what the
 * register names and what the file names, each with the share of the capital it gives.
 */
function rbeWarning(
  consultedAt: string,
  registered: { name: string; percentageBp: number | null }[],
  declared: { name: string; percentageBp: number | null; civility?: string | null }[],
  adviser: string,
  x: Texts,
): BlockView['warning'] {
  const share = (p: { name: string; percentageBp: number | null }) =>
    p.percentageBp === null
      ? p.name
      : x.say('inv.cf.rbe.share', { name: p.name, pct: percent(p.percentageBp, x.l) })
  const list = (people: { name: string; percentageBp: number | null }[]) =>
    people.length > 1
      ? x.say('inv.cf.origin.and', {
          first: people.slice(0, -1).map(share).join(', '),
          second: share(people.at(-1) as (typeof people)[number]),
        })
      : people.map(share).join('')
  const mine = new Set(declared.map((p) => p.name))
  const more = registered.filter((p) => !mine.has(p.name))
  // The register adds people to the file's, who all stand in it: « aussi … ; seulement … ».
  const adds =
    more.length > 0 &&
    declared.length > 0 &&
    declared.every((p) => registered.some((q) => q.name === p.name))
  // The file's side (5 a): « Étienne Rouvière seul, avec 100 % », the capital named once.
  const one = declared.length === 1 ? declared[0] : null
  const alone =
    adds && one && one.percentageBp !== null && one.civility
      ? x.say(
          one.civility === 'Mme' ? 'inv.cf.rbe.declared.alone.f' : 'inv.cf.rbe.declared.alone',
          {
            name: one.name,
            pct: percent(one.percentageBp, x.l),
          },
        )
      : null
  const mineSide = (p: { name: string; percentageBp: number | null }) =>
    p.percentageBp === null
      ? p.name
      : x.say('inv.cf.rbe.declared', { name: p.name, pct: percent(p.percentageBp, x.l) })
  return {
    title: x.say('inv.cf.rbe.differs'),
    text: x.say(adds ? 'inv.cf.rbe.differs.more' : 'inv.cf.rbe.differs.text', {
      date: x.day(consultedAt),
      registered: list(adds ? more : registered),
      declared:
        alone ??
        (declared.length === 0
          ? x.say('inv.cf.rbe.declared.none')
          : declared.length > 1
            ? x.say('inv.cf.origin.and', {
                first: declared.slice(0, -1).map(mineSide).join(', '),
                second: mineSide(declared.at(-1) as (typeof declared)[number]),
              })
            : declared.map(mineSide).join('')),
    }),
    after: x.say('inv.cf.rbe.differs.after', { adviser }),
  }
}

/** The bar (D1 2 a, 2 c, 2 e): what is left to confirm, the reports waiting, the next block. */
export function barOf(blocks: BlockView[], adviser: string, x: Texts) {
  const left = blocks.filter(
    (b) => b.state === 'to_confirm' || b.state === 'corrected' || b.state === 'changed',
  )
  const reported = blocks.filter((b) => b.state === 'reported')
  const checking = blocks.filter((b) => b.state === 'checking')
  const n = left.length
  const leftWords =
    n === 0
      ? x.say('inv.cf.bar.blocks.none')
      : x.say(n === 1 ? 'inv.cf.bar.blocks.one' : 'inv.cf.bar.blocks.other', { n })
  const status =
    reported.length > 0
      ? x.say(reported.length === 1 ? 'inv.cf.bar.reports.one' : 'inv.cf.bar.reports.other', {
          left: leftWords,
          n: reported.length,
          adviser,
        })
      : checking.length > 0
        ? x.say(checking.length === 1 ? 'inv.cf.bar.checking' : 'inv.cf.bar.checking.other', {
            left: leftWords,
            n: checking.length,
          })
        : n > 0
          ? x.say(n === 1 ? 'inv.cf.bar.left.one' : 'inv.cf.bar.left.other', { n })
          : x.say('inv.cf.bar.done', { n: blocks.length })
  return {
    left: n,
    held: reported.length + checking.length,
    status,
    next: left[0] ? { key: left[0].key, say: x.say(`inv.cf.block.${left[0].key}`) } : null,
  }
}

/**
 * What 1vest's compliance checks in an update (D1 (suite) v70 6 a, 6 b): « le nouvel extrait
 * Kbis », « les bénéficiaires effectifs et la déclaration signée ».
 */
export function updateChecks(sections: CompanySection[], extract: boolean, x: Texts) {
  const words = sections.map((k) =>
    k === 'identity' && extract ? x.say('inv.cf.checks.extract') : x.say(`inv.cf.checks.${k}`),
  )
  return words.length > 1
    ? x.say('inv.cf.origin.and', {
        first: words.slice(0, -1).join(', '),
        second: words.at(-1) ?? '',
      })
    : (words[0] ?? '')
}

/** The changed blocks of an update, as the home's line names them (« Extrait Kbis »). */
export function changedWords(company: MyCompany, x: Texts) {
  return company.changed
    .map((c) =>
      c.section === 'identity' ? x.say('inv.cf.extract.kbis') : x.say(`inv.cf.block.${c.section}`),
    )
    .join(', ')
}

/** Where a company's file opens: the review, or its update. */
export const companyHref = (holderId: string) => `/profil/societes/${encodeURIComponent(holderId)}`

/**
 * Where a company's order is signed (D1 (suite) v64 4 c): the journey from the fund, where the
 * key information document is read. « Vos informations » (INV-50) is her own file; the
 * company's was confirmed and approved on its own page (4 b).
 */
export const companyOrderHref = (id: string) => `/souscrire/${encodeURIComponent(id)}/fonds`

/**
 * Whether his powers are accepted, so the company's orders and units are his to read and sign
 * (`core`'s grant). Not the file's approval: an update in 1vest's review clears it.
 */
export const powersAccepted = (c: Pick<MyCompany, 'approvedAt' | 'powersAcceptedAt'>) =>
  Boolean(c.powersAcceptedAt ?? c.approvedAt)

/** The company in whose name an order is, among his (`GET companies`); none for his own. */
export const companyOfOrder = (
  sub: { holderId: string | null },
  companies: readonly MyCompany[],
): MyCompany | null => companies.find((c) => c.holderId === sub.holderId) ?? null

/**
 * The « Titulaire » filter's choice (D1 (suite) v64 4 c): `all`, `mine`, or one of his companies'
 * holder id; anything else reads as `all`.
 */
export function holderChoice(asked: string | undefined, companies: readonly MyCompany[]) {
  if (asked === 'mine') return 'mine'
  return companies.some((c) => c.holderId === asked) ? (asked as string) : 'all'
}

/** Whether a line of a holder is shown under that choice; a line with no holder always is. */
export const shownFor = (
  choice: string,
  holderId: string | null | undefined,
  companies: readonly MyCompany[],
) =>
  !holderId ||
  choice === 'all' ||
  (choice === 'mine' ? !companies.some((c) => c.holderId === holderId) : holderId === choice)

/** The filter's options: shown only once a line is in a company's name. */
export const holderOptions = (companies: readonly MyCompany[], x: Texts) => [
  { value: 'all', label: x.say('inv.cf.holder.all') },
  { value: 'mine', label: x.say('inv.cf.holder.mine') },
  ...companies.map((c) => ({ value: c.holderId, label: c.name })),
]
