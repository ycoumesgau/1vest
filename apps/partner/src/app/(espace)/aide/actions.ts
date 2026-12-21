'use server'

import type { SendAnswer } from '@1vest/portal/contact-form'
import { partner } from '../../../lib/core'

/**
 * PAR-80-aide « Écrire à 1vest »'s writes (D2 `PAR-80-aide`, `PAR-80-aide-etats`), each one
 * call of `core` with the session: the attachment's signed upload, then the request.
 */

const TYPES = ['application/pdf', 'image/jpeg', 'image/png']
const MAX = 20 * 1024 * 1024
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
/** The subjects that may name what they are about, and the field `core` takes for each. */
const ABOUT: Record<string, 'subscriptionId' | 'clientId'> = {
  subscription: 'subscriptionId',
  client: 'clientId',
}

/** Step 1 of the attachment: `core` names its place in the bucket and signs its upload. */
export async function prepareAttachment(file: {
  mimeType: string
  sizeBytes: number
}): Promise<
  { ok: true; key: string; url: string } | { ok: false; capped?: boolean; refused?: boolean }
> {
  if (
    typeof file?.mimeType !== 'string' ||
    !TYPES.includes(file.mimeType) ||
    !Number.isInteger(file.sizeBytes) ||
    file.sizeBytes <= 0 ||
    file.sizeBytes > MAX
  )
    return { ok: false, refused: true }
  const answer = await partner.contactUpload({
    mimeType: file.mimeType,
    sizeBytes: file.sizeBytes,
  })
  if (
    answer.status === 201 &&
    typeof answer.body.key === 'string' &&
    typeof answer.body.url === 'string'
  )
    return { ok: true, key: answer.body.key, url: answer.body.url }
  if (answer.status === 400) return { ok: false, refused: true }
  return answer.status === 429 && answer.body.error === 'daily_cap'
    ? { ok: false, capped: true }
    : { ok: false }
}

/** « Envoyer »: the request, with the subscription or client its subject names, if any. */
export async function sendRequest(input: {
  subject: string
  message: string
  about?: string | null
  attachment?: { key: string; name: string; mimeType: string } | null
}): Promise<SendAnswer> {
  if (typeof input?.subject !== 'string' || typeof input.message !== 'string')
    return { ok: false, error: 'down' }
  const field = ABOUT[input.subject]
  if (input.about != null && (!field || typeof input.about !== 'string' || !ID.test(input.about)))
    return { ok: false, error: 'down' }
  const a = input.attachment
  if (
    a != null &&
    (typeof a.key !== 'string' || typeof a.name !== 'string' || typeof a.mimeType !== 'string')
  )
    return { ok: false, error: 'down' }
  const answer = await partner.contactRequest({
    subject: input.subject,
    message: input.message,
    ...(field && input.about ? { [field]: input.about } : {}),
    ...(a ? { attachment: { key: a.key, name: a.name, mimeType: a.mimeType } } : {}),
  })
  const b = answer.body
  if (
    answer.status === 201 &&
    typeof b.reference === 'string' &&
    typeof b.createdAt === 'string' &&
    typeof b.subject === 'string' &&
    typeof b.message === 'string'
  )
    return {
      ok: true,
      sent: {
        reference: b.reference,
        createdAt: b.createdAt,
        subject: b.subject,
        message: b.message,
        attachment:
          b.attachment && typeof b.attachment.name === 'string'
            ? { name: b.attachment.name }
            : null,
      },
    }
  if (answer.status === 400 && b.fields && typeof b.fields === 'object')
    return { ok: false, error: 'fields', fields: b.fields }
  if (answer.status === 429 && b.error === 'daily_cap') return { ok: false, error: 'capped' }
  return { ok: false, error: 'down' }
}
