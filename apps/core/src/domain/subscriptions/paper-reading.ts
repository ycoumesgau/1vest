import { and, eq, isNull } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { capReached, DOCUMENT_READ, dailyCap } from '../demo/caps'
import { parisDay, receivedOn } from '../documents/received'
import type { Storage } from '../documents/storage'
import {
  atomically,
  forbidden,
  gateClosed,
  invalid,
  notFound,
  type Outcome,
  ok,
  type Refusal,
  wrongStatus,
} from '../outcome'
import { debitLimit, methodOf } from '../payments/debit'
import { accountOf, mandateInForce } from '../payments/mandate'
import { record, type Tx, type Writer } from '../write'
import { TRANSITIONS } from './machine'
import { PAPER_FORM, PAPER_MANDATE, type PaperReading, paperScan, paperWaiting } from './paper'
import {
  checkForm,
  checkMandate,
  conform,
  type FormChecks,
  type FormRead,
  type MandateChecks,
  type MandateRead,
} from './paper-checks'
import { mayFilePaper } from './service'

/**
 * The automatic reading of a paper form and its mandate (#243, D2 PAR-33; the same brick reads
 * the pieces of « Remplir pour le client », #239). The engine reads a scan into fields; the
 * order and the holder's file give what they must say; `paper-checks` gives the verdict. An
 * engine never decides: a form that differs blocks the filing, and the adviser checks what was
 * read before filing (foundations 11.1, point 3).
 */
export type Scan = { bytes: Buffer; mimeType: string }

/**
 * Where each line of `formChecks`, and the day of receipt, was read on the form: a page from 1;
 * null when not found.
 */
export type FormPages = Record<keyof FormChecks | 'receivedOn', number | null>
/** What an engine reads on a form: its fields, and where (D2 PAR-33-papier, « page n »). */
export type FormReading = FormRead & { pages?: Partial<FormPages>; pageCount?: number | null }

export type PaperEngine = {
  form(scan: Scan): Promise<FormReading>
  mandate(scan: Scan): Promise<MandateRead>
}

export type PaperRead = {
  form: FormRead
  formChecks: FormChecks
  /** The page of the form each check's value was read on, or null. */
  formPages: FormPages
  /** How many pages the form read has, or null. */
  formPageCount: number | null
  /** How many pages the mandate's scan has; null without a mandate or a count. */
  mandatePageCount: number | null
  mandate: MandateRead | null
  mandateChecks: MandateChecks | null
  conform: boolean
  /** The checks that are not conform, by field: `subscriber`, `mandate.account`… */
  fields: Record<string, string>
}

/** The reading engine is not there, or a scan cannot be read: the route answers 503. */
export class ReadingUnavailable extends Error {
  constructor() {
    super('the automatic reading is not available')
  }
}

export async function scanOf(tx: Database | Tx, storage: Storage, id: string): Promise<Scan> {
  const [doc] = await tx
    .select({ key: t.document.storageKey, mimeType: t.document.mimeType })
    .from(t.document)
    .where(and(eq(t.document.id, id), isNull(t.document.deletedAt)))
  const bytes = doc ? await storage.read(doc.key) : null
  if (!doc || !bytes) throw new ReadingUnavailable()
  return { bytes, mimeType: doc.mimeType }
}

