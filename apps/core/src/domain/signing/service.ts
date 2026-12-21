import { createHash, randomUUID } from 'node:crypto'
import { t as text } from '@1vest/i18n'
import { and, asc, desc, eq, gt, inArray, isNull, lt, ne, sql } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import { digest, newCode, sameDigest, seal } from '../auth/secrets'
import { personaOf } from '../auth/signIn'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { type Storage, StorageUnavailable } from '../documents/storage'
import { signingRefusal } from '../files/restricted'
import { commitmentMissingOf } from '../institutional/commitment'
import {
  atomically,
  forbidden,
  gateClosed,
  invalid,
  notFound,
  type Outcome,
  ok,
  Refused,
  tooMany,
  wrongStatus,
} from '../outcome'
import { concentrationAnswered } from '../subscriptions/concentration'
import { holderCaseRefusal } from '../subscriptions/holder-case'
import { paperWaiting } from '../subscriptions/paper'
import { clientUsers, holderPlace } from '../subscriptions/people'
import { notify, record, type Tx, type Writer } from '../write'
import { checkFaceId, consumeChallenge, FACE_ID_PURPOSES } from './face-id'
import { FORM_CATEGORY, formVersion, renderForm } from './form'

/**
 * Read, then sign (foundations, section 10; investor PRD INV-54 and INV-68; issue 68, decided by
 * the owner on 27 and 28 November 2026). Each signatory reads the key information document, the
 * fund rules and the subscription form to their end before a code is sent or a signature taken;
 * each reading is recorded on the server. A new version of a document makes it unread again,
 * until the first signature in force freezes the versions every signatory reads and signs. The
 * code is six digits sent by e-mail, valid ten minutes, three attempts (INV-54); Face ID only on
 * a device of the signer with Face ID on (MOB-04). An offline signature recorded by the middle
 * office has no reading: the signed paper form is the evidence.
 */
type Subscription = typeof t.subscription.$inferSelect
export type Category = 'kid' | 'regulation' | 'subscription_form'
export const CATEGORIES: readonly Category[] = ['kid', 'regulation', FORM_CATEGORY]

export type ReadingLine = {
  category: Category
  documentId: string | null
  title: string
  version: string
  pages: number
  /** The furthest page reached, 0 while the document was never opened. */
  page: number
  readAt: Date | null
}

export const CODE_VALID_MINUTES = 10
export const CODE_ATTEMPTS = 3
/** Codes asked per signatory and order in an hour, all purposes, as sign-in's per address. */
export const CODES_PER_ORDER_PER_HOUR = 5
export type CodePurpose =
  | 'sign'
  | 'mandate'
  | 'file'
  | 'billing_account'
  | 'attestation'
  | 'redemption'
  | 'team'
  | 'vote'
/**
 * What a code confirms: an order (its id alone, as before), a file (INV-48), a firm's account
 * (D2 PAR-60, state 3), a holder's redemption (INV-26, #563), or a change of an LP team's rights
 * (INV-72), sealed for its act.
 */
export type CodeSubject =
  | string
  | { investorFileId: string }
  | { adviserFirmId: string }
  | { holderId: string }
  | { clientGroupId: string }
const codeOf = (subject: CodeSubject) =>
  typeof subject === 'string'
    ? eq(t.signatureCode.subscriptionId, subject)
    : 'investorFileId' in subject
      ? eq(t.signatureCode.investorFileId, subject.investorFileId)
      : 'holderId' in subject
        ? eq(t.signatureCode.holderId, subject.holderId)
        : 'clientGroupId' in subject
          ? eq(t.signatureCode.clientGroupId, subject.clientGroupId)
          : eq(t.signatureCode.adviserFirmId, subject.adviserFirmId)

/** The statuses in which a signatory signs the form: retail, then institutional. */
const SIGNING = ['awaiting_signature', 'compliance_approved'] as const

/**
 * The statuses in which the signatory reads: the signature's, and the journey before it, so that
 * a document read to its end earlier in the journey arrives as « Lu » (INV-54, INV-51).
 */
