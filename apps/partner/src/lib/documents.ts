import { partner } from './core'
import type { Uploaded } from './upload'

export type Stored = { id: string } | { error: string }

/** The upload a form carries in its hidden fields `{name}Key`, `{name}Type` and `{name}Title`. */
export function uploadedIn(form: FormData, name: string): Uploaded | null {
  const read = (suffix: string) => {
    const value = form.get(`${name}${suffix}`)
    return typeof value === 'string' && value.trim() ? value : null
  }
  const key = read('Key')
  const mimeType = read('Type')
  const title = read('Title')
  return key && mimeType && title ? { key, mimeType, title } : null
}

/**
 * Files a document the adviser sent for a client (PAR-32, PAR-34): the browser put the bytes at
 * `core`'s signed URL; `core` checks them (the key is the holder's, type, size, first bytes) and
 * files the document. `source` and `receivedAt` say how a document received outside the
 * application came.
 */
export async function fileDocument(
  uploaded: Uploaded,
  input: {
    holderId: string
    /** The order the document belongs to (PAR-32, PAR-34), or the client's file (PAR-24). */
    subscriptionId?: string
    investorFileId?: string
    category: string
    requirementId?: string
    /** `meeting` and `dropped_off` (PAR-24's « Origine de la pièce ») are asked of `core` (#183). */
    source?: 'in_app' | 'email' | 'post' | 'phone' | 'meeting' | 'dropped_off'
    receivedAt?: string | null
  },
): Promise<Stored> {
  const filed = await partner.addDocument({
    holderId: input.holderId,
    ...(input.subscriptionId ? { subscriptionId: input.subscriptionId } : {}),
    ...(input.investorFileId ? { investorFileId: input.investorFileId } : {}),
    key: uploaded.key,
    category: input.category,
    title: uploaded.title,
    mimeType: uploaded.mimeType,
    ...(input.requirementId ? { requirementId: input.requirementId } : {}),
    ...(input.source ? { source: input.source } : {}),
    ...(input.receivedAt ? { receivedAt: input.receivedAt } : {}),
  })
  if (filed.status !== 201 || !filed.body.id) {
    return { error: filed.status === 400 ? 'content' : 'unavailable' }
  }
  return { id: filed.body.id }
}
