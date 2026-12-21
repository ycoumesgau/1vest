import { database } from '../../../../api/context'
import { answer, documentStorage, route, storageUnavailable } from '../../../../api/domain'
import { notFound } from '../../../../api/handler'
import { createContactRequest } from '../../../../domain/contact/service'

export const dynamic = 'force-dynamic'

/**
 * INV-105 « Écrire à 1vest » (#721, point 11): `{ subject, message, attachment?, onBehalfOf? }`,
 * 201 with the request and its reference. The investor's, and an adviser's (D2 PAR-80-aide:
 * `{ subject, message, attachment?, subscriptionId?, clientId? }`).
 */
export const POST = route(
  async ({ rights, body, writer }) => {
    if (rights.audience !== 'investor' && rights.audience !== 'partner') return notFound()
    const storage = documentStorage()
    if (body.attachment !== undefined && body.attachment !== null && !storage)
      return storageUnavailable()
    return answer(await createContactRequest(database(), writer(), storage, body), 201)
  },
  { body: true },
)
