import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import { capReached, DOCUMENT_READ, dailyCap } from '../demo/caps'
import { fundDocument } from '../documents/fund-documents'
import type { Storage } from '../documents/storage'
import { atomically, invalid, notFound, type Outcome, ok } from '../outcome'
import { ReadingUnavailable, type Scan, scanOf } from '../subscriptions/paper-reading'
import { record, type Writer } from '../write'

/**
 * BO-61 « Ajouter une part », the KID first (#584; D3 v145 `BO-61-part`, `BO-61-part-lue`):
 * the key information document filed for the fund (#583) is read by the engine of the
 * automatic reading (Mistral Small 4, EU), counted in the day's `readings` (30), to fill the
 * panel's fields for the person to check: « Lecture automatique : 6 champs remplis », each with
 * the page it was read on (« Lu page 1 du DIC »). Nothing is written but the reading's own line:
 * the class is created by « Créer la part en brouillon », with what the person kept.
 */

/** What an engine reads on a KID, each null when not read with certainty. */
export type KidRead = {
  /** « Nom de la part »: the class's code as the document names it (« Part A » gives `A`). */
  code: string | null
  isin: string | null
  /** ISO 4217. */
  currency: string | null
  /** In cents. */
  minimumAmount: number | null
  /** The cap of the entry fee, in basis points. */
  entryFeeCapBp: number | null
  /** « Souscripteurs » (#615), from the KID's target market. */
  subscriberKinds:
    | ('natural_person' | 'legal_person' | 'insurer' | 'financial_institution')[]
    | null
  /** Reserved to MiFID professional clients, as the KID says; null unsaid. */
  professionalOnly: boolean | null
}
export type KidField = keyof KidRead
export type KidReading = KidRead & {
  /** The page each field was read on, from 1. */
  pages?: Partial<Record<KidField, number | null>>
  pageCount?: number | null
}
export type KidEngine = { kid(scan: Scan): Promise<KidReading> }

const FIELDS: KidField[] = [
  'code',
  'isin',
  'currency',
  'minimumAmount',
  'entryFeeCapBp',
  'subscriberKinds',
  'professionalOnly',
]
/** The kinds a KID names; the management team's class has no KID offered to it. */
const READ_KINDS = ['natural_person', 'legal_person', 'insurer', 'financial_institution'] as const
const CODE = /^[A-Z0-9]{1,8}$/
const ISIN = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/
const CURRENCY = /^[A-Z]{3}$/

/** What the panel gets: only the fields a class takes, valid, each with its page. */
export type KidAnswer = {
  documentId: string
  fields: Partial<KidRead>
  pages: Partial<Record<KidField, number>>
  pageCount: number | null
}

/** Keeps what a class would take of a reading: a field out of its shape is not proposed. */
export function proposedKid(read: KidReading): Omit<KidAnswer, 'documentId'> {
  const fields: Partial<KidRead> = {}
  const code =
    read.code
      ?.trim()
      .toUpperCase()
      .replace(/^PART\s+/, '') ?? null
  if (code && CODE.test(code)) fields.code = code
  const isin = read.isin?.replace(/\s/g, '').toUpperCase() ?? null
  if (isin && ISIN.test(isin)) fields.isin = isin
  const currency = read.currency?.trim().toUpperCase() ?? null
  if (currency && CURRENCY.test(currency)) fields.currency = currency
  if (Number.isInteger(read.minimumAmount) && (read.minimumAmount as number) >= 1) {
    fields.minimumAmount = read.minimumAmount
  }
  const fee = read.entryFeeCapBp
  if (Number.isInteger(fee) && (fee as number) >= 0 && (fee as number) <= 10_000) {
    fields.entryFeeCapBp = fee
  }
  const who =
    read.subscriberKinds?.filter((k) => (READ_KINDS as readonly string[]).includes(k)) ?? []
  if (who.length > 0) fields.subscriberKinds = [...new Set(who)]
  if (typeof read.professionalOnly === 'boolean') fields.professionalOnly = read.professionalOnly
  const count =
    Number.isInteger(read.pageCount) && (read.pageCount as number) >= 1
      ? (read.pageCount as number)
      : null
  const pages: Partial<Record<KidField, number>> = {}
  for (const field of FIELDS) {
    const page = read.pages?.[field]
    if (
      field in fields &&
      Number.isInteger(page) &&
      (page as number) >= 1 &&
      (count === null || (page as number) <= count)
    ) {
      pages[field] = page as number
    }
  }
  return { fields, pages, pageCount: count }
}

/** `POST funds/{id}/share-classes/kid-reading { documentId }`, BO-61's « Choisir un fichier ». */
export async function readKid(
  db: Database,
  w: Writer,
  storage: Storage,
  engine: KidEngine | null,
  fundId: string,
  input: { documentId?: unknown },
): Promise<Outcome<KidAnswer>> {
  if (w.rights.audience !== 'backoffice') return notFound()
  if (!(await authorize(db, w.rights, 'fund.manage', { kind: 'house' })).allowed) return notFound()
  const kid = await fundDocument(db, fundId, input.documentId, 'kid')
  if (!kid) return invalid({ documentId: 'not_the_funds' })
  if (!engine) throw new ReadingUnavailable()
  // One reading spent (the caps of #160), counted and written under the lock before the call.
  const spent = await atomically(db, async (tx) => {
    if (await capReached(tx as unknown as Database, w.rights.userId, 'readings', w.now)) {
      return dailyCap('readings')
    }
    // On the document, not the fund: a fund's reading line starts BO-63's holdings import.
    await record(tx, w, {
      subjectType: 'document',
      subjectId: kid.id,
      action: DOCUMENT_READ,
      after: { kidDocumentId: kid.id },
      staffOnly: true,
    })
    return ok(null)
  })
  if (!spent.ok) return spent
  const read = await engine.kid(await scanOf(db, storage, kid.id))
  return ok({ documentId: kid.id, ...proposedKid(read) })
}
