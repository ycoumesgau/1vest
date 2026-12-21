import { and, asc, eq, gt, isNotNull, isNull, notInArray, sql } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import { digest, newCode, seal } from '../auth/secrets'
import { personaOf } from '../auth/signIn'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { parisDay } from '../documents/received'
import { atomically, invalid, notFound, type Outcome, ok, tooMany, wrongStatus } from '../outcome'
import {
  CODE_VALID_MINUTES,
  CODES_PER_ORDER_PER_HOUR,
  checkConfirmation,
  consumeCode,
  maskAddress,
  spendCodes,
} from '../signing/service'
import { TERMINAL } from '../subscriptions/machine'
import { declaredBlock } from '../suitability/statement'
import { closeTasks, openTask, record, type Writer } from '../write'
import { awaitingCode, awaitsCode } from './awaits-code'
import { keptOfRib } from './bank-reading'
import {
  ACCOUNT_TASK,
  CHANGES_ON,
  confirmBlock,
  enteredByStaff,
  type FileBlock,
  saveBlock,
} from './blocks'
import { holderOnly } from './confirmation'
import { checkBlock, parseBlock } from './fields'
import { lock } from './service'

/**
 * INV-101 « Mon dossier investisseur », « Coordonnées bancaires » (D1 frames.md 6, change of
 * bank account): the holder of an approved file changes its account, the RIB filed first and
 * read, confirmed by a six-digit code sent to their address (ten minutes, three attempts, as
 * the file's confirmation, INV-48); never by Face ID, the PRD's rule naming a code. The file keeps its approval; the new version
 * reads « En cours de contrôle » (`pending_validation`) until it is validated (INV-45, rule 5). A
 * mandate names one account: the debits not yet collected on another wait for a new one
 * (`payments/account.ts`), and the answer names those orders. Their own act: never on behalf.
 *
 * The codes are the file's (`purpose` `file`, no migration), sealed for their own act: a code
 * sent for a change of account never confirms the file, nor the file's code an account.
 */

/**
 * What the code is sealed for. It shares the file's purpose, but a code sealed for a change of
 * account never confirms the file (INV-48), nor the file's code an account, should the file's
 * status move while one is live (the daily schedule, « Rien n'a changé »).
 */
const BANK_ACCOUNT_ACT = 'bank-account'

/** The middle office's task « Valider le compte bancaire » (`account-review.ts`). */
export { ACCOUNT_TASK }

/** Her own change of account, by code: the holder in person, on a current approved file. */
async function approvedFile(db: Database, w: Writer, fileId: string, awaiting = false) {
  const refusal = await holderOnly(db, w, fileId)
  if (refusal) return refusal
  const [file] = await db
    .select({ status: t.investorFile.status, isCurrent: t.investorFile.isCurrent })
    .from(t.investorFile)
    .where(eq(t.investorFile.id, fileId))
  if (!file) return notFound()
  if (file.isCurrent !== 'yes') return wrongStatus(file.status)
  // An account entered on her approved file still awaits her code once an update opened.
  if ((CHANGES_ON as readonly string[]).includes(file.status)) return null
  return awaiting && (await accountAwaitingCode(db, fileId)) ? null : wrongStatus(file.status)
}

/** Whether an account the back office entered awaits her code on this file (`awaitsCode`). */
async function accountAwaitingCode(db: Pick<Database, 'select'>, fileId: string) {
  const [row] = await db
    .select({ id: t.fileBlock.id })
    .from(t.fileBlock)
    .where(
      and(eq(t.fileBlock.investorFileId, fileId), isNull(t.fileBlock.supersededAt), awaitsCode()),
    )
  return Boolean(row)
}

/** The points of the account given, as a submission would hold them (INV-45). */
export async function accountPoints(
  db: Pick<Database, 'select'>,
  holderId: string,
  data: Record<string, unknown>,
  now: Date,
) {
  const identity = (await declaredBlock(db, holderId, 'identity')) ?? {}
  return checkBlock('bank_details', data, {
    today: parisDay(now),
    newFile: false,
    holderNames: [identity.lastName, identity.birthName].filter(
      (n): n is string => typeof n === 'string',
    ),
    holderFirstNames: typeof identity.firstNames === 'string' ? identity.firstNames : null,
  }).points
}

/** The blocking points of the account given, before a code is spent on it. */
async function blockingPoints(
  db: Database,
  fileId: string,
  input: Partial<Record<'iban' | 'bic' | 'accountHolder' | 'documentId', unknown>>,
  now: Date,
): Promise<Record<string, string> | null> {
  const shape = parseBlock('bank_details', input)
  if ('refused' in shape) return shape.refused
  const [file] = await db
    .select({ holderId: t.investorFile.holderId })
    .from(t.investorFile)
    .where(eq(t.investorFile.id, fileId))
  if (!file) return null
  const blocking = (await accountPoints(db, file.holderId, shape.data, now)).filter(
    (p) => p.level === 'blocking',
  )
  return blocking.length > 0 ? Object.fromEntries(blocking.map((p) => [p.field, p.code])) : null
}

