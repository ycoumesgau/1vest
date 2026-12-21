import { createHash } from 'node:crypto'
import * as t from '../db/schema'
import type { Tx } from '../write'
import { lockRegister } from './lock'

/**
 * The CMS's changes in the register (owner, 14 December 2026, issue #152;
 * `docs/adr/2026-11-29-register.md`): one timeline entry for each change a builder makes to a
 * document of the CMS, in the admin or through the CMS connector, in the CMS's own transaction:
 * a change the register cannot record is undone. Who (the builder's number in the CMS, never
 * their address), which collection, which document, which fields, and what they held.
 */

/** The actor's kind on these entries: no user of the domain, a builder of the CMS. */
export const CMS_ACTOR = 'cms'
/** The subject's type: a document of the CMS, named by its collection and its number. */
export const CMS_SUBJECT = 'cms_document'

export type CmsOperation = 'created' | 'updated' | 'deleted'

export type CmsChange = {
  operation: CmsOperation
  collection: string
  documentId: string | number
  /** The document's own key (a text's key, an entry's slug), when it has one. */
  key: string | null
  /** The language written, for a localized collection. */
  locale: string | null
  builderId: string | number
  via: 'admin' | 'connector'
  /** The fields that changed, and what they held before and after (empty for an account). */
  fields: string[]
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  now?: Date
}

/**
 * The subject's id: a document of the CMS is numbered in its collection, and the timeline names a
 * subject by a UUID. The UUID is derived from both (SHA-256, laid out as a version 8 UUID, RFC
 * 9562), so every change of one document shares one subject, and no two documents meet.
 */
export function cmsSubjectId(collection: string, documentId: string | number): string {
  const h = createHash('sha256').update(`cms:${collection}:${documentId}`).digest()
  h.writeUInt8((h.readUInt8(6) & 0x0f) | 0x80, 6)
  h.writeUInt8((h.readUInt8(8) & 0x3f) | 0x80, 8)
  const x = h.subarray(0, 16).toString('hex')
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`
}

/**
 * Taken first in a CMS transaction that will be recorded, before the document's row is written:
 * the order every writer of the timeline keeps (`lock.ts`).
 */
export const lockForCmsChange = (tx: Tx): Promise<void> => lockRegister(tx)

/** The entry: staff only, no holder, the builder in `after`, as no user of the domain acts. */
export async function recordCmsChange(tx: Tx, change: CmsChange): Promise<void> {
  await lockRegister(tx)
  const named = {
    collection: change.collection,
    document: String(change.documentId),
    key: change.key,
    locale: change.locale,
    builder: String(change.builderId),
    via: change.via,
    fields: change.fields,
  }
  await tx.insert(t.timelineEvent).values({
    subjectType: CMS_SUBJECT,
    subjectId: cmsSubjectId(change.collection, change.documentId),
    holderId: null,
    actorUserId: null,
    actorServiceKind: CMS_ACTOR,
    onBehalfOfHolderId: null,
    source: 'in_app',
    action:
      change.operation === 'created'
        ? 'cms.created'
        : change.operation === 'updated'
          ? 'cms.updated'
          : 'cms.deleted',
    before: change.before,
    after: { ...named, ...(change.after ? { values: change.after } : {}) },
    reason: null,
    visibleToClient: 'no',
    occurredAt: change.now ?? new Date(),
  })
}
