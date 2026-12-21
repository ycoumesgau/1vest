import { createHash } from 'node:crypto'
import { and, eq, inArray } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { pageCountOf } from '../documents/pages'
import { checkUpload, type Storage } from '../documents/storage'
import { closeRefusalRequests } from '../files/refusal'
import { adviserFile } from '../files/service'
import { CHANGE_RULE, SELF_CERTIFICATION } from '../files/update'
import {
  atomically,
  forbidden,
  invalid,
  notFound,
  type Outcome,
  ok,
  Refused,
  wrongStatus,
} from '../outcome'
import { clientUsers, holderPlace } from '../subscriptions/people'
import { closeTasks, notify, openTask, record, type Writer } from '../write'
import { answerLocked, holderOfRequest, type Request } from './service'

/** « Pièce introuvable » (#972): the middle office found no such e-mail; the request's line. */
export const EMAIL_NOT_FOUND = 'request.email_not_found'

/** What a piece attached from an e-mail answers with, when the middle office writes nothing. */
const NO_MESSAGE = ''

/** The item states a piece may still be filed on: owed, or given and not yet decided. */
const PLACEABLE = ['requested', 'received', 'rejected', 'expired'] as const

/**
 * The request a middle office gesture on a piece said sent by e-mail acts on (#972): read by the
 * session (404 otherwise), the back office's alone, and only by who may answer it.
 */
async function emailedRequest(
  db: Database,
  w: Writer,
  requestId: string,
): Promise<{ req: Request } | { refused: Outcome<never> }> {
  const [req] = await db.select().from(t.request).where(eq(t.request.id, requestId))
  if (!req) return { refused: notFound() }
  const on = req.subscriptionId
    ? { kind: 'subscription' as const, id: req.subscriptionId }
    : req.investorFileId
      ? { kind: 'investor_file' as const, id: req.investorFileId }
      : null
  if (!on) return { refused: notFound() }
  const read = await authorize(
    db,
    w.rights,
    on.kind === 'subscription' ? 'subscription.read' : 'file.read',
    on,
  )
  if (!read.allowed) return { refused: notFound() }
  if (w.rights.audience !== 'backoffice') return { refused: forbidden() }
  const decision = await authorize(db, w.rights, 'request.answer', on)
  if (!decision.allowed) return { refused: forbidden() }
  return { req }
}

/**
 * « Pièce introuvable » (D3 v209 `BO-21-email-etats`, state 5; #972): the middle office says the
 * e-mail the holder spoke of never came. In one transaction the request waits again (« En
 * attente de réponse »), so its reminders resume at its due date; the task ends; a line; and the
 * addressee gets the usual notice (N2: an item is awaited, never which). The holder reads the
 * fixed sentence under the request (`emailNotFoundAt`), and may say it was sent once more.
 */
export async function markEmailNotFound(
  db: Database,
  w: Writer,
  requestId: string,
): Promise<Outcome<Request>> {
  const found = await emailedRequest(db, w, requestId)
  if ('refused' in found) return found.refused
  const holderId = await holderOfRequest(db, found.req)
  return atomically(db, async (tx) => {
    const [locked] = await tx
      .select()
      .from(t.request)
      .where(eq(t.request.id, requestId))
      .for('update')
    if (locked?.status !== 'open') return wrongStatus(locked?.status ?? 'missing')
    if (!locked.sentByEmailAt) return wrongStatus('not_sent_by_email')
    const [after] = await tx
      .update(t.request)
      .set({ sentByEmailAt: null, emailNotFoundAt: w.now, emailNotFoundBy: w.rights.userId })
      .where(eq(t.request.id, requestId))
      .returning()
    await closeTasks(tx, w, { requestIds: [requestId] })
    await record(tx, w, {
      subjectType: 'request',
      subjectId: requestId,
      holderId,
      action: EMAIL_NOT_FOUND,
      before: { sentByEmailAt: locked.sentByEmailAt.toISOString() },
      after: {
        subscriptionId: locked.subscriptionId,
        investorFileId: locked.investorFileId,
        dueOn: locked.dueOn,
      },
    })
    if (locked.addresseeUserId) {
      await notify(tx, w, [locked.addresseeUserId], {
        code: 'N2',
        subjectType: 'request',
        subjectId: requestId,
        target: locked.subscriptionId
          ? `/subscriptions/${locked.subscriptionId}`
          : locked.addresseeRole === 'adviser' && holderId
            ? adviserFile(holderId)
            : '/file',
      })
    }
    return ok(after as Request)
  })
}

/**
 * « Joindre la pièce reçue » (D3 v209 `BO-21-email-etats`, states 3 and 4; #972): the middle
 * office files the piece the holder sent by e-mail and answers the request for her account, in
 * one transaction. The piece is the holder's, its origin fixed (`source` e-mail, filed by the
 * staff, today): on the order or the file the request is about, on the item the request asked
 * when it still takes one (then « À contrôler », as a piece dropped), else only beside the
 * answer. The bytes were sent to the key `documents/uploads` gave for the holder.
 */