/**
 * POST …/files/{id}/bank-account-code: the code, by e-mail. Answers the masked address and the
 * end of validity; the code leaves only sealed in the outbox, and to the domain's own caller.
 */
export async function requestBankAccountCode(
  db: Database,
  w: Writer,
  fileId: string,
  secret: string,
): Promise<Outcome<{ to: string; expiresAt: Date; code: string }>> {
  const refusal = await approvedFile(db, w, fileId, true)
  if (refusal) return refusal
  return atomically(db, async (tx) => {
    const file = await lock(tx, fileId)
    if (
      !(CHANGES_ON as readonly string[]).includes(file.status) &&
      !(await accountAwaitingCode(tx, fileId))
    ) {
      return wrongStatus(file.status)
    }
    // Each code brings three attempts and an e-mail: the asks are bounded, as an order's.
    const [asked] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(t.signatureCode)
      .where(
        and(
          eq(t.signatureCode.investorFileId, file.id),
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
    // « Renvoyer le code »: a new code replaces the earlier ones, which end now.
    await spendCodes(tx, w.now, { investorFileId: file.id }, 'file', w.rights.userId)
    await tx.insert(t.signatureCode).values({
      id,
      investorFileId: file.id,
      userId: w.rights.userId,
      purpose: 'file',
      codeHash: digest(secret, 'code', `${BANK_ACCOUNT_ACT}:${id}:${code}`),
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
        mode: 'bank_account',
        sealed: seal(secret, { code }),
      },
      createdAt: w.now,
    })
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId: file.holderId,
      action: 'file.bank_account_code_sent',
      after: { expiresAt: expiresAt.toISOString() },
      staffOnly: true,
    })
    return ok({ to: maskAddress(user.email), expiresAt, code })
  })
}

/** An order whose debit waits for a new mandate since this change (INV-57 « Signer le nouveau mandat »). */
export type SuspendedOrder = { subscriptionId: string; reference: string; fundName: string }

/**
 * PUT …/files/{id}/bank-account `{ iban, bic, accountHolder, documentId, code }`:
 * the new account, its RIB named, saved as the holder's own version of the block, once the code
 * is checked; the code is used inside that write. Answers the block, « En cours de contrôle »,
 * and the orders whose debit is suspended.
 */
export async function changeBankAccount(
  db: Database,
  w: Writer,
  fileId: string,
  input: { iban?: unknown; bic?: unknown; accountHolder?: unknown; documentId?: unknown },
  /** The six digits sent: a change of account is confirmed by code only (INV-45, rule 5). */
  code: unknown,
  secret: string,
): Promise<Outcome<{ block: FileBlock; suspended: SuspendedOrder[] }>> {
  const refusal = await approvedFile(db, w, fileId)
  if (refusal) return refusal
  // The account whole and its RIB named, before an attempt is counted.
  const missing = (['iban', 'bic', 'accountHolder', 'documentId'] as const).filter(
    (k) => typeof input[k] !== 'string' || !(input[k] as string).trim(),
  )
  if (missing.length > 0) return invalid(Object.fromEntries(missing.map((k) => [k, 'required'])))
  // The account's blocking points too (an IBAN that fails its check, a BIC malformed, the
  // account of a company): on an approved file nothing else holds them before the review.
  const refused = await blockingPoints(db, fileId, input, w.now)
  if (refused) return invalid(refused)
  const checked = await checkConfirmation(
    db,
    w,
    { investorFileId: fileId },
    'file',
    { method: 'email_code', code },
    secret,
    BANK_ACCOUNT_ACT,
  )
  if (!checked.ok) return checked
  const saved = await saveBlock(
    db,
    w,
    fileId,
    {
      kind: 'bank_details',
      data: {
        iban: input.iban,
        bic: input.bic,
        accountHolder: input.accountHolder,
        documentId: input.documentId,
      },
    },
    {
      confirmed: async (tx) => {
        await consumeCode(tx, checked.value.codeId, w.now)
        const file = await lock(tx, fileId)
        // The middle office reviews it before use (INV-45, rule 5; D3 v119 BO-10-compte-bancaire):
        // one task per file, the latest change.
        await closeTasks(tx, w, { investorFileId: fileId, kind: ACCOUNT_TASK })
        await openTask(tx, w, { kind: ACCOUNT_TASK, role: 'middle_office', investorFileId: fileId })
        await record(tx, w, {
          subjectType: 'investor_file',
          subjectId: fileId,
          holderId: file.holderId,
          action: 'file.bank_account_changed',
          // What the account kept of the reading of its RIB, field by field (« Pièce d'abord »):
          // for the middle office's review (BO-41-compte), not the holder's or her firm's timeline.
          after: {
            method: 'email_code',
            reading: await keptOfRib(tx, fileId, input),
          },
          staffOnly: true,
        })
      },
    },
  )
  if (!saved.ok) return saved
  // The orders whose mandate this change ended (`accountChanged`, in the same write).
  const suspended = await db
    .select({
      subscriptionId: t.subscription.id,
      reference: t.subscription.reference,
      fundName: t.fund.name,
    })
    .from(t.mandate)
    .innerJoin(t.subscription, eq(t.subscription.id, t.mandate.subscriptionId))
    .innerJoin(t.fund, eq(t.fund.id, t.subscription.fundId))
    .innerJoin(t.investorFile, eq(t.investorFile.holderId, t.mandate.holderId))
    .where(
      and(
        eq(t.investorFile.id, fileId),
        eq(t.mandate.endedAs, 'account_changed'),
        eq(t.mandate.endedAt, w.now),
      ),
    )
    .orderBy(asc(t.subscription.reference))
  return ok({ block: saved.value, suspended })
}

