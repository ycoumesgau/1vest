import { and, desc, eq, gte, inArray, isNull } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { record, type Tx, type Writer } from '../write'
import type { FormChecks, FormRead, MandateChecks, MandateRead } from './paper-checks'

type Order = Pick<
  typeof t.subscription.$inferSelect,
  'id' | 'status' | 'statusChangedAt' | 'holderId'
>

/**
 * A form signed by hand and the paper mandate filed with it (#243; D2 PAR-33 « Déposer un
 * bulletin signé sur papier », D1 6.94, D3 BO-21; foundations 7.4, rule 3).
 */
export const PAPER_FORM = 'signed_paper_form'
export const PAPER_MANDATE = 'paper_mandate'
export const PAPER_CATEGORIES: readonly string[] = [PAPER_FORM, PAPER_MANDATE]
/** The middle office's task « Enregistrer une signature papier » (D3 BO-94-file). */
export const RECORD_PAPER_TASK = 'paper_signature'
/** The line of the adviser's filing: what waits for the middle office. */
export const PAPER_FILED = 'subscription.paper_form_filed'
/** The line that ends a filing whose order was corrected since: it waits no more, ever. */
export const PAPER_VOIDED = 'subscription.paper_form_voided'
/**
 * The line that ends a filing once 1vest refused the holder's file (D3 v211
 * `BO-21-papier-dossier-refuse`, #1009): no signature is recorded, the scans stay in « Documents »,
 * the order is decided by its usual actions.
 */
export const PAPER_HELD = 'subscription.paper_form_held'
/**
 * The line that closes the online signature of an order « À signer » once 1vest refused the
 * holder's file, no paper form waiting (D3 v217 `BO-21-signature-dossier-refuse`, #1061).
 */
export const SIGNATURE_CLOSED = 'subscription.online_signature_closed'
/** « Décider des ordres ouverts »: the middle office's task once the file is refused (D3 v211 [P]). */
export const DECIDE_ORDERS_TASK = 'decide_open_orders'

/**
 * The automatic reading of a paper form against the order (#243, D2 PAR-33): subscriber, fund
 * and part, amount and fees, the holder's signature dated after the attestation; and the paper
 * mandate's holder, account and signature. A form that differs blocks the filing.
 */
export type PaperReading = (
  db: Database | Tx,
  sub: typeof t.subscription.$inferSelect,
  scans: { form: string; mandate: string | null },
) => Promise<{
  conform: boolean
  fields: Record<string, string>
  /** The day read in the box of page 4, `YYYY-MM-DD`, or null. */
  receivedOn?: string | null
  /** What the filing keeps of the reading, for the middle office (D3 BO-21-papier). */
  kept?: PaperKept
}>

/**
 * The reading a filing keeps, on its line and in `paperSignature` (D3 BO-21-papier): what was
 * read on the form and where, the checks (all conform, or nothing was filed), and the mandate
 * read without its IBAN, which the file holds.
 */
export type PaperKept = {
  form: FormRead
  formChecks: FormChecks
  formPages: Record<keyof FormChecks | 'receivedOn', number | null>
  formPageCount: number | null
  mandatePageCount: number | null
  mandate: Pick<MandateRead, 'holder' | 'signed' | 'signedOn'> | null
  mandateChecks: MandateChecks | null
}

/** A reading's verdict, with what it read: these scans, on the order of this fingerprint. */
export type PaperVerdict = Awaited<ReturnType<PaperReading>> & {
  fingerprint: string
  form: string
  mandate: string | null
}

export type PaperFiling = {
  formDocumentId: string
  mandateDocumentId: string | null
  /** The day the form arrived, a Paris day. */
  receivedAt: string
  filedAt: Date
  /** The reading the filing kept; null on a filing made before it was kept. */
  reading: PaperKept | null
}

/**
 * The paper form waiting to be recorded: filed by the adviser since the order last came to
 * « À signer », on the order as it still stands (the fingerprint the reading compared), neither
 * its scan nor its mandate's deleted. Once the order moves (recorded, a change asked, cancelled)
 * or changes (the middle office corrects it), nothing waits: the form is not this order.
 */
