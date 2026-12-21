import { and, desc, eq, inArray, isNotNull, isNull, ne } from 'drizzle-orm'
import * as t from '../db/schema'
import { clientUsers, holderPlace } from '../subscriptions/people'
import { notify, record, type Tx, type Writer, type WriteSource } from '../write'

/**
 * A piece received for « Saisir pour le compte de » (D3 BO-21-saisir-envoye): the e-mail or the
 * letter the back office files under `correspondence`, as it came (`email` or `post`). Filed
 * before its entry is saved, it stays the staff's (`staff_only`, not published, no N10): a piece
 * filed by mistake and taken back has told no one, the client nor her firm. The save of the entry
 * that rests on it publishes it to both, with one notice (`files/blocks.ts`, `documentId`). With
 * a `reason`, « Une pièce reçue, sans champ », the filing is the entry itself: published at once.
 */
export const CORRESPONDENCE = 'correspondence'
export const HELD_SOURCES = ['email', 'post'] as const

/**
 * A holder's document that is no held piece, nor an adviser's unsent one (D2 v184 `PAR-26-aide`):
 * only those are `staff_only` among a holder's documents (`documents/service.ts`). Every consumer
 * that takes a holder's document by id with no category of its own adds it (a request answered,
 * a piece an order names); a block's save names one only to publish it (`files/blocks.ts`).
 */
export const notHeld = () => ne(t.document.visibility, 'staff_only')

/** Whether a filing is held until its entry is saved. */
export const heldUntilEntry = (
  w: Writer,
  input: { category: string; source: string; reason: string | null },
) =>
  w.rights.audience === 'backoffice' &&
  input.category === CORRESPONDENCE &&
  (HELD_SOURCES as readonly string[]).includes(input.source) &&
  !input.reason

/**
 * BO-21 and BO-31 (#385): the piece published, as a line of the order's history and of the
 * file's (« Document ajouté : Lettre du 10/11/2026 », « Courrier reçu le … Motif : … »), with
 * its title, its source, the day it arrived and the reason; the staff's lines, as its filing.
 * Written from the piece's channel (`email` or `post`), whichever path publishes it.
 */
export async function recordReceived(
  tx: Tx,
  w: Writer,
  holderId: string,
  doc: {
    id: string
    subscriptionId: string | null
    title: string
    source: string
    category: string
  },
  given: { receivedAt: string | null; reason: string | null },
) {
  // Its channel, `email` or `post` (`HELD_SOURCES`), as the line's source.
  const write = { ...w, source: doc.source as WriteSource }
  const [file] = await tx
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
  const subjects = [
    ...(doc.subscriptionId ? [{ type: 'subscription', id: doc.subscriptionId }] : []),
    ...(file ? [{ type: 'investor_file', id: file.id }] : []),
  ]
  for (const subject of subjects) {
    await record(tx, write, {
      subjectType: subject.type,
      subjectId: subject.id,
      holderId,
      action: 'document.received',
      after: {
        documentId: doc.id,
        title: doc.title,
        category: doc.category,
        source: doc.source,
        receivedAt: given.receivedAt,
      },
      ...(given.reason ? { reason: given.reason } : {}),
      staffOnly: true,
    })
  }
}

/**
 * Publishes the held piece an entry rests on, in the entry's transaction: the holder's own, of
 * `correspondence`, held, not deleted. Its line `document.added` for the holder and her firm
 * now (the filing's was the staff's), with what the filing kept (the day received), and one N10
 * (foundations 10). A piece of hers of `correspondence` published already (by an earlier entry
 * of the same letter, or filed with a reason) is taken as it is, with nothing sent. `false` when
 * the id names neither (the caller refuses the save).
 */
export async function publishHeld(
  tx: Tx,
  w: Writer,
  holderId: string,
  documentId: string,
  /**
   * POST documents/{id}/publish (« Une pièce reçue, sans champ »): its reason and its day. An
   * entry's save gives its own reason and day, for the staff's line only (`entry`).
   */
  given: {
    reason?: string
    receivedAt?: string | null
    entry?: { reason: string; receivedAt: string | null }
  } = {},
): Promise<boolean> {
  const ours = and(
    eq(t.document.id, documentId),
    eq(t.document.holderId, holderId),
    eq(t.document.category, CORRESPONDENCE),
    inArray(t.document.source, [...HELD_SOURCES]),
    isNull(t.document.deletedAt),
  )
  const [doc] = await tx
    .update(t.document)
    .set({ visibility: 'holder', publishedAt: w.now })
    .where(and(ours, eq(t.document.visibility, 'staff_only')))
    .returning({
      id: t.document.id,
      subscriptionId: t.document.subscriptionId,
      title: t.document.title,
      source: t.document.source,
      category: t.document.category,
    })
  if (!doc) {
    const [published] = await tx
      .select({ id: t.document.id })
      .from(t.document)
      .where(and(ours, eq(t.document.visibility, 'holder'), isNotNull(t.document.publishedAt)))
    return Boolean(published)
  }
  const [filed] = await tx
    .select({ after: t.timelineEvent.after })
    .from(t.timelineEvent)
    .where(and(eq(t.timelineEvent.subjectId, doc.id), eq(t.timelineEvent.action, 'document.added')))
    .orderBy(desc(t.timelineEvent.occurredAt))
    .limit(1)
  await record(tx, w, {
    subjectType: 'document',
    subjectId: doc.id,
    holderId,
    action: 'document.added',
    after: {
      ...(filed?.after as Record<string, unknown> | null),
      ...(given.receivedAt ? { receivedAt: given.receivedAt } : {}),
      published: true,
    },
    ...(given.reason ? { reason: given.reason } : {}),
  })
  await recordReceived(tx, w, holderId, doc, {
    receivedAt:
      given.receivedAt ??
      (typeof filed?.after?.receivedAt === 'string' ? filed.after.receivedAt : null) ??
      given.entry?.receivedAt ??
      null,
    reason: given.reason ?? given.entry?.reason ?? null,
  })
  // N10: "a new document is available", never its name (10, 12).
  const place = await holderPlace(tx, holderId, doc.subscriptionId)
  await notify(tx, w, await clientUsers(tx, place), {
    code: 'N10',
    subjectType: 'document',
    subjectId: doc.id,
    target: '/documents',
  })
  return true
}