/**
 * POST …/blocks/{id}/confirm `{ code }`: the holder confirms a block entered on her behalf. An
 * account the back office entered on her approved file (D3 v133 BO-21-saisir-banque, `awaitsCode`,
 * an update opened since or not) is a change of account: confirmed by the code of `requestBankAccountCode` only, sealed for that act; then,
 * as her own change, the middle office's task opens, the mandates on the former account end
 * (`accountChanged`), and the staff's line `file.bank_account_changed` says how. 400
 * `code: required` without it. Any other block is confirmed as before.
 */
export async function confirmEnteredAccount(
  db: Database,
  w: Writer,
  blockId: string,
  code: unknown,
  secret: string,
): Promise<Outcome<FileBlock>> {
  const [block] = await db
    .select({
      kind: t.fileBlock.kind,
      source: t.fileBlock.source,
      status: t.fileBlock.status,
      fileId: t.fileBlock.investorFileId,
      data: t.fileBlock.data,
    })
    .from(t.fileBlock)
    .where(eq(t.fileBlock.id, blockId))
  if (
    block?.kind !== 'bank_details' ||
    !enteredByStaff(block) ||
    code === undefined ||
    code === null
  ) {
    return confirmBlock(db, w, blockId)
  }
  if (!(await awaitingCode(db, blockId))) return confirmBlock(db, w, blockId)
  // The holder in person, on her current file, before an attempt is counted.
  const refusal = await approvedFile(db, w, block.fileId, true)
  if (refusal) return refusal
  // As her own change: the account's blocking points refuse it before an attempt is counted.
  const points = await blockingPoints(
    db,
    block.fileId,
    block.data as Record<string, unknown>,
    w.now,
  )
  if (points) return invalid(points)
  const checked = await checkConfirmation(
    db,
    w,
    { investorFileId: block.fileId },
    'file',
    { method: 'email_code', code },
    secret,
    BANK_ACCOUNT_ACT,
  )
  if (!checked.ok) return checked
  return confirmBlock(db, w, blockId, {
    confirmed: async (tx) => {
      await consumeCode(tx, checked.value.codeId, w.now)
      const locked = await lock(tx, block.fileId)
      // Reviewed before use, as her own change (INV-45, rule 5); one compliance validated already
      // at its file review needs no other (read under the file's lock).
      const [now] = await tx
        .select({ status: t.fileBlock.status })
        .from(t.fileBlock)
        .where(eq(t.fileBlock.id, blockId))
      if (now?.status === 'pending_validation') {
        await closeTasks(tx, w, { investorFileId: block.fileId, kind: ACCOUNT_TASK })
        await openTask(tx, w, {
          kind: ACCOUNT_TASK,
          role: 'middle_office',
          investorFileId: block.fileId,
        })
      }
      await record(tx, w, {
        subjectType: 'investor_file',
        subjectId: block.fileId,
        holderId: locked.holderId,
        action: 'file.bank_account_changed',
        after: {
          method: 'email_code',
          entered: true,
          blockId,
          reading: await keptOfRib(tx, block.fileId, block.data as Record<string, unknown>),
        },
        staffOnly: true,
      })
    },
  })
}

/**
 * INV-101's warning « Un prélèvement est prévu sur votre compte actuel »: the next debit planned
 * on the holder's orders the session reads, with its amount, day and fund; null without one.
 */
export async function plannedDebit(
  db: Database,
  rights: Rights,
  holderId: string,
): Promise<{ amount: number; date: string; fundName: string; subscriptionId: string } | null> {
  const rows = await db
    .select({
      amount: t.payment.expectedAmount,
      date: t.payment.plannedOn,
      fundName: t.fund.name,
      subscriptionId: t.subscription.id,
    })
    .from(t.payment)
    .innerJoin(t.subscription, eq(t.subscription.id, t.payment.subscriptionId))
    .innerJoin(t.fund, eq(t.fund.id, t.subscription.fundId))
    .where(
      and(
        eq(t.subscription.holderId, holderId),
        notInArray(t.subscription.status, [...TERMINAL]),
        eq(t.payment.direction, 'incoming'),
        eq(t.payment.method, 'direct_debit'),
        eq(t.payment.status, 'expected'),
        isNotNull(t.payment.plannedOn),
      ),
    )
    .orderBy(asc(t.payment.plannedOn), asc(t.payment.createdAt))
  for (const row of rows) {
    const reads = await authorize(db, rights, 'subscription.read', {
      kind: 'subscription',
      id: row.subscriptionId,
    })
    if (reads.allowed) return { ...row, date: row.date as string }
  }
  return null
}
