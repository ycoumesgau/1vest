import type { MessageKey } from '@1vest/i18n'
import type { Doc } from '@/components/documents'
import type { Fund, FundDocument } from './core'
import type { Texts } from './text'

/** A document is « Nouveau » for 30 days after its publication (D1 `Accueil`, `Documents`). */
export const FRESH_DAYS = 30

export const isFresh = (doc: FundDocument, now = new Date()) =>
  Boolean(doc.publishedAt) &&
  now.getTime() - Date.parse(doc.publishedAt as string) < FRESH_DAYS * 86_400_000

const CATEGORIES = [
  'kid',
  'prospectus',
  'regulation',
  'annual_report',
  'periodic_report',
  'statement',
  'subscription_form',
  'signed_form',
  'mandate',
  'tax',
  'proof',
  // Joined by her adviser in « Aider le client » (D2 v184 `PAR-26-aide`).
  'identity_document',
  'residence_proof',
  // An « Avis d'opéré »: a redemption's at its execution (#841, D1 v283 `Documents`), a
  // subscription's at its centralisation (#919).
  'contract_note',
  // A fund's assemblies and consultations (INV-29, D1 v269 `AssembleesVotes`).
  'assembly_notice',
  'assembly_minutes',
  'consultation_letter',
  'resolution_text',
] as const

/**
 * Papers known by their own title, which tells one from another of the same day (« Texte de la
 * résolution 2 », « Convocation à l'assemblée annuelle des porteurs du 21/01/2027 »): their
 * category names the « Type » filter only.
 */
const OWN_TITLE = ['assembly_notice', 'assembly_minutes', 'resolution_text']

/**
 * The name a document is shown by: its category's (« Règlement du fonds »), the date of
 * publication when `core` gives one. A file's name (« RapGen__2023-06__… ») is never shown.
 */
export function titleOf(doc: FundDocument, x: Texts): string {
  // A notice is known by its operation, in the reader's language: « Avis d'opéré, rachat du
  // 31/12/2026 » (D1 v283); its stored title is in the holder's.
  if (doc.category === 'contract_note') {
    if (doc.redemption)
      return x.say('notice.rach.doc_title', { date: x.day(doc.redemption.centralisation) })
    // A subscription's: « Avis d'opéré · Souscription 1vest Capital Europe 3 » (#919).
    if (doc.subscriptionNotice?.fund)
      return x.say('notice.sous.doc_title', { fund: doc.subscriptionNotice.fund })
    return doc.title
  }
  const known =
    (CATEGORIES as readonly string[]).includes(doc.category) && !OWN_TITLE.includes(doc.category)
  const name = known ? x.say(`inv.doc.cat.${doc.category}` as MessageKey) : doc.title
  if (!doc.publishedAt) return name
  // A regulation is known by its version (D1 `Lecteur`, « Règlement du fonds, version du … »).
  return x.say(doc.category === 'regulation' ? 'inv.doc.versioned' : 'inv.doc.dated', {
    name,
    date: x.day(doc.publishedAt),
  })
}

/** « PDF », « XLS »: the type the document row shows. */
export const typeOf = (doc: Pick<FundDocument, 'mimeType'>) =>
  doc.mimeType === 'application/pdf'
    ? 'PDF'
    : (doc.mimeType.split('/')[1]?.toUpperCase().slice(0, 4) ?? 'DOC')

/**
 * A row's title (D1 v227 `Documents`, `DocumentsFonds`): the key information document by its
 * class, its month in the line below; an annual report by the year it closes; a statement by the
 * day it stands at; the rules by their version; the others by their date.
 */
export function rowTitleOf(doc: FundDocument, x: Texts): string {
  if (doc.category === 'kid') return x.say('inv.doc.cat.kid')
  if (doc.category === 'annual_report' && doc.periodEnd)
    return x.say('inv.doc.year', {
      name: x.say('inv.doc.cat.annual_report'),
      year: doc.periodEnd.slice(0, 4),
    })
  if (doc.category === 'statement' && doc.periodEnd)
    return x.say('inv.doc.at', { name: x.say('inv.doc.cat.statement'), date: x.day(doc.periodEnd) })
  return titleOf(doc, x)
}

