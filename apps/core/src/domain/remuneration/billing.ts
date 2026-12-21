import { createHash, randomUUID } from 'node:crypto'
import { and, eq, gt, inArray, isNull, ne, sql } from 'drizzle-orm'
import { digest, newCode, seal } from '../auth/secrets'
import { personaOf } from '../auth/signIn'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { capReached, DOCUMENT_READ, dailyCap, UPLOAD_PREPARED } from '../demo/caps'
import { parisDay } from '../documents/received'
import { ACCEPTED_TYPES, checkUpload, MAX_UPLOAD_BYTES, type Storage } from '../documents/storage'
import { proposedRib, type RibEngine, type RibRead } from '../files/bank-reading'
import { compactIban, ibanValid } from '../files/fields'
import { atomically, invalid, notFound, type Outcome, ok, tooMany, wrongStatus } from '../outcome'
import {
  CODE_VALID_MINUTES,
  CODES_PER_ORDER_PER_HOUR,
  checkConfirmation,
  consumeCode,
  maskAddress,
  spendCodes,
} from '../signing/service'
import { ReadingUnavailable, type Scan, scanOf } from '../subscriptions/paper-reading'
import { record, type Tx, type Writer } from '../write'
import { headOf, type StatementRow, statementRow, termsOf } from './service'

/**
 * The firm head's own files and acts on its billing (D2 v147): « Déposer ma facture » on a
 * statement still « Émis » (PAR-53, states 2 and 3), and « Changer de compte » (PAR-60, state 3).
 * Each starts from a file the firm drops (« Pièce d'abord »): its invoice, read for its number and
 * amount; its RIB, read for the IBAN and the holder. The person checks what was read before it is
 * saved. A firm's file is a `document` of class `firm`, its head's only.
 *
 * The change of account is confirmed by a six-digit code by e-mail, as the investor's (INV-101),
 * sealed for its own act; 1vest checks the new account before any payment
 * (`bank_details_unverified` on every statement not yet approved: an approved one waits for
 * nothing by the schema's rule, and the payment, another lot's, checks `billing_iban_verified_on`).
 */

/**
 * What the engine reads on a firm's invoice: its number, its amount with tax in cents; for
 * 1vest's check (D3 BO-84-releve-etats), its VAT in cents, who issued it and to whom.
 */
export type InvoiceRead = {
  number: string | null
  amount: number | null
  vat?: number | null
  issuer?: string | null
  addressee?: string | null
}
export type InvoiceEngine = { invoice(scan: Scan): Promise<InvoiceRead> }

export const FIRM_INVOICE_CATEGORY = 'firm_invoice'
export const FIRM_RIB_CATEGORY = 'firm_rib'
/** A yearly review's « Compte rendu » (PAR-62): filed, never read by the engine. */
export const FIRM_REVIEW_REPORT_CATEGORY = 'client_review_report'
const CATEGORIES = [FIRM_INVOICE_CATEGORY, FIRM_RIB_CATEGORY, FIRM_REVIEW_REPORT_CATEGORY] as const
export type FirmCategory = (typeof CATEGORIES)[number]
/** What the change of account's code is sealed for: never a file's nor an order's. */
const BILLING_ACCOUNT_ACT = 'billing-account'
const NUMBER_MAX = 60
const TITLE_MAX = 200
const keyPrefix = (firmId: string) => `firms/${firmId}/`
/** The staff's line of what the engine read on a firm's file, for 1vest's review. */
export const FIRM_FILE_READ = 'firm.document_read'
const ibanDigest = (iban: string | null) =>
  iban ? createHash('sha256').update(compactIban(iban)).digest('hex') : null

/** What the engine read on this file (`FIRM_FILE_READ`), if it was read. */
async function readingOf(db: Database | Tx, firmId: string, documentId: string) {
  const [row] = await db
    .select({ after: t.timelineEvent.after })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'organisation'),
        eq(t.timelineEvent.subjectId, firmId),
        eq(t.timelineEvent.action, FIRM_FILE_READ),
        sql`${t.timelineEvent.after}->>'documentId' = ${documentId}`,
      ),
    )
    .limit(1)
  return (row?.after ?? null) as Record<string, unknown> | null
}