const READING = [
  'draft',
  'awaiting_investor',
  'awaiting_adviser',
  'awaiting_signature',
  'invited',
  'vehicle_selected',
  'kyb_in_progress',
  'compliance_approved',
] as const

/**
 * The first signature in force of an institutional order, which freezes what its other
 * signatories read: the order as it stands, on the screen, not paper. A retail order has one
 * signatory, whose signature ends the reading.
 */
async function firstSignature(tx: Database | Tx, sub: Subscription) {
  if (sub.channel !== 'institutional') return null
  const { orderFingerprint } = await import('../subscriptions/service')
  const [row] = await tx
    .select({ userId: t.signature.signatoryUserId, signedAt: t.signature.signedAt })
    .from(t.signature)
    .where(
      and(
        eq(t.signature.subscriptionId, sub.id),
        eq(t.signature.subject, FORM_CATEGORY),
        eq(t.signature.documentFingerprint, orderFingerprint(sub)),
        inArray(t.signature.method, ['email_code', 'face_id']),
      ),
    )
    .orderBy(asc(t.signature.signedAt))
    .limit(1)
  return row ?? null
}

/** The latest published KID and fund rules of the order's fund, of its class or of the fund. */
async function fundDocuments(tx: Database | Tx, sub: Subscription) {
  const rows = await tx
    .select({
      id: t.document.id,
      category: t.document.category,
      title: t.document.title,
      shareClassId: t.document.shareClassId,
      pageCount: t.document.pageCount,
      publishedAt: t.document.publishedAt,
      createdAt: t.document.createdAt,
    })
    .from(t.document)
    .where(
      and(
        eq(t.document.fundId, sub.fundId),
        eq(t.document.class, 'generic'),
        inArray(t.document.category, ['kid', 'regulation']),
        // A document the staff keep (a KID filed for a class not yet published) is no one's to sign.
        ne(t.document.visibility, 'staff_only'),
        isNull(t.document.deletedAt),
      ),
    )
    // The latest published first; one with no date of publication after every dated one.
    .orderBy(sql`${t.document.publishedAt} desc nulls last`, desc(t.document.createdAt))
  const pick = (category: string) =>
    rows.find(
      (r) => r.category === category && (!r.shareClassId || r.shareClassId === sub.shareClassId),
    )
  return { kid: pick('kid'), regulation: pick('regulation') }
}

type Line = Omit<ReadingLine, 'page' | 'readAt'>

/** The fund's documents to read now, KID then rules, and whether their versions are frozen. */
async function fundLines(
  tx: Database | Tx,
  sub: Subscription,
): Promise<{ lines: Line[]; frozen: boolean }> {
  const first = await firstSignature(tx, sub)
  const lines: Line[] = []
  // The versions the first signatory read and signed, while that signature holds.
  const frozen = first
    ? await tx
        .select()
        .from(t.documentReading)
        .where(
          and(
            eq(t.documentReading.subscriptionId, sub.id),
            eq(t.documentReading.userId, first.userId as string),
          ),
        )
    : []
  // The version in force at that signature: the last read to its end before it.
  const signedOn = (category: Category) =>
    frozen
      .filter(
        (r) =>
          r.category === category &&
          r.readAt &&
          first &&
          r.readAt.getTime() <= first.signedAt.getTime(),
      )
      .sort((a, b) => (b.readAt?.getTime() ?? 0) - (a.readAt?.getTime() ?? 0))[0]
  const docs = await fundDocuments(tx, sub)
  for (const category of ['kid', 'regulation'] as const) {
    const kept = signedOn(category)
    if (kept?.documentId) {
      const [doc] = await tx
        .select({ title: t.document.title })
        .from(t.document)
        .where(eq(t.document.id, kept.documentId))
      lines.push({
        category,
        documentId: kept.documentId,
        title: doc?.title ?? '',
        version: kept.version,
        pages: kept.pages,
      })
      continue
    }
    const doc = docs[category]
    // A document the data do not hold has no line (a class with no KID in the data).
    if (!doc) continue
    lines.push({
      category,
      documentId: doc.id,
      title: doc.title,
      version: doc.id,
      pages: Math.max(1, doc.pageCount ?? 1),
    })
  }
  return { lines, frozen: Boolean(first) }
}