/** The kinds a row and the « Type » filter name (D1 v227: « Règlement », « Rapport »). */
const KINDS: Record<string, string> = {
  regulation: 'regulation',
  annual_report: 'report',
  periodic_report: 'report',
}

/** The kind a document is filtered by: both reports are one « Rapport ». */
export const kindOf = (doc: Pick<FundDocument, 'category'>) => KINDS[doc.category] ?? doc.category

/** « Règlement », « Rapport », else the category's name; none for a category not known. */
export const kindNameOf = (kind: string, x: Texts) =>
  kind === 'regulation' || kind === 'report'
    ? x.say(`inv.doc.kind.${kind}` as MessageKey)
    : (NAMED_KINDS as readonly string[]).includes(kind)
      ? x.say(`inv.doc.cat.${kind}` as MessageKey)
      : categoryOf({ category: kind }, x)

/**
 * Kinds whose rows keep their own title (« Avis de distribution du … »), named by their label in
 * the « Type » filter rather than by their code: those a holder's documents hold today (a fund
 * event's notice, and what an adviser or a file joins).
 */
const NAMED_KINDS = [
  'event_notice',
  'bank_statement_header',
  'proof_of_address',
  'suitability_report',
] as const

/** « février 2026 »: the month of an edition. */
const monthOf = (at: string, x: Texts) =>
  new Intl.DateTimeFormat(x.l === 'en' ? 'en-GB' : 'fr-FR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Paris',
  }).format(new Date(at))

/** The row's date: a KID's month, a report's « exercice clos le … », else the day it came out. */
function whenOf(doc: FundDocument, x: Texts) {
  if (doc.category === 'annual_report' && doc.periodEnd)
    return x.say('inv.doc.closed', { date: x.day(doc.periodEnd) })
  if (!doc.publishedAt) return null
  return doc.category === 'kid' ? monthOf(doc.publishedAt, x) : x.day(doc.publishedAt)
}

/**
 * A document's row: its title, then « Fonds · Type · date » (D1 v227 `Documents`); on a phone
 * the line leaves the type out (`MDocuments`).
 */
export function docOf(
  doc: FundDocument,
  fundId: string | null,
  fundName: string | undefined,
  x: Texts,
  fund?: Fund,
): Doc {
  const code = doc.shareClassId
    ? fund?.shareClasses.find((c) => c.id === doc.shareClassId)?.code
    : undefined
  const name = rowTitleOf(doc, x)
  const title = code ? x.say('inv.doc.part', { name, code }) : name
  const kind = kindOf(doc)
  const when = whenOf(doc, x)
  const line = (parts: (string | null | undefined)[]) => parts.filter(Boolean).join(' · ')
  return {
    id: doc.id,
    title,
    type: typeOf(doc),
    meta: line([fundName, kindNameOf(kind, x), when]),
    metaShort: line([fundName, when]),
    fundId,
    category: kind,
    year: doc.publishedAt ? doc.publishedAt.slice(0, 4) : null,
    fresh: isFresh(doc),
  }
}

/** « Règlement du fonds »: a known category's name, none for another. */
export const categoryOf = (doc: Pick<FundDocument, 'category'>, x: Texts) =>
  (CATEGORIES as readonly string[]).includes(doc.category)
    ? x.say(`inv.doc.cat.${doc.category}` as MessageKey)
    : null

/** Newest first; a document with no date after, by title. */
export const sorted = (docs: Doc[]) =>
  [...docs].sort(
    (a, b) => (b.year ?? '').localeCompare(a.year ?? '') || a.title.localeCompare(b.title),
  )

export const typesOf = (docs: Doc[], x: Texts) =>
  [...new Set(docs.map((d) => d.category))]
    .map((kind) => ({ value: kind, label: kindNameOf(kind, x) ?? kind }))
    .sort((a, b) => a.label.localeCompare(b.label))

export const yearsOf = (docs: Doc[]) =>
  [...new Set(docs.map((d) => d.year).filter((y): y is string => Boolean(y)))].sort().reverse()

/**
 * The page a document was opened from (`?depuis=`), kept so its back link returns there (owner's
 * test of 16/12/2026): an address of this portal only, never another host.
 */
export const originOf = (from: string | undefined): string | null =>
  from && !from.startsWith('/.') && /^\/(?!\/)[\w\-/?=&.]*$/.test(from) ? from : null