/** Keeps what was read, staff-only: the line the typed values are compared with. */
async function keepReading(
  db: Database,
  w: Writer,
  firmId: string,
  after: Record<string, unknown>,
) {
  await atomically(db, async (tx) => {
    await record(tx, w, {
      subjectType: 'organisation',
      subjectId: firmId,
      action: FIRM_FILE_READ,
      after,
      staffOnly: true,
    })
    return ok(null)
  })
}

/**
 * `POST /v1/partner/firm/uploads` `{ mimeType, sizeBytes }`: a signed URL for a key under the
 * firm, for its head only; each one counts in the day's uploads (#160, point 4). A review's
 * report from a household's file goes through `prepareReviewUpload` (any adviser of the firm).
 */
export async function prepareFirmUpload(
  db: Database,
  w: Writer,
  storage: Storage,
  input: { mimeType: string; sizeBytes: number },
  firmOf: (rights: Writer['rights']) => Outcome<string> = (rights) => headOf(rights),
): Promise<Outcome<{ key: string; url: string; token: string }>> {
  const head = firmOf(w.rights)
  if (!head.ok) return head
  if (!(input.mimeType in ACCEPTED_TYPES)) return invalid({ mimeType: 'not_accepted' })
  if (
    !Number.isInteger(input.sizeBytes) ||
    input.sizeBytes <= 0 ||
    input.sizeBytes > MAX_UPLOAD_BYTES
  ) {
    return invalid({ sizeBytes: 'too_large' })
  }
  const prepared = await atomically(db, async (tx) => {
    if (await capReached(tx as unknown as Database, w.rights.userId, 'uploads', w.now)) {
      return dailyCap('uploads')
    }
    await record(tx, w, {
      subjectType: 'organisation',
      subjectId: head.value,
      action: UPLOAD_PREPARED,
      after: { mimeType: input.mimeType, sizeBytes: input.sizeBytes },
      staffOnly: true,
    })
    return ok(`${keyPrefix(head.value)}${randomUUID()}`)
  })
  if (!prepared.ok) return prepared
  return ok({ key: prepared.value, ...(await storage.signedUploadUrl(prepared.value)) })
}

export type Dropped = { key?: unknown; mimeType?: unknown; title?: unknown }

/**
 * Files the bytes uploaded under the firm's key as its document, then counts a reading in the
 * day's share (`demo/caps.ts`) before the engine is called: one transaction. A review's report
 * is not read, so it counts no reading.
 */
export async function fileAndCount(
  db: Database,
  w: Writer,
  storage: Storage,
  firmId: string,
  category: FirmCategory,
  input: Dropped,
): Promise<Outcome<string>> {
  const prepared = await prepareFirmFile(storage, firmId, category, input)
  if (!prepared.ok) return prepared
  return atomically(db, (tx) => fileFirmDocument(tx, w, prepared.value))
}

/** A dropped file checked before any write: of this firm's keys, uploaded, of a type taken. */
export type PreparedFirmFile = {
  documentId: string
  firmId: string
  category: FirmCategory
  key: string
  title: string
  mimeType: string
  bytes: Buffer | Uint8Array
}

/** The checks of {@link fileAndCount} that read the storage, outside any transaction. */
export async function prepareFirmFile(
  storage: Storage,
  firmId: string,
  category: FirmCategory,
  input: Dropped,
): Promise<Outcome<PreparedFirmFile>> {
  const key = typeof input.key === 'string' ? input.key : ''
  const documentId = key.slice(keyPrefix(firmId).length)
  if (!key.startsWith(keyPrefix(firmId)) || !/^[0-9a-f-]{36}$/.test(documentId)) {
    return invalid({ key: 'not_this_firms' })
  }
  const mimeType = typeof input.mimeType === 'string' ? input.mimeType : ''
  const title =
    typeof input.title === 'string' && input.title.trim()
      ? input.title.trim().slice(0, TITLE_MAX)
      : category
  const bytes = await storage.read(key)
  if (!bytes) return invalid({ key: 'nothing_uploaded' })
  const check = checkUpload(bytes, mimeType)
  if (check !== 'ok') return invalid({ file: check })
  return ok({ documentId, firmId, category, key, title, mimeType, bytes })
}