/** What the form declares read: the fund's documents the signatory reads (a class may lack a KID). */
const declared = (lines: Line[]) =>
  lines.flatMap((l) => (l.category === 'kid' || l.category === 'regulation' ? [l.category] : []))

/** The documents to read now, without a reading: KID, rules, form, in reading order. */
async function documentsToRead(
  tx: Database | Tx,
  sub: Subscription,
  locale: 'fr' | 'en',
  now: Date,
): Promise<{ lines: Line[]; frozen: boolean }> {
  const { lines, frozen } = await fundLines(tx, sub)
  const form = await renderForm(tx, sub, locale, now, declared(lines))
  if (form) {
    lines.push({
      category: FORM_CATEGORY,
      documentId: null,
      title: form.title,
      version: form.version,
      pages: form.pages,
    })
  }
  return { lines, frozen }
}

async function readingLines(
  tx: Database | Tx,
  sub: Subscription,
  userId: string,
  locale: 'fr' | 'en',
  now: Date,
): Promise<{ frozen: boolean; documents: ReadingLine[] }> {
  const { lines, frozen } = await documentsToRead(tx, sub, locale, now)
  const mine = await tx
    .select()
    .from(t.documentReading)
    .where(and(eq(t.documentReading.subscriptionId, sub.id), eq(t.documentReading.userId, userId)))
  return {
    frozen,
    documents: lines.map((line) => {
      const row = mine.find((r) => r.category === line.category && r.version === line.version)
      return { ...line, page: row?.page ?? 0, readAt: row?.readAt ?? null }
    }),
  }
}

/** Whether the signatory has read every document of the order to its end, in its version now. */
export async function readingsDone(
  tx: Database | Tx,
  sub: Subscription,
  userId: string,
  now: Date,
): Promise<boolean> {
  // In the signatory's language, as they read it: the form's version is its language's.
  const { documents } = await readingLines(tx, sub, userId, await localeOf(tx, userId), now)
  return documents.length > 0 && documents.every((d) => d.readAt !== null)
}

/** How many documents of the order the signatory has still to read to their end (INV-68's line). */
export async function readingsLeft(
  tx: Database | Tx,
  sub: Subscription,
  userId: string,
  now: Date,
): Promise<number> {
  const { documents } = await readingLines(tx, sub, userId, await localeOf(tx, userId), now)
  return documents.filter((d) => d.readAt === null).length
}

async function localeOf(tx: Database | Tx, userId: string): Promise<'fr' | 'en'> {
  const [user] = await tx
    .select({ locale: t.appUser.locale })
    .from(t.appUser)
    .where(eq(t.appUser.id, userId))
  return user?.locale === 'en' ? 'en' : 'fr'
}

async function orderOf(tx: Database | Tx, id: string): Promise<Subscription | null> {
  const [sub] = await tx.select().from(t.subscription).where(eq(t.subscription.id, id))
  return sub ?? null
}

/** GET readings: the caller's readings of the order's documents (INV-54 « Lisez les documents »). */
export async function getReadings(
  db: Database,
  w: Writer,
  subscriptionId: string,
): Promise<Outcome<{ frozen: boolean; documents: ReadingLine[] }>> {
  const decision = await authorize(db, w.rights, 'subscription.read', {
    kind: 'subscription',
    id: subscriptionId,
  })
  if (!decision.allowed) return notFound()
  const sub = await orderOf(db, subscriptionId)
  if (!sub) return notFound()
  return ok(
    await readingLines(db, sub, w.rights.userId, await localeOf(db, w.rights.userId), w.now),
  )
}

