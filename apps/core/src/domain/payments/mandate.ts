import { createHash } from 'node:crypto'
import { and, desc, eq, isNull, sql } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { awaitsCode } from '../files/awaits-code'
import { signedWith } from '../signing/face-id'
import { clientUsers } from '../subscriptions/people'
import { notify, record, type Tx, type Writer } from '../write'
import { CREDITOR_ID, mandateReference } from './expected'

type Subscription = typeof t.subscription.$inferSelect
export type Mandate = typeof t.mandate.$inferSelect

/**
 * The mandate of a direct debit (foundations 9; the owner, 2026-11-28): « pour un prélèvement,
 * t'es obligé de signer un mandat de prélèvement ». The investor signs it, in the same act as
 * the form or later in their space, and it is a signature of its own: the form is never signed
 * again for it. An order paying by debit has one mandate in force. It ends when the order
 * leaves the debit (the holder's choice or the middle office's switch for them, an amount past
 * the threshold, a debit the bank sent back), when the account of the file changes, or when the
 * order ends without units; coming back to the debit signs a new one.
 */
export type MandateEnd =
  | 'holder_choice'
  | 'threshold'
  | 'debit_rejected'
  | 'account_changed'
  | 'order_ended'

/**
 * How a mandate is signed: by its signatory online, or on paper, the scan of the paper mandate
 * uploaded with the form the middle office records (foundations 7.4, rule 3).
 */
export type MandateSigning =
  | { method: 'email_code' | 'face_id'; deviceId: string | null }
  | { method: 'offline_paper'; signedAt: Date; documentId: string }

export type Account = { iban: string; holder: string }
/** The account of a file, and whether the middle office reviewed it (INV-45, rule 5). */
export type FileAccount = Account & { reviewed: boolean }

/** An IBAN as it is compared: no spaces, upper case. */
export const compactIban = (iban: string): string => iban.replace(/\s+/g, '').toUpperCase()

/** The mandate in force of an order, if it has one. */
export async function mandateInForce(
  tx: Tx | Database,
  subscriptionId: string,
): Promise<Mandate | null> {
  const [row] = await tx
    .select()
    .from(t.mandate)
    .where(and(eq(t.mandate.subscriptionId, subscriptionId), isNull(t.mandate.endedAt)))
  return row ?? null
}

/**
 * Whether the last mandate of an order ended with a change of the account: the order waits for
 * a new mandate, which is signed once the new account is reviewed (foundations 9). The last is
 * the one entered last: a mandate on paper may carry an earlier date.
 */
export async function waitsForNewAccount(tx: Tx | Database, subscriptionId: string) {
  const [last] = await tx
    .select({ endedAs: t.mandate.endedAs })
    .from(t.mandate)
    .where(eq(t.mandate.subscriptionId, subscriptionId))
    .orderBy(desc(t.mandate.createdAt), desc(t.mandate.signedAt))
    .limit(1)
  return last?.endedAs === 'account_changed'
}

/**
 * The bank account of the holder's current file (INV-45): the one a mandate names. It is
 * reviewed once its block no longer waits for the validation the approval of the file gives.
 */
export async function accountOf(tx: Tx | Database, holderId: string): Promise<FileAccount | null> {
  return readAccount(tx, holderId)
}

/**
 * The account as a mandate is signed on it: the holder's current file is held, in a statement
 * of its own, so that a change of account waits for the mandate, and ends it once it is in
 * force, or comes first and is read here.
 */
export async function lockedAccountOf(tx: Tx, holderId: string): Promise<FileAccount | null> {
  await tx
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
    .for('share')
  return readAccount(tx, holderId)
}

/**
 * The account a mandate names: the file's latest, but an account the back office entered on the
 * approved file and the holder has not confirmed by code yet (`awaitsCode`, an update opened
 * since or not): until then the last account she confirmed stands, and her code ends its mandates.
 */
async function readAccount(tx: Tx | Database, holderId: string): Promise<FileAccount | null> {
  const versions = await tx
    .select({
      data: t.fileBlock.data,
      status: t.fileBlock.status,
      supersededAt: t.fileBlock.supersededAt,
      awaits: sql<boolean>`coalesce((${awaitsCode()}), false)`,
    })
    .from(t.fileBlock)
    .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
    .where(
      and(
        eq(t.investorFile.holderId, holderId),
        eq(t.investorFile.isCurrent, 'yes'),
        eq(t.fileBlock.kind, 'bank_details'),
      ),
    )
    .orderBy(desc(t.fileBlock.version))
  // No current block, no account: a former version stands only behind an account awaiting her code.
  if (!versions.some((v) => v.supersededAt === null)) return null
  const block = versions.find((v) => !v.awaits)
  const account = accountIn(block?.data)
  return account && { ...account, reviewed: block?.status !== 'pending_validation' }
}