export async function paperWaiting(
  db: Database | Tx,
  sub: typeof t.subscription.$inferSelect,
): Promise<PaperFiling | null> {
  if (sub.status !== 'awaiting_signature') return null
  const [line] = await db
    .select({
      action: t.timelineEvent.action,
      after: t.timelineEvent.after,
      at: t.timelineEvent.occurredAt,
    })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'subscription'),
        eq(t.timelineEvent.subjectId, sub.id),
        inArray(t.timelineEvent.action, [PAPER_FILED, PAPER_VOIDED, PAPER_HELD]),
        gte(t.timelineEvent.occurredAt, sub.statusChangedAt),
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  const after = line?.after as (Partial<PaperFiling> & { fingerprint?: string }) | null | undefined
  // A filing voided, or held by a refused file, stays void, even when a later correction gives
  // back the order it was read against: its task is closed, and the adviser files again.
  if (!line || line.action !== PAPER_FILED || typeof after?.formDocumentId !== 'string') return null
  // Imported here: the subscriptions' service imports this file.
  const { orderFingerprint } = await import('./service')
  if (after.fingerprint !== orderFingerprint(sub)) return null
  const mandate = typeof after.mandateDocumentId === 'string' ? after.mandateDocumentId : null
  // The form and its mandate are filed together: either deleted, nothing waits.
  const scans = [after.formDocumentId, ...(mandate ? [mandate] : [])]
  const kept = await db
    .select({ id: t.document.id })
    .from(t.document)
    .where(and(inArray(t.document.id, scans), isNull(t.document.deletedAt)))
  if (kept.length !== scans.length) return null
  return {
    formDocumentId: after.formDocumentId,
    mandateDocumentId: mandate,
    receivedAt: String(after.receivedAt),
    filedAt: line.at,
    reading: (after as { reading?: PaperKept }).reading ?? null,
  }
}

/** The order's line for a request of it that ends, answered or cancelled (BO-21). */
export const REQUEST_CLOSED = 'subscription.request_closed'

/** Why a request about a paper form waiting was cancelled: its line's `after.cause`. */
export const REQUEST_END_CAUSES = [
  'signature_recorded',
  'order_moved',
  'filing_voided',
  'file_rejected',
] as const

/**
 * The requests the middle office opened on the order « À signer » about a form waiting (D3
 * BO-21-papier) end with the filing: the order signed, moved, or the filing voided. Cancelled,
 * each with its line, so that no answer later moves the order and no reminder runs.
 */
export async function endPaperRequests(
  tx: Tx,
  w: Writer,
  order: Order,
  cause: (typeof REQUEST_END_CAUSES)[number],
  /** The status the order moves to, when it moves: said on the order's line. */
  to?: string,
) {
  if (order.status !== 'awaiting_signature') return
  const ended = await tx
    .update(t.request)
    .set({ status: 'cancelled' })
    .where(
      and(
        eq(t.request.subscriptionId, order.id),
        eq(t.request.status, 'open'),
        gte(t.request.createdAt, order.statusChangedAt),
      ),
    )
    .returning({ id: t.request.id })
  for (const { id } of ended) {
    await record(tx, w, {
      subjectType: 'request',
      subjectId: id,
      holderId: order.holderId,
      action: 'request.cancelled',
      after: { subscriptionId: order.id, cause },
    })
    // And under the order, in its history (BO-21 « Historique »), with the status the order
    // holds once the request ends: the one it moves to, or the one it keeps.
    await record(tx, w, {
      subjectType: 'subscription',
      subjectId: order.id,
      holderId: order.holderId,
      action: REQUEST_CLOSED,
      after: { requestId: id, how: 'cancelled', cause, status: to ?? order.status },
    })
  }
}

/** Every scan an adviser's filing of this order named, waiting, voided or past (BO-21). */
export async function paperFiledScans(db: Database | Tx, subscriptionId: string) {
  const lines = await db
    .select({ after: t.timelineEvent.after })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'subscription'),
        eq(t.timelineEvent.subjectId, subscriptionId),
        eq(t.timelineEvent.action, PAPER_FILED),
      ),
    )
  const named = new Set<string>()
  for (const { after } of lines) {
    const filing = after as Partial<Record<'formDocumentId' | 'mandateDocumentId', unknown>> | null
    for (const id of [filing?.formDocumentId, filing?.mandateDocumentId])
      if (typeof id === 'string') named.add(id)
  }
  return named
}

/**
 * A scan of the order's paper category, uploaded since it came to « À signer » (a form signed
 * before the attestation is not the order as it stands), not deleted.
 */
export async function paperScan(
  tx: Database | Tx,
  sub: Order,
  documentId: string | undefined,
  category: string,
): Promise<string | null> {
  if (!documentId || !sub.holderId || !/^[0-9a-f-]{36}$/i.test(documentId)) return null
  const [doc] = await tx
    .select({ id: t.document.id })
    .from(t.document)
    .where(
      and(
        eq(t.document.id, documentId),
        eq(t.document.subscriptionId, sub.id),
        eq(t.document.holderId, sub.holderId),
        eq(t.document.category, category),
        isNull(t.document.deletedAt),
        gte(t.document.createdAt, sub.statusChangedAt),
      ),
    )
  return doc?.id ?? null
}