/** Files a prepared document under the firm, in the caller's transaction. */
export async function fileFirmDocument(
  tx: Tx,
  w: Writer,
  file: PreparedFirmFile,
): Promise<Outcome<string>> {
  const { documentId, firmId, category, key } = file
  const [taken] = await tx
    .select({ id: t.document.id })
    .from(t.document)
    .where(eq(t.document.id, documentId))
  if (taken) return invalid({ key: 'already_filed' })
  const read = category !== FIRM_REVIEW_REPORT_CATEGORY
  if (read && (await capReached(tx as unknown as Database, w.rights.userId, 'readings', w.now))) {
    return dailyCap('readings')
  }
  await tx.insert(t.document).values({
    id: documentId,
    class: 'firm',
    category,
    title: file.title,
    adviserFirmId: firmId,
    visibility: 'holder',
    storageKey: key,
    mimeType: file.mimeType,
    sizeBytes: file.bytes.length,
    sha256: createHash('sha256').update(file.bytes).digest('hex'),
    source: 'in_app',
    uploadedBy: w.rights.userId,
    publishedAt: w.now,
    createdAt: w.now,
  })
  await record(tx, w, {
    subjectType: 'organisation',
    subjectId: firmId,
    action: read ? DOCUMENT_READ : 'firm.document_filed',
    after: { documentId, category },
    staffOnly: true,
  })
  return ok(documentId)
}

/** A file of the firm, of this category, not deleted: its id, or null. */
export async function firmDocument(
  db: Database | Tx,
  firmId: string,
  category: FirmCategory,
  id: unknown,
): Promise<string | null> {
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) return null
  const [doc] = await db
    .select({ id: t.document.id })
    .from(t.document)
    .where(
      and(
        eq(t.document.id, id.toLowerCase()),
        eq(t.document.adviserFirmId, firmId),
        eq(t.document.category, category),
        isNull(t.document.deletedAt),
      ),
    )
  return doc?.id ?? null
}

/** The statement, if the session is the head of its firm; 404 for anyone else. */
async function headsStatement(db: Database | Tx, w: Writer, id: string) {
  const [found] = await db.select().from(t.retroStatement).where(eq(t.retroStatement.id, id))
  if (!found || !w.rights.firms.some((f) => f.adviserFirmId === found.adviserFirmId)) {
    return notFound()
  }
  const head = headOf(w.rights, found.adviserFirmId)
  return head.ok ? ok(found) : head
}

/**
 * `POST /v1/partner/firm/statements/{id}/invoice-reading` `{ key, mimeType, title }`: the firm's
 * invoice dropped, filed and read. Answers its document and what was read (null where nothing was
 * certain), for the head to check before « Déposer ».
 */
export async function readFirmInvoice(
  db: Database,
  w: Writer,
  storage: Storage,
  engine: InvoiceEngine | null,
  statementId: string,
  input: Dropped,
): Promise<Outcome<InvoiceRead & { documentId: string }>> {
  const found = await headsStatement(db, w, statementId)
  if (!found.ok) return found
  if (found.value.status !== 'issued') return wrongStatus(found.value.status)
  if (!engine) throw new ReadingUnavailable()
  const filed = await fileAndCount(
    db,
    w,
    storage,
    found.value.adviserFirmId,
    FIRM_INVOICE_CATEGORY,
    input,
  )
  if (!filed.ok) return filed
  const raw = await engine.invoice(await scanOf(db, storage, filed.value))
  const read = {
    number: raw.number?.trim().slice(0, NUMBER_MAX) || null,
    amount: Number.isInteger(raw.amount) && (raw.amount as number) >= 0 ? raw.amount : null,
  }
  // 1vest's check reads also its VAT, its issuer and its addressee; the head checks only the
  // number and the amount, which it types.
  await keepReading(db, w, found.value.adviserFirmId, {
    documentId: filed.value,
    ...read,
    vat: Number.isInteger(raw.vat) && (raw.vat as number) >= 0 ? raw.vat : null,
    issuer: raw.issuer?.trim().slice(0, TITLE_MAX) || null,
    addressee: raw.addressee?.trim().slice(0, TITLE_MAX) || null,
  })
  return ok({ documentId: filed.value, ...read })
}