/** The account a bank details block names, when it names one. */
export function accountIn(data: Record<string, unknown> | undefined): Account | null {
  const iban = typeof data?.iban === 'string' ? data.iban.trim() : ''
  if (!iban) return null
  const holder = typeof data?.accountHolder === 'string' ? data.accountHolder.trim() : ''
  return { iban, holder }
}

/** What a mandate's signature covers: its reference, its creditor, its holder and its account. */
export const mandateFingerprint = (m: {
  reference: string
  creditorId: string
  holderId: string
  accountIban: string
  accountHolder: string
}) =>
  createHash('sha256')
    .update(
      JSON.stringify({
        reference: m.reference,
        creditorId: m.creditorId,
        holderId: m.holderId,
        accountIban: compactIban(m.accountIban),
        accountHolder: m.accountHolder,
      }),
    )
    .digest('hex')

/**
 * Signs the mandate of an order's direct debit, in the caller's transaction: its signature row,
 * the mandate and its line. The caller checked that the order may pay by debit, that it has no
 * mandate in force and who signs. None when the file names no account: there is nothing to
 * mandate.
 */
export async function signMandate(
  tx: Tx,
  w: Writer,
  sub: Subscription,
  how: MandateSigning,
): Promise<Mandate | null> {
  const account = await lockedAccountOf(tx, sub.holderId as string)
  if (!account) return null
  const earlier = await tx
    .select({ id: t.mandate.id })
    .from(t.mandate)
    .where(eq(t.mandate.subscriptionId, sub.id))
  const base = mandateReference(sub.reference)
  const values = {
    reference: earlier.length === 0 ? base : `${base}-${earlier.length + 1}`,
    subscriptionId: sub.id,
    holderId: sub.holderId as string,
    creditorId: CREDITOR_ID,
    accountIban: account.iban,
    accountHolder: account.holder,
  }
  const signedAt = how.method === 'offline_paper' ? how.signedAt : w.now
  const [holder] =
    how.method === 'offline_paper'
      ? await tx
          .select({ personId: t.holder.personId })
          .from(t.holder)
          .where(eq(t.holder.id, values.holderId))
      : []
  const [signature] = await tx
    .insert(t.signature)
    .values(
      how.method === 'offline_paper'
        ? {
            subscriptionId: sub.id,
            subject: 'mandate',
            signatoryPersonId: holder?.personId ?? null,
            method: how.method,
            documentFingerprint: `document:${how.documentId}:mandate:${values.reference}`,
            recordedBy: w.rights.userId,
            signedAt,
          }
        : {
            subscriptionId: sub.id,
            subject: 'mandate',
            signatoryUserId: w.rights.userId,
            method: how.method,
            deviceId: how.deviceId,
            documentFingerprint: mandateFingerprint(values),
            signedAt,
          },
    )
    .returning({ id: t.signature.id })
  const [mandate] = await tx
    .insert(t.mandate)
    .values({ ...values, signatureId: signature?.id as string, signedAt, createdAt: w.now })
    .returning()
  // The line names the mandate, never its account. A paper mandate has its own line (« Mandat
  // signé hors ligne », 7.4, rule 3), and the holder is told it was recorded for them.
  await record(tx, w, {
    subjectType: 'subscription',
    subjectId: sub.id,
    holderId: sub.holderId,
    action:
      how.method === 'offline_paper'
        ? 'subscription.mandate_signed_offline'
        : 'subscription.mandate_signed',
    after: {
      mandate: values.reference,
      ...(how.method === 'offline_paper'
        ? { method: how.method }
        : await signedWith(tx, how.method, how.deviceId)),
    },
  })
  if (how.method === 'offline_paper') {
    await notify(tx, w, await clientUsers(tx, sub), {
      code: 'N16',
      subjectType: 'subscription',
      subjectId: sub.id,
      target: `/subscriptions/${sub.id}`,
    })
  }
  return mandate as Mandate
}

/** Ends the mandate in force of an order, if it has one, with the line that says why. */
export async function endMandate(
  tx: Tx,
  w: Writer,
  sub: Subscription,
  cause: MandateEnd,
): Promise<Mandate | null> {
  const [ended] = await tx
    .update(t.mandate)
    .set({ endedAt: w.now, endedAs: cause })
    .where(and(eq(t.mandate.subscriptionId, sub.id), isNull(t.mandate.endedAt)))
    .returning()
  if (!ended) return null
  await record(tx, w, {
    subjectType: 'subscription',
    subjectId: sub.id,
    holderId: sub.holderId,
    action: 'subscription.mandate_ended',
    before: { mandate: ended.reference },
    after: { mandate: ended.reference, cause },
  })
  return ended
}