/** The form of the order as it stands, as a PDF (INV-54: « can be opened before signing »). */
export async function formPdf(
  db: Database,
  w: Writer,
  subscriptionId: string,
): Promise<Outcome<{ bytes: Uint8Array; title: string; filename: string }>> {
  const decision = await authorize(db, w.rights, 'subscription.read', {
    kind: 'subscription',
    id: subscriptionId,
  })
  if (!decision.allowed) return notFound()
  const sub = await orderOf(db, subscriptionId)
  if (!sub) return notFound()
  const { lines } = await fundLines(db, sub)
  const locale = await localeOf(db, w.rights.userId)
  const form = await renderForm(db, sub, locale, w.now, declared(lines))
  if (!form) return invalid({ form: 'incomplete' })
  return ok({ bytes: form.bytes, title: form.title, filename: text('form.filename', locale) })
}

/**
 * Whether the caller's signature of the order, in its state now, is in force: as `sign` reads
 * it, a retail order whose signature was cleared is signed again.
 */
async function signedAlready(tx: Tx, sub: Subscription, userId: string) {
  if (sub.channel !== 'institutional' && sub.signedAt === null) return false
  const { orderFingerprint } = await import('../subscriptions/service')
  const [row] = await tx
    .select({ id: t.signature.id })
    .from(t.signature)
    .where(
      and(
        eq(t.signature.subscriptionId, sub.id),
        eq(t.signature.subject, FORM_CATEGORY),
        eq(t.signature.signatoryUserId, userId),
        eq(t.signature.documentFingerprint, orderFingerprint(sub)),
      ),
    )
  return Boolean(row)
}

/** Who may read to sign: the signatory themself, on the investor side, never on their behalf. */
async function signer(db: Database, w: Writer, subscriptionId: string) {
  const decision = await authorize(db, w.rights, 'subscription.sign', {
    kind: 'subscription',
    id: subscriptionId,
  })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  if (w.rights.audience !== 'investor' || w.onBehalfOfHolderId) return forbidden()
  return null
}

/**
 * POST readings: the page reached in a document, and its end once the last page was shown. The
 * furthest page is kept; a lower page changes nothing. Only the version to read now counts.
 */
export async function recordReading(
  db: Database,
  w: Writer,
  subscriptionId: string,
  input: { category?: unknown; version?: unknown; page?: unknown; done?: unknown },
): Promise<Outcome<{ frozen: boolean; documents: ReadingLine[] }>> {
  const refusal = await signer(db, w, subscriptionId)
  if (refusal) return refusal
  const category = CATEGORIES.find((c) => c === input.category)
  if (!category) return invalid({ category: CATEGORIES.join('|') })
  if (typeof input.version !== 'string') return invalid({ version: 'required' })
  if (!Number.isSafeInteger(input.page)) return invalid({ page: 'invalid' })
  if (input.done != null && typeof input.done !== 'boolean') return invalid({ done: 'invalid' })
  const page = input.page as number
  const locale = await localeOf(db, w.rights.userId)
  return atomically(db, async (tx) => {
    const [sub] = await tx
      .select()
      .from(t.subscription)
      .where(eq(t.subscription.id, subscriptionId))
      .for('update')
    if (!sub) return notFound()
    if (!(READING as readonly string[]).includes(sub.status)) return wrongStatus(sub.status)
    if (await signedAlready(tx, sub, w.rights.userId)) return wrongStatus(sub.status)
    const { documents } = await readingLines(tx, sub, w.rights.userId, locale, w.now)
    const line = documents.find((d) => d.category === category)
    if (!line) return invalid({ category: 'none' })
    if (line.version !== input.version) return invalid({ version: 'stale' })
    if (page < 1 || page > line.pages) return invalid({ page: 'invalid' })
    if (input.done === true && page !== line.pages) return invalid({ done: 'not_at_end' })
    const furthest = Math.max(page, line.page ?? 0)
    const ends = input.done === true && !line.readAt
    if (furthest === line.page && !ends) {
      return ok(await readingLines(tx, sub, w.rights.userId, locale, w.now))
    }
    const readAt = line.readAt ?? (ends ? w.now : null)
    await tx
      .insert(t.documentReading)
      .values({
        subscriptionId: sub.id,
        userId: w.rights.userId,
        category,
        documentId: line.documentId,
        version: line.version,
        pages: line.pages,
        page: furthest,
        readAt,
        createdAt: w.now,
        updatedAt: w.now,
      })
      .onConflictDoUpdate({
        target: [
          t.documentReading.subscriptionId,
          t.documentReading.userId,
          t.documentReading.category,
          t.documentReading.version,
        ],
        set: { page: furthest, readAt, updatedAt: w.now },
      })
    // The end of a reading is the holder's to read again (« Lu le … »); a page reached is the
    // register's only.
    await record(tx, w, {
      subjectType: 'subscription',
      subjectId: sub.id,
      holderId: sub.holderId,
      action: ends ? 'subscription.document_read' : 'subscription.document_page_reached',
      after: { category, documentId: line.documentId, version: line.version, page: furthest },
      staffOnly: !ends,
    })
    return ok(await readingLines(tx, sub, w.rights.userId, locale, w.now))
  })
}

