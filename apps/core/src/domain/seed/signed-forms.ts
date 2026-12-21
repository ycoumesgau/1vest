import { createHash } from 'node:crypto'
import { t as text } from '@1vest/i18n'
import type { document, holder, subscription } from '../db/schema'
import { seedFormKey } from '../documents/seed-documents'
import { FORM_CATEGORY } from '../signing/form'
import { seedId } from './ids'

type Insert<T extends { $inferInsert: unknown }> = T['$inferInsert']

/**
 * The signed form of each order the seed holds as signed by a person (D1 `Documents`: « Bulletin
 * de souscription signé » in « Mes documents »), as `fileSignedForm` files one at a signature: a
 * personal document of the holder, of the order, in French, dated the day the order was signed.
 * The row holds no bytes: the store renders the form at its first read (`seed-documents.ts`), so its
 * size and digest are the key's until then, as the firm's review reports' (`households.ts`).
 */
export function signedFormRows(input: {
  subscriptions: Insert<typeof subscription>[]
  holders: Insert<typeof holder>[]
}): Insert<typeof document>[] {
  const people = new Set(input.holders.filter((h) => h.personId).map((h) => h.id))
  return input.subscriptions.flatMap((sub) => {
    if (sub.status !== 'units_issued' || !sub.signedAt || !sub.id || !sub.holderId) return []
    if (!people.has(sub.holderId)) return []
    const storageKey = seedFormKey(sub.holderId, sub.id)
    const signedAt = new Date(sub.signedAt)
    return [
      {
        id: seedId('document', `signed-form:${sub.id}`),
        class: 'personal' as const,
        category: FORM_CATEGORY,
        title: text('form.title', 'fr'),
        holderId: sub.holderId,
        subscriptionId: sub.id,
        language: 'fr',
        visibility: 'holder' as const,
        storageKey,
        mimeType: 'application/pdf',
        sizeBytes: 0,
        sha256: createHash('sha256').update(storageKey).digest('hex'),
        source: 'generated',
        publishedAt: signedAt,
        createdAt: signedAt,
      },
    ]
  })
}
