import { and, asc, desc, eq, inArray, isNull, lt, ne, not, or, type SQL, sql } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { atomically, forbidden, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { accountRefused } from '../payments/account'
import { turnRefusedAccount, waitingForAccount } from '../payments/service'
import { closeTasks, record, type Tx, type Writer } from '../write'
import { awaitsCode } from './awaits-code'
import { ACCOUNT_TASK, accountPoints, plannedDebit } from './bank-account'
import { enteredByStaff } from './blocks'
import { compactIban } from './fields'
import { lock } from './service'

/**
 * « Valider le compte bancaire » (INV-45, rule 5; D3 v119 BO-10-compte-bancaire, BO-41-compte):
 * an account the holder changed on an approved file (INV-101) is reviewed by the middle office
 * before use. Validated, the block is up to date and a new mandate can be signed on it (INV-57).
 * Refused, the former account is the file's again (D3 [P]) and the orders that waited for a
 * mandate on the new one turn to the transfer, the holder and the adviser told (N18; foundations
 * section 9 [D]). The file's approval by compliance still clears it as well.
 */
/** The reason the holder and her adviser read; the internal one stays on a staff line. */
export const ACCOUNT_REFUSED = 'file.bank_account_refused'

/** BO-41-compte's five checks, each `ok` or `review` (« À regarder »). */
export const ACCOUNT_CHECKS = [
  'holder_name',
  'iban_valid',
  'sepa',
  'iban_unique',
  'confirmed_by_code',
] as const
type CheckCode = (typeof ACCOUNT_CHECKS)[number]

const REASON_MAX = 1000

/** The middle office, on a file it reads. */
async function middleOffice(db: Database, rights: Rights, fileId: string) {
  const decision = await authorize(db, rights, 'file.fill', { kind: 'investor_file', id: fileId })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  if (rights.audience !== 'backoffice' || !rights.staffRoles.includes('middle_office')) {
    return forbidden()
  }
  return null
}

type Block = typeof t.fileBlock.$inferSelect
const accountOfBlock = (b: Block | undefined) => {
  const d = (b?.data ?? {}) as Record<string, unknown>
  const s = (k: string) => (typeof d[k] === 'string' ? (d[k] as string) : null)
  return b
    ? {
        iban: s('iban'),
        bic: s('bic'),
        accountHolder: s('accountHolder'),
        documentId: s('documentId'),
        status: b.status,
        version: b.version,
        since: b.createdAt,
      }
    : null
}

/**
 * The account awaiting its review on a current approved file, and the one it replaces: the
 * latest version before it that was not itself awaiting a review (a change made twice).
 */
/**
 * A change of account to review: the holder's own, or one the back office entered and she
 * confirmed by code (D3 v133 BO-21-saisir-banque, `confirmEnteredAccount`).
 */
export const confirmedChange = (block: { source: string; confirmedByHolderAt: Date | null }) =>
  block.source === 'holder' || (enteredByStaff(block) && block.confirmedByHolderAt !== null)

/** The line of a change: written with the holder's own save, or at her confirmation by code. */
const lineOf = (block: { id: string; createdAt: Date }) =>
  or(
    eq(t.timelineEvent.occurredAt, block.createdAt),
    sql`${t.timelineEvent.after}->>'blockId' = ${block.id}`,
  )

async function accounts(db: Database | Tx, fileId: string) {
  const [pending] = await db
    .select()
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, fileId),
        eq(t.fileBlock.kind, 'bank_details'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
  const [former] = pending
    ? await db
        .select()
        .from(t.fileBlock)
        .where(
          and(
            eq(t.fileBlock.investorFileId, fileId),
            eq(t.fileBlock.kind, 'bank_details'),
            lt(t.fileBlock.version, pending.version),
            ne(t.fileBlock.status, 'pending_validation'),
            // An account the back office entered that she never confirmed by code was never
            // hers: a refusal does not bring it back (D3 v133, `awaitsCode`).
            not(awaitsCode() as SQL),
          ),
        )
        .orderBy(desc(t.fileBlock.version))
        .limit(1)
    : []
  return { pending, former }
}

/** The five checks of BO-41-compte on the account given. */
async function checksOf(
  db: Database | Tx,
  file: { id: string; holderId: string },
  block: Block,
  now: Date,
): Promise<Record<CheckCode, 'ok' | 'review'>> {
  const data = (block.data ?? {}) as Record<string, unknown>
  const points = await accountPoints(db, file.holderId, data, now)
  const on = (field: string, codes?: string[]) =>
    points.some((p) => p.field === field && (!codes || codes.includes(p.code)))
  const iban = typeof data.iban === 'string' ? compactIban(data.iban) : ''
  // Another holder's current account with the same IBAN.
  const [shared] = iban
    ? await db
        .select({ id: t.fileBlock.id })
        .from(t.fileBlock)
        .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
        .where(
          and(
            eq(t.fileBlock.kind, 'bank_details'),
            isNull(t.fileBlock.supersededAt),
            eq(t.investorFile.isCurrent, 'yes'),
            ne(t.investorFile.holderId, file.holderId),
            sql`upper(replace(${t.fileBlock.data}->>'iban', ' ', '')) = ${iban}`,
          ),
        )
        .limit(1)
    : []
  // The change as the holder confirmed it, by her e-mail code, in the write that saved it.
  const [confirmed] = await db
    .select({ id: t.timelineEvent.id })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'investor_file'),
        eq(t.timelineEvent.subjectId, file.id),
        eq(t.timelineEvent.action, 'file.bank_account_changed'),
        lineOf(block),
      ),
    )
    .limit(1)
  return {
    holder_name: on('accountHolder') ? 'review' : 'ok',
    iban_valid: iban && !on('iban', ['iban_check']) ? 'ok' : 'review',
    sepa: on('iban', ['outside_eea']) ? 'review' : 'ok',
    iban_unique: shared ? 'review' : 'ok',
    confirmed_by_code: confirmed && confirmedChange(block) ? 'ok' : 'review',
  }
}