/** Reads the scans of an order and checks them against it as it stands. */
export async function readPaper(
  tx: Database | Tx,
  engine: PaperEngine,
  storage: Storage,
  sub: typeof t.subscription.$inferSelect,
  scans: { form: string; mandate: string | null },
): Promise<PaperRead> {
  if (!sub.holderId || !sub.shareClassId) throw new ReadingUnavailable()
  const [klass] = await tx
    .select({ code: t.shareClass.code, name: t.fund.name, shortName: t.fund.shortName })
    .from(t.shareClass)
    .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
    .where(eq(t.shareClass.id, sub.shareClassId))
  // The name the holder goes by, as the reads give it: a person's names, or a legal name.
  const [named] = await tx
    .select({
      firstNames: t.person.firstNames,
      lastName: t.person.lastName,
      legalName: t.organisation.legalName,
    })
    .from(t.holder)
    .leftJoin(t.person, eq(t.person.id, t.holder.personId))
    .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.holder.id, sub.holderId))
  const subscriber =
    named && (named.legalName ?? [named.firstNames, named.lastName].filter(Boolean).join(' '))
  if (!klass || !subscriber) throw new ReadingUnavailable()
  const { pages, pageCount, ...form } = await engine.form(await scanOf(tx, storage, scans.form))
  const page = (n: number | null | undefined) =>
    typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= (pageCount ?? n) ? n : null
  const formPages: FormPages = {
    subscriber: page(pages?.subscriber),
    fundAndClass: page(pages?.fundAndClass),
    amountAndFees: page(pages?.amountAndFees),
    signature: page(pages?.signature),
    receivedOn: page(pages?.receivedOn),
  }
  const formPageCount = countOrNull(pageCount)
  const formChecks = checkForm(form, {
    subscriber,
    fund: [klass.name, klass.shortName],
    shareClass: klass.code,
    amount: sub.amount ?? 0,
    entryFeeBp: sub.entryFeeBp ?? 0,
    attestedOn: parisDay(sub.statusChangedAt),
    today: parisDay(new Date()),
  })
  let mandate: MandateRead | null = null
  let mandatePageCount: number | null = null
  let mandateChecks: MandateChecks | null = null
  if (scans.mandate) {
    const read = await engine.mandate(await scanOf(tx, storage, scans.mandate))
    const { pageCount: mandatePages, ...mandateRead } = read
    mandate = { ...mandateRead, signedOn: read.signedOn ?? null }
    mandatePageCount = countOrNull(mandatePages)
    const account = await accountOf(tx, sub.holderId)
    // No account on the file: nothing to compare the mandate's with, so it cannot be conform.
    mandateChecks = checkMandate(mandate, account ?? { holder: subscriber, iban: '' })
    if (!account) mandateChecks.account = 'missing'
  }
  const fields: Record<string, string> = {}
  for (const [k, v] of Object.entries(formChecks)) if (v !== 'conform') fields[k] = v
  for (const [k, v] of Object.entries(mandateChecks ?? {}))
    if (v !== 'conform') fields[`mandate.${k}`] = v
  return {
    form,
    formChecks,
    formPages,
    formPageCount,
    mandatePageCount,
    mandate,
    mandateChecks,
    conform: conform(formChecks) && (mandateChecks === null || conform(mandateChecks)),
    fields,
  }
}

/**
 * One reading spent (#243; the caps of #160): the account's day checked and its row written under
 * the register's lock, before the engine is called, so that a burst cannot pass the cap. The row
 * names the scans, never what was read.
 */
export async function spendReading(
  db: Database,
  w: Writer,
  sub: Pick<typeof t.subscription.$inferSelect, 'id' | 'holderId'>,
  scans: { form: string; mandate: string | null } | { evidence: string } | { received: string },
): Promise<Refusal | null> {
  const spent = await atomically(db, async (tx) => {
    if (await capReached(tx as unknown as Database, w.rights.userId, 'readings', w.now)) {
      return dailyCap('readings')
    }
    await record(tx, w, {
      subjectType: 'subscription',
      subjectId: sub.id,
      holderId: sub.holderId,
      action: DOCUMENT_READ,
      after:
        'evidence' in scans
          ? { evidenceDocumentId: scans.evidence }
          : 'received' in scans
            ? { receivedDocumentId: scans.received }
            : { formDocumentId: scans.form, mandateDocumentId: scans.mandate },
      staffOnly: true,
    })
    return ok(null)
  })
  return spent.ok ? null : spent
}

/** A count of pages: a whole number from 1, else null. */
const countOrNull = (n: number | null | undefined) =>
  typeof n === 'number' && Number.isInteger(n) && n >= 1 ? n : null

/** A text read, as long as a line of a form at most. */
const KEPT_TEXT = 120
const bounded = (text: string | null) => (text === null ? null : text.slice(0, KEPT_TEXT))