/**
 * `POST /v1/partner/firm/statements/{id}/actions/deposit-invoice` `{ documentId, number, amount }`
 * (D2 PAR-53, state 2): the firm's own invoice replaces the one 1vest drew up. Its amount must
 * be the statement's, tax included (state 3, `amount: mismatch`). The statement reads « Facture
 * reçue ». 409 past « Émis ».
 */
export async function depositInvoice(
  db: Database,
  w: Writer,
  id: string,
  input: { documentId?: unknown; number?: unknown; amount?: unknown },
): Promise<Outcome<StatementRow>> {
  const found = await headsStatement(db, w, id)
  if (!found.ok) return found
  const number = typeof input.number === 'string' ? input.number.trim() : ''
  if (!number) return invalid({ number: 'required' })
  if (number.length > NUMBER_MAX) return invalid({ number: 'too_long' })
  if (typeof input.amount !== 'number' || !Number.isInteger(input.amount) || input.amount < 0) {
    return invalid({ amount: 'required' })
  }
  const amount = input.amount
  return atomically(db, async (tx) => {
    const [s] = await tx
      .select()
      .from(t.retroStatement)
      .where(eq(t.retroStatement.id, id))
      .for('update')
    if (!s) return notFound()
    if (s.status !== 'issued') return wrongStatus(s.status)
    const documentId = await firmDocument(
      tx,
      s.adviserFirmId,
      FIRM_INVOICE_CATEGORY,
      input.documentId,
    )
    if (!documentId) {
      return invalid({ documentId: input.documentId ? 'unknown_document' : 'required' })
    }
    // One invoice, one statement.
    const [used] = await tx
      .select({ id: t.retroStatement.id })
      .from(t.retroStatement)
      .where(and(eq(t.retroStatement.invoiceDocumentId, documentId), ne(t.retroStatement.id, id)))
    if (used) return invalid({ documentId: 'already_used' })
    // D2 v153 (`PAR-53-refus-etats`, state 3): a number 1vest already received from the firm,
    // on any of its statements, refused or not, is said under the field.
    const [seen] = await tx
      .select({ id: t.timelineEvent.id })
      .from(t.timelineEvent)
      .innerJoin(t.retroStatement, eq(t.retroStatement.id, t.timelineEvent.subjectId))
      .where(
        and(
          eq(t.timelineEvent.subjectType, 'retro_statement'),
          eq(t.timelineEvent.action, 'retro_statement.invoice_deposited'),
          eq(t.retroStatement.adviserFirmId, s.adviserFirmId),
          sql`lower(${t.timelineEvent.after}->>'invoiceNumber') = lower(${number})`,
        ),
      )
      .limit(1)
    if (seen) return invalid({ number: 'already_used' })
    if (amount !== s.amountWithTax) return invalid({ amount: 'mismatch' })
    const reading = await readingOf(tx, s.adviserFirmId, documentId)
    const [updated] = await tx
      .update(t.retroStatement)
      .set({
        status: 'invoice_received',
        invoiceIssuer: 'firm',
        invoiceDocumentId: documentId,
        invoiceNumber: number,
        invoiceReceivedAt: w.now,
        invoiceReceivedBy: w.rights.userId,
        updatedAt: w.now,
      })
      .where(eq(t.retroStatement.id, id))
      .returning()
    await record(tx, w, {
      subjectType: 'retro_statement',
      subjectId: id,
      action: 'retro_statement.invoice_deposited',
      before: { status: s.status, invoiceNumber: s.invoiceNumber, invoiceIssuer: s.invoiceIssuer },
      after: {
        status: 'invoice_received',
        invoiceNumber: number,
        documentId,
        // What the head kept of the reading, field by field, for 1vest's review.
        asRead: { number: reading?.number === number, amount: reading?.amount === amount },
      },
    })
    const terms = await termsOf(tx, s.adviserFirmId)
    return ok(statementRow(updated as typeof s, terms?.firstDay ?? null))
  })
}