/**
 * A current approved file whose account awaits the middle office, under its lock: the version
 * the middle office reviewed (`version`, as `bank-account-review` gave it), so that a decision
 * never lands on a later change it has not seen (409 `superseded`).
 */
async function awaiting(tx: Tx, fileId: string, version: number) {
  const file = await lock(tx, fileId)
  if (file.status !== 'approved' || file.isCurrent !== 'yes')
    return { refused: wrongStatus(file.status) }
  const { pending, former } = await accounts(tx, fileId)
  if (!pending || pending.status !== 'pending_validation' || !confirmedChange(pending)) {
    return { refused: wrongStatus(pending?.status ?? 'none') }
  }
  if (pending.version !== version) return { refused: wrongStatus('superseded') }
  return { file, pending, former }
}

/** The version a decision names: a whole number, else 400 `version: required`. */
const versionOf = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? v : null)

/**
 * `GET /v1/backoffice/files/{id}/bank-account-review` (BO-41-compte): the two accounts side by
 * side, what was kept of the RIB's reading, the five checks, and the orders whose debit waits.
 */
export async function bankAccountReview(
  db: Database,
  rights: Rights,
  fileId: string,
  now = new Date(),
) {
  const refusal = await middleOffice(db, rights, fileId)
  if (refusal) return refusal
  const [file] = await db
    .select({
      id: t.investorFile.id,
      holderId: t.investorFile.holderId,
      status: t.investorFile.status,
    })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.id, fileId), eq(t.investorFile.isCurrent, 'yes')))
  if (!file) return notFound()
  const { pending, former } = await accounts(db, fileId)
  if (!pending || pending.status !== 'pending_validation' || !confirmedChange(pending)) {
    return wrongStatus(pending?.status ?? 'none')
  }
  const [changed] = await db
    .select({ after: t.timelineEvent.after })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'investor_file'),
        eq(t.timelineEvent.subjectId, fileId),
        eq(t.timelineEvent.action, 'file.bank_account_changed'),
        lineOf(pending),
      ),
    )
    .limit(1)
  const after = (changed?.after ?? {}) as { method?: string; reading?: unknown }
  const checks = await checksOf(db, file, pending, now)
  // The orders whose mandate a change ended, still waiting for one (« Son prélèvement »): the
  // ones a refusal would turn to the transfer.
  const ids = (await waitingForAccount(db, file.holderId)).map((s) => s.id)
  const waiting =
    ids.length === 0
      ? []
      : await db
          .select({
            subscriptionId: t.subscription.id,
            reference: t.subscription.reference,
            fundName: t.fund.name,
            amount: t.subscription.amount,
          })
          .from(t.subscription)
          .innerJoin(t.fund, eq(t.fund.id, t.subscription.fundId))
          .where(inArray(t.subscription.id, ids))
          .orderBy(asc(t.subscription.reference))
  return ok({
    account: accountOfBlock(pending),
    former: accountOfBlock(former),
    confirmedBy: after.method ?? null,
    reading: after.reading ?? null,
    checks,
    validable: Object.values(checks).every((c) => c === 'ok'),
    waiting,
    plannedDebit: await plannedDebit(db, rights, file.holderId),
  })
}