export async function attachEmailedPiece(
  db: Database,
  w: Writer,
  storage: Storage,
  requestId: string,
  input: { key: string; mimeType: string; title: string; body?: string },
): Promise<Outcome<Request>> {
  const found = await emailedRequest(db, w, requestId)
  if ('refused' in found) return found.refused
  const holderId = await holderOfRequest(db, found.req)
  if (!holderId) return notFound()
  const prefix = `holders/${holderId}/`
  const documentId = input.key?.slice(prefix.length) ?? ''
  if (!input.key?.startsWith(prefix) || !/^[0-9a-f-]{36}$/.test(documentId)) {
    return invalid({ key: 'not_this_holders' })
  }
  const title = input.title?.trim() ?? ''
  if (!title) return invalid({ title: 'required' })
  if (title.length > 200) return invalid({ title: 'too_long' })
  const body = input.body?.trim() ?? NO_MESSAGE
  if (body.length > 4000) return invalid({ body: 'too_long' })
  const bytes = await storage.read(input.key)
  if (!bytes) return invalid({ key: 'nothing_uploaded' })
  const check = checkUpload(bytes, input.mimeType)
  if (check !== 'ok') return invalid({ file: check })
  const pageCount = pageCountOf(bytes, input.mimeType)
  return atomically(db, async (tx) => {
    const [locked] = await tx
      .select()
      .from(t.request)
      .where(eq(t.request.id, requestId))
      .for('update')
    if (locked?.status !== 'open') return wrongStatus(locked?.status ?? 'missing')
    // Only a piece said sent by e-mail is attached as received so; any other answer is
    // « Répondre pour son compte ».
    if (!locked.sentByEmailAt) return wrongStatus('not_sent_by_email')
    const [existing] = await tx
      .select({ id: t.document.id })
      .from(t.document)
      .where(eq(t.document.id, documentId))
    if (existing) return wrongStatus('registered')
    // The item the request asked, when it still takes a piece on the same order or file.
    const [asked] = locked.requirementId
      ? await tx
          .select()
          .from(t.requirement)
          .where(
            and(
              eq(t.requirement.id, locked.requirementId),
              inArray(t.requirement.status, [...PLACEABLE]),
              locked.investorFileId
                ? eq(t.requirement.investorFileId, locked.investorFileId)
                : eq(t.requirement.subscriptionId, locked.subscriptionId ?? ''),
            ),
          )
      : []
    // A declared change's self-certification is given by the holder certifying the tax block
    // (INV-106), never by a file: the piece then goes beside the answer only, as on a free request.
    const item =
      asked && !(asked.kind === SELF_CERTIFICATION && asked.ruleCode === CHANGE_RULE)
        ? asked
        : undefined
    const kyc = Boolean(locked.investorFileId)
    const email: Writer = { ...w, source: 'email' }
    await tx.insert(t.document).values({
      id: documentId,
      class: kyc ? 'kyc' : 'personal',
      category: item?.kind ?? 'other',
      title,
      holderId,
      subscriptionId: locked.subscriptionId,
      investorFileId: locked.investorFileId,
      visibility: 'holder',
      storageKey: input.key,
      mimeType: input.mimeType,
      sizeBytes: bytes.length,
      pageCount,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      source: 'email',
      uploadedBy: w.rights.userId,
      publishedAt: w.now,
      createdAt: w.now,
    })
    await record(tx, email, {
      subjectType: 'document',
      subjectId: documentId,
      holderId,
      action: 'document.added',
      after: {
        category: item?.kind ?? 'other',
        subscriptionId: locked.subscriptionId,
        requestId,
        receivedAt: null,
        // « Pièce reçue par e-mail, jointe par … » in the record's history (D3 v209, 4).
        cause: 'email',
      },
    })
    if (item) {
      // Read again under the write: a decided item is never replaced in place (6.3).
      const [placed] = await tx
        .update(t.requirement)
        .set({ status: 'received', documentId })
        .where(and(eq(t.requirement.id, item.id), inArray(t.requirement.status, [...PLACEABLE])))
        .returning({ id: t.requirement.id })
      if (!placed) throw new Refused(wrongStatus('item_decided'))
      await openTask(tx, w, {
        kind: 'requirement_received',
        role: kyc ? 'compliance' : 'middle_office',
        investorFileId: locked.investorFileId,
        subscriptionId: locked.subscriptionId,
      })
    }
    const after = await answerLocked(tx, w, locked, holderId, body, [documentId])
    // The other requests still open on the same item are answered by the piece, as by a drop.
    if (item) await closeRefusalRequests(tx, w, item, { documentId })
    // N10: a new document is available, never its name (10, 12); a file's piece is no notice.
    if (!kyc) {
      const place = await holderPlace(tx, holderId, locked.subscriptionId)
      await notify(tx, w, await clientUsers(tx, place), {
        code: 'N10',
        subjectType: 'document',
        subjectId: documentId,
        target: '/documents',
      })
    }
    return ok(after)
  })
}