/** « n•••@… »; the firm head's codes (PAR-53, PAR-62, D2) draw five dots, the other screens three. */
export const maskAddress = (email: string, dots = 3) => {
  const [local = '', domain = ''] = email.split('@')
  return `${local.slice(0, 1)}${'•'.repeat(dots)}@${domain}`
}

/**
 * POST signature-code: six digits sent by e-mail to the signatory's address, valid ten minutes,
 * three attempts; a new code replaces the earlier one of the same purpose. `sign`: while a
 * document is unread, no code is sent (409 gate `documents_read`). `mandate`: the direct debit
 * chosen after the signature (INV-57). Answers the masked address and the end of validity; the
 * code itself leaves only sealed in the outbox, and to the domain's own caller (`code`), which
 * the route never answers.
 */
export async function requestSignatureCode(
  db: Database,
  w: Writer,
  subscriptionId: string,
  purpose: unknown,
  secret: string,
): Promise<Outcome<{ to: string; expiresAt: Date; code: string }>> {
  const refusal = await signer(db, w, subscriptionId)
  if (refusal) return refusal
  const which: CodePurpose | undefined =
    purpose == null ? 'sign' : (['sign', 'mandate'] as const).find((p) => p === purpose)
  if (!which) return invalid({ purpose: 'sign|mandate' })
  return atomically(db, async (tx) => {
    const [sub] = await tx
      .select()
      .from(t.subscription)
      .where(eq(t.subscription.id, subscriptionId))
      .for('update')
    if (!sub) return notFound()
    if (which === 'sign') {
      if (!(SIGNING as readonly string[]).includes(sub.status)) return wrongStatus(sub.status)
      if (await signedAlready(tx, sub, w.rights.userId)) return wrongStatus(sub.status)
      // #243, D1 6.94: a paper form waits for the middle office; nothing is signed online.
      if (await paperWaiting(tx, sub)) return gateClosed('paper_waiting')
      const held = await holderCaseRefusal(tx, w.rights.audience, sub, w.now)
      if (held) return held
      // A restricted file suspends the signature until its update (8.4); a refused one takes none.
      const fileHeld = await signingRefusal(tx, sub.holderId)
      if (fileHeld) return fileHeld
      // #66, investor PRD 10.1: an LP signatory gets no code before the commitment is complete.
      if (sub.channel === 'institutional') {
        if ((await commitmentMissingOf(tx, sub)).length > 0) return gateClosed('commitment')
      }
      if (!(await readingsDone(tx, sub, w.rights.userId, w.now)))
        return gateClosed('documents_read')
      // INV-52, rule 7: no code to sign an order whose alert waits for the holder's acceptance.
      if (!(await concentrationAnswered(tx, sub))) return invalid({ concentration: 'not_accepted' })
    } else {
      // A mandate's code: once the form is signed, while the method may still change (INV-57).
      const { METHOD_OPEN } = await import('../payments/service')
      if (sub.signedAt === null || !METHOD_OPEN.includes(sub.status)) return wrongStatus(sub.status)
    }
    // Each code brings three attempts and an e-mail: the asks are bounded, as sign-in's.
    const [asked] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(t.signatureCode)
      .where(
        and(
          eq(t.signatureCode.subscriptionId, sub.id),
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
    const id = crypto.randomUUID()
    const code = newCode()
    const expiresAt = new Date(w.now.getTime() + CODE_VALID_MINUTES * 60_000)
    // A new code replaces the earlier ones of its purpose: they end now and are spent, so that a
    // write that checked one of them and has not used it yet is refused (`consumeCode`), whatever
    // its clock.
    await spendCodes(tx, w.now, sub.id, which, w.rights.userId)
    await tx.insert(t.signatureCode).values({
      id,
      subscriptionId: sub.id,
      userId: w.rights.userId,
      purpose: which,
      codeHash: digest(secret, 'code', `signature:${id}:${code}`),
      expiresAt,
      createdAt: w.now,
    })
    await tx.insert(t.outboxMessage).values({
      channel: 'email',
      recipientUserId: w.rights.userId,
      recipientAddress: user.email,
      template: 'signature-code',
      persona: personaOf(user.email),
      sendingApp: 'investor',
      params: {
        locale: user.locale,
        requestedAt: w.now.toISOString(),
        validMinutes: String(CODE_VALID_MINUTES),
        ...(sub.channel === 'institutional' ? { mode: 'institutional' } : {}),
        // The code signs: never in clear outside the sender.
        sealed: seal(secret, { code }),
      },
      createdAt: w.now,
    })
    await record(tx, w, {
      subjectType: 'subscription',
      subjectId: sub.id,
      holderId: sub.holderId,
      action: 'subscription.signature_code_sent',
      after: { purpose: which, expiresAt: expiresAt.toISOString() },
      staffOnly: true,
    })
    return ok({ to: maskAddress(user.email), expiresAt, code })
  })
}

/**
 * Ends and spends the codes of a purpose not used yet on an order or a file, of one signatory or
 * of all: a write that checked one of them and has not used it yet is then refused
 * (`consumeCode`), whatever its clock.
 */
export async function spendCodes(
  tx: Tx,
  now: Date,
  subject: CodeSubject,
  purpose: CodePurpose,
  userId?: string,
) {
  await tx
    .update(t.signatureCode)
    .set({ expiresAt: now, attempts: CODE_ATTEMPTS })
    .where(
      and(
        codeOf(subject),
        ...(userId ? [eq(t.signatureCode.userId, userId)] : []),
        eq(t.signatureCode.purpose, purpose),
        isNull(t.signatureCode.usedAt),
        gt(t.signatureCode.expiresAt, now),
      ),
    )
}

/** What a checked confirmation leaves to use up inside its write: a code, or Face ID's challenge. */
export type Confirmed = { codeId: string | null; challengeId?: string | null }

export type Confirmation = {
  method?: 'email_code' | 'face_id'
  code?: unknown
  deviceId?: string | null
  /** Face ID's answer (#393): the challenge asked for this act, and its proof. */
  challenge?: unknown
  proof?: unknown
}

/**
 * Checks how the signatory confirms, before the write it confirms: the last code sent for this
 * order (or file) and purpose, still valid, with attempts left; or Face ID's proof from the calling
 * session's device (`face-id.ts`). A wrong code counts an attempt, kept although the write is refused. Answers the
 * code's row to consume inside the write (`consumeCode`), or a refusal.
 */
export async function checkConfirmation(
  db: Database,
  w: Writer,
  subject: CodeSubject,
  purpose: CodePurpose,
  how: Confirmation,
  secret: string,
  /** What the code was sealed for: a code sealed for another act of the same purpose never matches. */
  act = 'signature',
): Promise<Outcome<Confirmed>> {
  if (how.method === 'face_id') {
    // Face ID proved by the phone's secret, on the calling session's own device (#391, #393),
    // for the holder's signature of an order, a mandate or a file, and a redemption: never another act.
    const purposeOf = FACE_ID_PURPOSES.find((p) => p === purpose)
    // A redemption (#439): her act on the holder, the act her challenge was asked for.
    if (purposeOf === 'redemption' && typeof subject !== 'string' && 'holderId' in subject) {
      const proved = await checkFaceId(db, w, 'redemption', subject.holderId, how, secret, act)
      return proved.ok ? ok({ codeId: null, challengeId: proved.value.challengeId }) : proved
    }
    if (
      !purposeOf ||
      purposeOf === 'redemption' ||
      act !== 'signature' ||
      (typeof subject !== 'string' && !('investorFileId' in subject))
    )
      return invalid({ method: 'invalid' })
    const subjectId = typeof subject === 'string' ? subject : subject.investorFileId
    const proved = await checkFaceId(db, w, purposeOf, subjectId, how, secret)
    return proved.ok ? ok({ codeId: null, challengeId: proved.value.challengeId }) : proved
  }
  if (typeof how.code !== 'string' || !/^\d{6}$/.test(how.code)) return invalid({ code: 'invalid' })
  const code = how.code
  type Checked = { codeId: string | null; refused?: 'invalid' | 'attempts' }
  return atomically<Checked>(db, async (tx) => {
    const [row] = await tx
      .select()
      .from(t.signatureCode)
      .where(
        and(
          codeOf(subject),
          eq(t.signatureCode.userId, w.rights.userId),
          eq(t.signatureCode.purpose, purpose),
        ),
      )
      .orderBy(desc(t.signatureCode.createdAt), desc(t.signatureCode.expiresAt))
      .limit(1)
      .for('update')
    if (!row || row.usedAt) return invalid({ code: 'invalid' })
    if (row.attempts >= CODE_ATTEMPTS) return invalid({ code: 'attempts' })
    if (row.expiresAt.getTime() <= w.now.getTime()) return invalid({ code: 'expired' })
    if (sameDigest(row.codeHash, digest(secret, 'code', `${act}:${row.id}:${code}`))) {
      return ok({ codeId: row.id })
    }
    const attempts = row.attempts + 1
    await tx.update(t.signatureCode).set({ attempts }).where(eq(t.signatureCode.id, row.id))
    // The attempt is kept: the refusal is the answer, not a rollback.
    return ok({ codeId: null, refused: attempts >= CODE_ATTEMPTS ? 'attempts' : 'invalid' })
  }).then((outcome): Outcome<{ codeId: string | null }> => {
    if (!outcome.ok) return outcome
    const { codeId, refused } = outcome.value
    return refused ? invalid({ code: refused }) : ok({ codeId })
  })
}

/** Uses a checked confirmation inside the write: its code (`consumeCode`) or its challenge. */
export async function consumeConfirmation(tx: Tx, confirmed: Confirmed, now: Date) {
  await consumeCode(tx, confirmed.codeId, now)
  await consumeChallenge(tx, confirmed.challengeId, now)
}

/** Uses the code inside the write it confirms: once only, and while no later code replaced it. */
export async function consumeCode(tx: Tx, codeId: string | null, now: Date) {
  if (!codeId) return
  const used = await tx
    .update(t.signatureCode)
    .set({ usedAt: now })
    .where(
      and(
        eq(t.signatureCode.id, codeId),
        isNull(t.signatureCode.usedAt),
        // A replaced code is spent (`requestSignatureCode`), and a good code never counts one.
        lt(t.signatureCode.attempts, CODE_ATTEMPTS),
      ),
    )
    .returning({ id: t.signatureCode.id })
  if (used.length === 0) throw new Refused(invalid({ code: 'invalid' }))
}

/**
 * Files the signed form in « Mes documents » (INV-54): the form as it stands, with each signature
 * in force, in the signer's language; a personal document of the holder, of the order. Retail:
 * at the signature; institutional: once the last signatory signed.
 */
export async function fileSignedForm(
  tx: Tx,
  w: Writer,
  sub: Subscription,
  storage: Storage | null | undefined,
  key?: string,
): Promise<string> {
  if (!storage) throw new StorageUnavailable()
  const { orderFingerprint } = await import('../subscriptions/service')
  const signatures = await tx
    .select({ name: t.appUser.displayName, at: t.signature.signedAt })
    .from(t.signature)
    .innerJoin(t.appUser, eq(t.appUser.id, t.signature.signatoryUserId))
    .where(
      and(
        eq(t.signature.subscriptionId, sub.id),
        eq(t.signature.subject, FORM_CATEGORY),
        eq(t.signature.documentFingerprint, orderFingerprint(sub)),
        inArray(t.signature.method, ['email_code', 'face_id']),
      ),
    )
    .orderBy(asc(t.signature.signedAt))
  const locale = await localeOf(tx, w.rights.userId)
  const { lines } = await fundLines(tx, sub)
  const form = await renderForm(
    tx,
    sub,
    locale,
    w.now,
    declared(lines),
    signatures.map((s) => ({ name: s.name, at: s.at })),
  )
  if (!form) throw new Refused(invalid({ form: 'incomplete' }))
  const id = randomUUID()
  // A checkpoint writes the same key at each restore, so the bucket does not grow with them.
  const storageKey = key ?? `holders/${sub.holderId}/${id}`
  await storage.write(storageKey, Buffer.from(form.bytes), 'application/pdf', key !== undefined)
  await tx.insert(t.document).values({
    id,
    class: 'personal',
    category: FORM_CATEGORY,
    title: form.title,
    holderId: sub.holderId,
    subscriptionId: sub.id,
    language: locale,
    visibility: 'holder',
    storageKey,
    mimeType: 'application/pdf',
    sizeBytes: form.bytes.length,
    sha256: createHash('sha256').update(form.bytes).digest('hex'),
    pageCount: form.pages,
    source: 'generated',
    publishedAt: w.now,
    createdAt: w.now,
  })
  await record(tx, w, {
    subjectType: 'document',
    subjectId: id,
    holderId: sub.holderId,
    action: 'document.added',
    after: { category: FORM_CATEGORY, subscriptionId: sub.id, version: form.version },
  })
  // N10: "a new document is available", never its name (10, 12); the signer is not notified.
  const place = await holderPlace(tx, sub.holderId as string, sub.id)
  await notify(tx, w, await clientUsers(tx, place), {
    code: 'N10',
    subjectType: 'document',
    subjectId: id,
    target: '/documents',
  })
  return id
}

/**
 * The signed form of an order the seed holds as signed (the firm's clients' orders since 2017):
 * the form as `fileSignedForm` files it, dated and signed the day the order was, by its holder,
 * in French. Rendered the first time « Mes documents » opens it (`documents/seed-documents.ts`); none
 * for an order not of this holder, not signed, or not a person's.
 */
export async function renderSeededForm(
  db: Database,
  holderId: string,
  subscriptionId: string,
): Promise<Uint8Array | null> {
  const sub = await orderOf(db, subscriptionId)
  if (!sub?.signedAt || sub.holderId !== holderId) return null
  const [who] = await db
    .select({ first: t.person.firstNames, last: t.person.lastName })
    .from(t.holder)
    .innerJoin(t.person, eq(t.person.id, t.holder.personId))
    .where(eq(t.holder.id, holderId))
  if (!who) return null
  const { lines } = await fundLines(db, sub)
  const form = await renderForm(db, sub, 'fr', sub.signedAt, declared(lines), [
    { name: `${who.first ?? ''} ${who.last ?? ''}`.trim(), at: sub.signedAt },
  ])
  return form?.bytes ?? null
}

export { formVersion }
