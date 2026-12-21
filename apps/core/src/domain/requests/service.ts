import { and, eq, inArray, isNull, sql } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { notHeld } from '../documents/held'
import { resumeFileAfterRequests } from '../files/service'
import { atomically, forbidden, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { REQUEST_CLOSED } from '../subscriptions/paper'
import { resumeAfterRequests } from '../subscriptions/service'
import { dueAtOf, taskDelays } from '../work/delays'
import { ATTACH_EMAILED_TASK, closeTasks, openTask, record, type Tx, type Writer } from '../write'

export type Request = typeof t.request.$inferSelect

/**
 * The addressee answers a request; the other party and the middle office may answer on behalf
 * (7.1, `info_requested`), which the timeline shows. The last answer returns the subscription or
 * the file to review.
 */
export async function answerRequest(
  db: Database,
  w: Writer,
  requestId: string,
  input: { body: string; documentIds?: string[] },
): Promise<Outcome<Request>> {
  const [req] = await db.select().from(t.request).where(eq(t.request.id, requestId))
  if (!req) return notFound()
  const on = req.subscriptionId
    ? { kind: 'subscription' as const, id: req.subscriptionId }
    : req.investorFileId
      ? { kind: 'investor_file' as const, id: req.investorFileId }
      : null
  if (!on) return notFound()
  const read = await authorize(
    db,
    w.rights,
    on.kind === 'subscription' ? 'subscription.read' : 'file.read',
    on,
  )
  if (!read.allowed) return notFound()
  const decision = await authorize(db, w.rights, 'request.answer', on)
  if (!decision.allowed) return forbidden()
  if (!input.body?.trim()) return invalid({ body: 'required' })
  const documentIds = input.documentIds ?? []
  const holderId = await holderOfRequest(db, req)
  return atomically(db, async (tx) => {
    const [locked] = await tx
      .select()
      .from(t.request)
      .where(eq(t.request.id, requestId))
      .for('update')
    if (locked?.status !== 'open') return wrongStatus(locked?.status ?? 'missing')
    if (documentIds.length > 0) {
      // Only the holder's own documents, not deleted nor held for an entry, answer its request.
      const docs = await tx
        .select({ id: t.document.id })
        .from(t.document)
        .where(
          and(
            inArray(t.document.id, documentIds),
            eq(t.document.holderId, holderId ?? sql`NULL`),
            isNull(t.document.deletedAt),
            notHeld(),
          ),
        )
      if (docs.length !== new Set(documentIds).size) return invalid({ documentIds: 'unknown' })
    }
    return ok(await answerLocked(tx, w, locked, holderId, input.body.trim(), documentIds))
  })
}

/**
 * The answer written, the request locked and open: its message, on behalf of the holder when
 * someone else answers for her, the request answered, the e-mail task ended, the lines, and the
 * order or the file back to review once nothing waits.
 */
export async function answerLocked(
  tx: Tx,
  w: Writer,
  locked: Request,
  holderId: string | null,
  body: string,
  documentIds: string[],
): Promise<Request> {
  const requestId = locked.id
  // On behalf of the holder only when the holder was asked and someone else answers (7.4,
  // rule 6); an adviser answering a request made to the adviser answers for itself.
  const onBehalf =
    locked.addresseeRole === 'investor' && w.rights.audience !== 'investor' ? holderId : null
  const as: Writer = { ...w, onBehalfOfHolderId: onBehalf }
  await tx.insert(t.requestMessage).values({
    requestId,
    authorUserId: w.rights.userId,
    onBehalfOfHolderId: onBehalf,
    body,
    documentIds,
    createdAt: w.now,
  })
  const [after] = await tx
    .update(t.request)
    .set({ status: 'answered', answeredAt: w.now })
    .where(eq(t.request.id, requestId))
    .returning()
  // Answered, by the holder or for her account, the piece said sent by e-mail is no longer
  // the middle office's to attach (#968).
  await closeTasks(tx, w, { requestIds: [requestId] })
  // The middle office never is a request's addressee: its answer is always for the addressee's
  // account (« Répondre pour son compte », 7.1), and its line says so whoever was asked.
  const forAddressee = onBehalf !== null || w.rights.audience === 'backoffice'
  const action = forAddressee ? 'request.answered_on_behalf' : 'request.answered'
  await record(tx, as, {
    subjectType: 'request',
    subjectId: requestId,
    holderId,
    action,
    after: { documents: documentIds.length, addresseeRole: locked.addresseeRole },
  })
  if (locked.subscriptionId) {
    await resumeAfterRequests(tx, as, locked.subscriptionId)
    // Under the order too (BO-21 « Historique »), with the status the order holds once the
    // answer is in, so that the line can always say where the order went.
    const [order] = await tx
      .select({ status: t.subscription.status })
      .from(t.subscription)
      .where(eq(t.subscription.id, locked.subscriptionId))
    await record(tx, as, {
      subjectType: 'subscription',
      subjectId: locked.subscriptionId,
      holderId,
      action: REQUEST_CLOSED,
      after: {
        requestId,
        how: forAddressee ? 'answered_on_behalf' : 'answered',
        status: order?.status ?? null,
      },
    })
  }
  if (locked.investorFileId) await resumeFileAfterRequests(tx, as, locked.investorFileId)
  return after as Request
}

/** INV-56 « Je l'ai envoyé par e-mail »: the middle office's task, and the request's line. */
export { ATTACH_EMAILED_TASK }
export const SENT_BY_EMAIL = 'request.sent_by_email'

/** Who is asked on the holder's side: a request to the adviser or to a firm is not hers. */
const HOLDER_SIDE = ['investor', 'lp_preparer', 'lp_signatory', 'lp_contact'] as const

/**
 * INV-56 « Je l'ai envoyé par e-mail » (#968): the holder says the piece left by e-mail. The
 * request stays open, `sentByEmailAt` set, and a task asks the middle office to attach the piece
 * as received by e-mail, which answers the request and ends the task (`answerRequest`, or the
 * piece dropped on the item the request asked, `closeRefusalRequests`). Only the holder's
 * session, on an open request asked of her side; said again while the task is open, nothing
 * changes. Nothing reads a mailbox.
 */
export async function markSentByEmail(
  db: Database,
  w: Writer,
  requestId: string,
): Promise<Outcome<Request>> {
  const [req] = await db.select().from(t.request).where(eq(t.request.id, requestId))
  if (!req) return notFound()
  const on = req.subscriptionId
    ? { kind: 'subscription' as const, id: req.subscriptionId }
    : req.investorFileId
      ? { kind: 'investor_file' as const, id: req.investorFileId }
      : null
  if (!on) return notFound()
  const read = await authorize(
    db,
    w.rights,
    on.kind === 'subscription' ? 'subscription.read' : 'file.read',
    on,
  )
  if (!read.allowed) return notFound()
  if (w.rights.audience !== 'investor') return forbidden()
  if (!(HOLDER_SIDE as readonly string[]).includes(req.addresseeRole)) return forbidden()
  const decision = await authorize(db, w.rights, 'request.answer', on)
  if (!decision.allowed) return forbidden()
  const holderId = await holderOfRequest(db, req)
  return atomically(db, async (tx) => {
    const [locked] = await tx
      .select()
      .from(t.request)
      .where(eq(t.request.id, requestId))
      .for('update')
    if (locked?.status !== 'open') return wrongStatus(locked?.status ?? 'missing')
    // Said once: the request keeps its first date and its one task, opened again only if it
    // ended while the request stayed open.
    if (locked.sentByEmailAt) {
      const [open] = await tx
        .select({ id: t.task.id })
        .from(t.task)
        .where(
          and(
            eq(t.task.requestId, requestId),
            eq(t.task.kind, ATTACH_EMAILED_TASK),
            eq(t.task.status, 'open'),
          ),
        )
      if (!open) {
        await openTask(tx, w, await attachTask(tx, w, locked))
      }
      return ok(locked as Request)
    }
    const [after] = await tx
      .update(t.request)
      .set({ sentByEmailAt: w.now })
      .where(eq(t.request.id, requestId))
      .returning()
    await record(tx, w, {
      subjectType: 'request',
      subjectId: requestId,
      holderId,
      action: SENT_BY_EMAIL,
      after: {
        subscriptionId: locked.subscriptionId,
        investorFileId: locked.investorFileId,
        requirementId: locked.requirementId,
      },
    })
    await openTask(tx, w, await attachTask(tx, w, locked))
    return ok(after as Request)
  })
}

/**
 * The middle office's task « Joindre une pièce reçue par e-mail », due as BO-94 sets its kind
 * (2 working days by default, D3 v209).
 */
async function attachTask(tx: Tx, w: Writer, req: Request) {
  const delay = (await taskDelays(tx))[ATTACH_EMAILED_TASK]?.delay ?? 2
  return {
    kind: ATTACH_EMAILED_TASK,
    role: 'middle_office' as const,
    requestId: req.id,
    investorFileId: req.investorFileId,
    subscriptionId: req.subscriptionId,
    dueAt: dueAtOf(w.now, delay),
  }
}

/** The holder a request is about: its subscription's, or its file's. */
export async function holderOfRequest(
  db: Database,
  req: Pick<Request, 'subscriptionId' | 'investorFileId'>,
): Promise<string | null> {
  if (req.subscriptionId) {
    const [row] = await db
      .select({ holderId: t.subscription.holderId })
      .from(t.subscription)
      .where(eq(t.subscription.id, req.subscriptionId))
    return row?.holderId ?? null
  }
  if (req.investorFileId) {
    const [row] = await db
      .select({ holderId: t.investorFile.holderId })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, req.investorFileId))
    return row?.holderId ?? null
  }
  return null
}