/**
 * `POST /v1/partner/firm/billing/rib-reading` `{ key, mimeType, title }` (D2 PAR-60, state 3):
 * the firm's RIB dropped, filed and read. Answers its document and the account read; an IBAN
 * only when it passes its check.
 */
export async function readFirmRib(
  db: Database,
  w: Writer,
  storage: Storage,
  engine: RibEngine | null,
  input: Dropped,
): Promise<Outcome<RibRead & { documentId: string }>> {
  const head = headOf(w.rights)
  if (!head.ok) return head
  if (!engine) throw new ReadingUnavailable()
  const filed = await fileAndCount(db, w, storage, head.value, FIRM_RIB_CATEGORY, input)
  if (!filed.ok) return filed
  const read = proposedRib(await engine.rib(await scanOf(db, storage, filed.value)))
  // The firm's account: its end and an unkeyed digest, its holder; the RIB holds it whole.
  await keepReading(db, w, head.value, {
    documentId: filed.value,
    ibanEnd: read.iban ? read.iban.slice(-4) : null,
    ibanDigest: ibanDigest(read.iban),
    accountHolder: read.accountHolder,
  })
  return ok({ documentId: filed.value, ...read })
}

/**
 * `POST /v1/partner/firm/billing/code`: the code that confirms a change of account, by e-mail to
 * the head (« Le code confirme que c'est bien vous »). Answers the masked address and the end of
 * validity; the code leaves only sealed in the outbox, and to the domain's own caller.
 */
export function requestBillingCode(
  db: Database,
  w: Writer,
  secret: string,
): Promise<Outcome<{ to: string; expiresAt: Date; code: string }>> {
  return requestFirmCode(db, w, secret, 'billing_account')
}

/** The acts a firm head confirms by a code, and what each code is sealed for. */
export const FIRM_CODE_ACTS = {
  billing_account: BILLING_ACCOUNT_ACT,
  attestation: 'attestation',
} as const

/**
 * A six-digit code by e-mail to the firm head, for one of its acts: the change of account, or
 * the signature of the yearly attestation (PAR-62, step 3). Codes of the firm count together
 * against the hour's limit.
 */
export async function requestFirmCode(
  db: Database,
  w: Writer,
  secret: string,
  purpose: keyof typeof FIRM_CODE_ACTS,
): Promise<Outcome<{ to: string; expiresAt: Date; code: string }>> {
  const head = headOf(w.rights)
  if (!head.ok) return head
  const firmId = head.value
  return atomically(db, async (tx) => {
    const [asked] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(t.signatureCode)
      .where(
        and(
          eq(t.signatureCode.adviserFirmId, firmId),
          eq(t.signatureCode.userId, w.rights.userId),
          gt(t.signatureCode.createdAt, new Date(w.now.getTime() - 3_600_000)),
        ),
      )
    if ((asked?.n ?? 0) >= CODES_PER_ORDER_PER_HOUR) return tooMany()
    const [user] = await tx
      .select({ email: t.appUser.email, locale: t.appUser.locale })
      .from(t.appUser)
      .where(eq(t.appUser.id, w.rights.userId))
    if (!user) return notFound()
    const id = randomUUID()
    const code = newCode()
    const expiresAt = new Date(w.now.getTime() + CODE_VALID_MINUTES * 60_000)
    // « Renvoyer le code »: a new code replaces the earlier ones, which end now.
    await spendCodes(tx, w.now, { adviserFirmId: firmId }, purpose, w.rights.userId)
    await tx.insert(t.signatureCode).values({
      id,
      adviserFirmId: firmId,
      userId: w.rights.userId,
      purpose,
      codeHash: digest(secret, 'code', `${FIRM_CODE_ACTS[purpose]}:${id}:${code}`),
      expiresAt,
      createdAt: w.now,
    })
    await tx.insert(t.outboxMessage).values({
      channel: 'email',
      recipientUserId: w.rights.userId,
      recipientAddress: user.email,
      template: 'signature-code',
      persona: personaOf(user.email),
      sendingApp: 'partner',
      params: {
        locale: user.locale,
        requestedAt: w.now.toISOString(),
        validMinutes: String(CODE_VALID_MINUTES),
        mode: purpose,
        sealed: seal(secret, { code }),
      },
      createdAt: w.now,
    })
    await record(tx, w, {
      subjectType: 'organisation',
      subjectId: firmId,
      action:
        purpose === 'billing_account' ? 'firm.billing_code_sent' : 'firm.attestation_code_sent',
      after: { expiresAt: expiresAt.toISOString() },
      staffOnly: true,
    })
    return ok({
      to: maskAddress(user.email, 5),
      expiresAt,
      code,
    })
  })
}

