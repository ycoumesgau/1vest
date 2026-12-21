import { database } from '../../../../../../../api/context'
import {
  answer,
  documentStorage,
  route,
  storageUnavailable,
  str,
} from '../../../../../../../api/domain'
import { notFound } from '../../../../../../../api/handler'
import { forHolderOf } from '../../../../../../../api/subjects'
import { attachEmailedPiece, markEmailNotFound } from '../../../../../../../domain/requests/emailed'
import { markSentByEmail } from '../../../../../../../domain/requests/service'

export const dynamic = 'force-dynamic'

/**
 * INV-56 « Je l'ai envoyé par e-mail » (#968): `sent_by_email`, no body, the holder's session
 * only, on an open request. The middle office then answers it (#972): `attach_emailed`, the piece
 * received (`key` from `documents/uploads`, `mimeType`, `title`, an optional `body`), or
 * `not_found`, no body, when no such e-mail came.
 */
export const POST = route(
  async ({ params, writer, body }) => {
    const id = params.id as string
    switch (params.action) {
      case 'sent_by_email':
        return answer(
          await markSentByEmail(database(), writer(await forHolderOf('request', id)), id),
        )
      case 'not_found':
        return answer(
          await markEmailNotFound(database(), writer(await forHolderOf('request', id)), id),
        )
      case 'attach_emailed': {
        const storage = documentStorage()
        if (!storage) return storageUnavailable()
        return answer(
          await attachEmailedPiece(
            database(),
            writer(await forHolderOf('request', id)),
            storage,
            id,
            {
              key: str(body, 'key') ?? '',
              mimeType: str(body, 'mimeType') ?? '',
              title: str(body, 'title') ?? '',
              body: str(body, 'body'),
            },
          ),
        )
      }
      default:
        return notFound()
    }
  },
  { body: 'optional' },
)
