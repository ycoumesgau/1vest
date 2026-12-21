'use server'

import type { SendAnswer, SentRequest } from '@1vest/portal/contact-form'
import { api, ID, write } from '@/lib/core'

/**
 * « Écrire à mon conseiller » (D1 suite v66, #1258): the message goes to her holder's adviser,
 * one call of `core` with the session; its attachment is INV-105's (`prepareAttachment`).
 */

/**
 * « Envoyer à … »: `to: 'adviser'` with the holder and the adviser the button names; « Une
 * souscription » names one of hers. `core` refuses the send when the link ended (409 `no_adviser`,
 * D1 v66 4 a) or another adviser follows her now (409 `adviser_changed`), named here from her
 * holder read again: nothing leaves without a new click on the new name.
 */
export async function sendToAdviser(
  holderId: string,
  input: {
    subject: string
    message: string
    about?: string | null
    adviserId?: string | null
    attachment?: { key: string; name: string; mimeType: string } | null
  },
): Promise<SendAnswer> {
  if (!ID.test(holderId)) return { ok: false, error: 'down' }
  if (typeof input?.subject !== 'string' || typeof input.message !== 'string')
    return { ok: false, error: 'down' }
  if (typeof input.adviserId !== 'string' || !ID.test(input.adviserId))
    return { ok: false, error: 'down' }
  if (input.about != null && (typeof input.about !== 'string' || !ID.test(input.about)))
    return { ok: false, error: 'down' }
  const a = input.attachment
  if (
    a != null &&
    (typeof a.key !== 'string' || typeof a.name !== 'string' || typeof a.mimeType !== 'string')
  )
    return { ok: false, error: 'down' }
  const answer = await write<
    Partial<SentRequest> & { error?: unknown; gate?: unknown; fields?: Record<string, string> }
  >('contact-requests', {
    to: 'adviser',
    holderId,
    adviserId: input.adviserId,
    subject: input.subject,
    message: input.message,
    ...(input.about ? { subscriptionId: input.about } : {}),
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
  if (answer.status === 409 && b.gate === 'no_adviser') return { ok: false, error: 'gone' }
  if (answer.status === 409 && b.gate === 'adviser_changed') {
    const holder = await api.holder(holderId)
    const now = holder?.referent
    return now?.id && now.name && holder?.adviserFirm
      ? { ok: false, error: 'changed', name: now.name, id: now.id, firm: holder.adviserFirm.name }
      : { ok: false, error: 'gone' }
  }
  if (answer.status === 400 && b.fields && typeof b.fields === 'object')
    return { ok: false, error: 'fields', fields: b.fields }
  if (answer.status === 429 && b.error === 'daily_cap') return { ok: false, error: 'capped' }
  return { ok: false, error: 'down' }
}

/**
 * D1 v66 3 c, an LP team: the message goes for the entity chosen in « Au nom de », one of those
 * the page offered (the entities this adviser follows); anything else is not sent.
 */
export async function sendForEntity(
  entities: string[],
  input: Parameters<typeof sendToAdviser>[1] & { onBehalfOf?: string | null },
): Promise<SendAnswer> {
  const entity = input?.onBehalfOf
  if (typeof entity !== 'string' || !entities.includes(entity)) return { ok: false, error: 'down' }
  return sendToAdviser(entity, input)
}