export type BillingAccount = { country: string; ibanEnd: string; changedOn: string }

/**
 * `PUT /v1/partner/firm/billing/account` `{ documentId, iban, code }` (D2 PAR-60, state 3): the
 * new account, its RIB named, once the code is checked; the code is used inside that write. The
 * account reads « À vérifier » until 1vest checks it, and every statement not yet approved
 * waits for that check (`bank_details_unverified`, in D2's order of the reasons).
 */
export async function changeBillingAccount(
  db: Database,
  w: Writer,
  input: { documentId?: unknown; iban?: unknown },
  code: unknown,
  secret: string,
): Promise<Outcome<BillingAccount>> {
  const head = headOf(w.rights)
  if (!head.ok) return head
  const firmId = head.value
  const documentId = await firmDocument(db, firmId, FIRM_RIB_CATEGORY, input.documentId)
  if (!documentId) {
    return invalid({ documentId: input.documentId ? 'unknown_document' : 'required' })
  }
  const iban = typeof input.iban === 'string' ? compactIban(input.iban) : ''
  if (!iban) return invalid({ iban: 'required' })
  if (!ibanValid(iban)) return invalid({ iban: 'invalid' })
  const checked = await checkConfirmation(
    db,
    w,
    { adviserFirmId: firmId },
    'billing_account',
    { method: 'email_code', code },
    secret,
    BILLING_ACCOUNT_ACT,
  )
  if (!checked.ok) return checked
  const today = parisDay(w.now)
  return atomically(db, async (tx) => {
    await consumeCode(tx, checked.value.codeId, w.now)
    const [before] = await tx
      .select({
        iban: t.organisation.billingIban,
        verifiedOn: t.organisation.billingIbanVerifiedOn,
      })
      .from(t.organisation)
      .where(eq(t.organisation.id, firmId))
      .for('update')
    if (!before) return notFound()
    await tx
      .update(t.organisation)
      .set({
        billingIban: iban,
        billingIbanChangedOn: today,
        billingIbanVerifiedOn: null,
        billingIbanVerifiedBy: null,
        updatedAt: w.now,
      })
      .where(eq(t.organisation.id, firmId))
    // Every statement whose payment may still wait now waits for 1vest's check; the enum's
    // order is D2's order of the reasons.
    const held = await tx
      .update(t.retroStatement)
      .set({
        holdReasons: sql`ARRAY(SELECT DISTINCT r FROM unnest(${t.retroStatement.holdReasons} || 'bank_details_unverified'::app.retro_hold_reason) AS r ORDER BY r)`,
        updatedAt: w.now,
      })
      .where(
        and(
          eq(t.retroStatement.adviserFirmId, firmId),
          inArray(t.retroStatement.status, ['issued', 'invoice_received']),
        ),
      )
      .returning({ id: t.retroStatement.id })
    await record(tx, w, {
      subjectType: 'organisation',
      subjectId: firmId,
      action: 'firm.billing_account_changed',
      // The account's end only: the RIB holds it whole, for 1vest's check (BO-84),
      // and when 1vest had checked it (BO-84's « Ancien compte … vérifié le … »).
      before: {
        ibanEnd: before.iban ? before.iban.replace(/\s+/g, '').slice(-4) : null,
        country: before.iban ? compactIban(before.iban).slice(0, 2) : null,
        verifiedOn: before.verifiedOn,
      },
      after: {
        ibanEnd: iban.slice(-4),
        documentId,
        method: 'email_code',
        asRead: {
          iban: (await readingOf(tx, firmId, documentId))?.ibanDigest === ibanDigest(iban),
        },
        held: held.map((h) => h.id),
      },
      staffOnly: true,
    })
    return ok({ country: iban.slice(0, 4), ibanEnd: iban.slice(-4), changedOn: today })
  })
}