/** The reading `file_paper_form` runs before it files (`ActInput.paperReading`). */
export const paperReadingBy =
  (engine: PaperEngine, storage: Storage): PaperReading =>
  async (tx, sub, scans) => {
    const read = await readPaper(tx, engine, storage, sub, scans)
    const { form } = read
    return {
      conform: read.conform,
      fields: read.fields,
      receivedOn: form.receivedOn,
      // The timeline keeps forever: each answer by name, and no text longer than a form holds.
      kept: {
        form: {
          subscriber: bounded(form.subscriber),
          fund: bounded(form.fund),
          shareClass: bounded(form.shareClass),
          amount: form.amount,
          entryFeeBp: form.entryFeeBp,
          signed: form.signed,
          signedOn: form.signedOn,
          receivedOn: form.receivedOn,
        },
        formChecks: read.formChecks,
        formPages: read.formPages,
        formPageCount: read.formPageCount,
        mandatePageCount: read.mandatePageCount,
        mandate: read.mandate
          ? {
              holder: bounded(read.mandate.holder),
              signed: read.mandate.signed,
              signedOn: read.mandate.signedOn ?? null,
            }
          : null,
        mandateChecks: read.mandateChecks,
      },
    }
  }

/**
 * D2 PAR-33 « Déposer un bulletin signé sur papier »: the reading the dialog shows before the
 * adviser files, on the scans uploaded for this order. The day read in the box of page 4 is
 * proposed when it may be filed (from the attestation to today), else left to the adviser.
 */
export async function readForFiling(
  db: Database,
  w: Writer,
  storage: Storage,
  engine: PaperEngine | null,
  id: string,
  input: { documentId?: string; mandateDocumentId?: string },
): Promise<Outcome<PaperRead & { receivedOn: string | null }>> {
  // D3 BO-21-papier: the middle office reads its own scan where it may record the
  // signature, with no adviser's filing waiting (that one was read when filed).
  const refusal =
    w.rights.audience === 'backoffice'
      ? await mayRecordPaper(db, w, id)
      : await mayFilePaper(db, w, id)
  if (refusal) return refusal
  const [sub] = await db.select().from(t.subscription).where(eq(t.subscription.id, id))
  if (!sub) return notFound()
  const form = await paperScan(db, sub, input.documentId, PAPER_FORM)
  if (!form) return invalid({ documentId: 'required' })
  const mandate = input.mandateDocumentId
    ? await paperScan(db, sub, input.mandateDocumentId, PAPER_MANDATE)
    : null
  if (input.mandateDocumentId && !mandate) return invalid({ mandateDocumentId: 'unknown' })
  if (mandate && methodOf(sub, await debitLimit(db, sub)) !== 'direct_debit') {
    return invalid({ mandateDocumentId: 'not_direct_debit' })
  }
  // A mandate in force pays the debit: a paper one is not taken, nor read (as the filing).
  if (mandate && (await mandateInForce(db, sub.id)))
    return invalid({ mandateDocumentId: 'in_force' })
  if (!engine) throw new ReadingUnavailable()
  const spent = await spendReading(db, w, sub, { form, mandate })
  if (spent) return spent
  const read = await readPaper(db, engine, storage, sub, { form, mandate })
  const day = receivedOn(read.form.receivedOn ?? undefined, w.now)
  const fits = typeof day === 'string' && day !== 'invalid' && day !== 'future'
  return ok({
    ...read,
    receivedOn: fits && day >= parisDay(sub.statusChangedAt) ? day : null,
  })
}

/** Whether the middle office may record a signature on paper on the order now (BO-21). */
async function mayRecordPaper(
  db: Database,
  w: Pick<Writer, 'rights'>,
  id: string,
): Promise<Refusal | null> {
  const transition = TRANSITIONS.record_offline_signature
  const decision = await authorize(db, w.rights, transition.right, { kind: 'subscription', id })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  const [sub] = await db.select().from(t.subscription).where(eq(t.subscription.id, id))
  if (!sub) return notFound()
  if (!transition.channels.includes(sub.channel) || !transition.from.includes(sub.status)) {
    return wrongStatus(sub.status)
  }
  if (await paperWaiting(db, sub)) return gateClosed('paper_waiting')
  return null
}
