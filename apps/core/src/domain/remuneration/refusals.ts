import { and, desc, eq, inArray, lt } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type { Tx } from '../write'

/** BO-51 « Refuser le compte »: its timeline line, on the firm. */
export const ACCOUNT_REFUSED = 'firm.billing_account_refused'
const ACCOUNT_CHANGED = 'firm.billing_account_changed'
/** BO-84 « Refuser la facture »: its timeline line, on the statement. */
export const INVOICE_REFUSED = 'retro_statement.invoice_refused'

const str = (v: unknown) => (typeof v === 'string' && v ? v : null)

/**
 * The refusal of the firm's current account (D2 v152 « Compte refusé »), if 1vest refused it:
 * the last refusal after the account's last change, so a new account drops it.
 */
export async function accountRefusal(
  db: Database | Tx,
  firmId: string,
): Promise<{ at: Date; reason: string | null; actorUserId: string | null } | null> {
  const [last] = await db
    .select({
      action: t.timelineEvent.action,
      at: t.timelineEvent.occurredAt,
      actorUserId: t.timelineEvent.actorUserId,
      after: t.timelineEvent.after,
    })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'organisation'),
        eq(t.timelineEvent.subjectId, firmId),
        inArray(t.timelineEvent.action, [ACCOUNT_CHANGED, ACCOUNT_REFUSED]),
      ),
    )
    // The register's order, taken under its lock: the order the writes committed in, whatever
    // the clock each request read.
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  if (last?.action !== ACCOUNT_REFUSED) return null
  const after = last.after as Record<string, unknown> | null
  return { at: last.at, reason: str(after?.reason), actorUserId: last.actorUserId }
}

/**
 * The refusal of the invoice the firm deposited (D2 v153 « Facture refusée »), while the statement
 * waits for another: the refused invoice's number and document, and 1vest's reason. A statement
 * that left « Émis » since (an invoice deposited or validated) has none.
 */
export async function invoiceRefusal(
  db: Database | Tx,
  statement: { id: string; status: string },
): Promise<{
  at: Date
  reason: string
  number: string | null
  documentId: string | null
  depositedAt: Date | null
  depositedBy: string | null
} | null> {
  if (statement.status !== 'issued') return null
  const [last] = await db
    .select({
      seq: t.timelineEvent.seq,
      at: t.timelineEvent.occurredAt,
      before: t.timelineEvent.before,
      after: t.timelineEvent.after,
    })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'retro_statement'),
        eq(t.timelineEvent.subjectId, statement.id),
        eq(t.timelineEvent.action, INVOICE_REFUSED),
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  if (!last) return null
  const before = last.before as Record<string, unknown> | null
  const after = last.after as Record<string, unknown> | null
  // The deposit it refused: the last one before the refusal.
  const [deposit] = await db
    .select({ at: t.timelineEvent.occurredAt, by: t.appUser.displayName })
    .from(t.timelineEvent)
    .leftJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'retro_statement'),
        eq(t.timelineEvent.subjectId, statement.id),
        eq(t.timelineEvent.action, 'retro_statement.invoice_deposited'),
        lt(t.timelineEvent.seq, last.seq),
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  return {
    at: last.at,
    reason: str(after?.reason) ?? '',
    number: str(before?.invoiceNumber),
    documentId: str(before?.documentId),
    depositedAt: deposit?.at ?? null,
    depositedBy: deposit?.by ?? null,
  }
}

/**
 * The firm's last change of account (D2 v152 « Changé le 27/11/2026 par vous », « Ancien
 * compte »): when, by whom, and the account it replaced, masked to its country and last four.
 */
export async function lastAccountChange(
  db: Database | Tx,
  firmId: string,
): Promise<{
  at: Date
  actorUserId: string | null
  actorName: string | null
  previous: { country: string; ibanEnd: string } | null
} | null> {
  const [last] = await db
    .select({
      at: t.timelineEvent.occurredAt,
      actorUserId: t.timelineEvent.actorUserId,
      actorName: t.appUser.displayName,
      before: t.timelineEvent.before,
    })
    .from(t.timelineEvent)
    .leftJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'organisation'),
        eq(t.timelineEvent.subjectId, firmId),
        eq(t.timelineEvent.action, ACCOUNT_CHANGED),
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  if (!last) return null
  const before = last.before as Record<string, unknown> | null
  const country = str(before?.country)
  const ibanEnd = str(before?.ibanEnd)
  return {
    at: last.at,
    actorUserId: last.actorUserId,
    actorName: last.actorName ?? null,
    previous: country && ibanEnd ? { country, ibanEnd } : null,
  }
}