/**
 * `POST …/files/{id}/actions/validate_bank_account` `{ version }`: every check passed, the
 * account is in use.
 */
export async function validateBankAccount(
  db: Database,
  w: Writer,
  fileId: string,
  input: { version?: unknown },
) {
  const refusal = await middleOffice(db, w.rights, fileId)
  if (refusal) return refusal
  const version = versionOf(input.version)
  if (version === null) return invalid({ version: 'required' })
  return atomically(db, async (tx) => {
    const found = await awaiting(tx, fileId, version)
    if ('refused' in found) return found.refused as Outcome<never>
    const { file, pending } = found
    const checks = await checksOf(tx, file, pending, w.now)
    const failing = ACCOUNT_CHECKS.filter((c) => checks[c] !== 'ok')
    if (failing.length > 0) return invalid({ checks: failing.join(',') })
    const [after] = await tx
      .update(t.fileBlock)
      .set({ status: 'up_to_date', validatedBy: w.rights.userId, validatedAt: w.now })
      .where(eq(t.fileBlock.id, pending.id))
      .returning()
    await closeTasks(tx, w, { investorFileId: fileId, kind: ACCOUNT_TASK })
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: fileId,
      holderId: file.holderId,
      action: 'file.bank_account_validated',
      after: { version: pending.version },
    })
    return ok(after as Block)
  })
}

/**
 * `POST …/files/{id}/actions/refuse_bank_account` `{ version, reason, sharedReason }`: the account is
 * refused; the former one is the file's again, as a new version; the orders that waited for a
 * mandate on the new one turn to the transfer (N18). The holder reads the shared reason only.
 */
export async function refuseBankAccount(
  db: Database,
  w: Writer,
  fileId: string,
  input: { version?: unknown; reason?: unknown; sharedReason?: unknown },
) {
  const refusal = await middleOffice(db, w.rights, fileId)
  if (refusal) return refusal
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  const reason = text(input.reason)
  const shared = text(input.sharedReason)
  const fields: Record<string, string> = {}
  const version = versionOf(input.version)
  if (version === null) fields.version = 'required'
  if (!reason) fields.reason = 'required'
  else if (reason.length > REASON_MAX) fields.reason = 'too_long'
  if (!shared) fields.sharedReason = 'required'
  else if (shared.length > REASON_MAX) fields.sharedReason = 'too_long'
  if (Object.keys(fields).length > 0) return invalid(fields)
  return atomically(db, async (tx) => {
    const found = await awaiting(tx, fileId, version as number)
    if ('refused' in found) return found.refused as Outcome<never>
    const { file, pending, former } = found
    await tx.update(t.fileBlock).set({ supersededAt: w.now }).where(eq(t.fileBlock.id, pending.id))
    // D3 [P]: the former account, validated, is the file's again (a new version of it).
    const [restored] = former
      ? await tx
          .insert(t.fileBlock)
          .values({
            investorFileId: fileId,
            kind: 'bank_details',
            version: pending.version + 1,
            data: former.data,
            validUntil: former.validUntil,
            status: former.status,
            source: former.source,
            enteredBy: former.enteredBy,
            confirmedByHolderAt: former.confirmedByHolderAt,
            validatedBy: former.validatedBy,
            validatedAt: former.validatedAt,
            createdAt: w.now,
          })
          .returning()
      : []
    await closeTasks(tx, w, { investorFileId: fileId, kind: ACCOUNT_TASK })
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: fileId,
      holderId: file.holderId,
      action: 'file.bank_account_refused_internal',
      after: { version: pending.version },
      reason,
      staffOnly: true,
    })
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: fileId,
      holderId: file.holderId,
      action: ACCOUNT_REFUSED,
      after: { version: pending.version, restored: restored?.version ?? null },
      reason: shared,
    })
    // A mandate signed on the refused account (a first one, on an order signed while it was
    // under review) ends: its order waits for an account like the others, and is turned.
    const refusedIban = (pending.data as { iban?: unknown }).iban
    if (typeof refusedIban === 'string') {
      await accountRefused(tx, w, file.holderId, refusedIban)
    }
    const turned = await turnRefusedAccount(tx, w, file.holderId, shared)
    return ok({ block: (restored ?? null) as Block | null, turned })
  })
}
