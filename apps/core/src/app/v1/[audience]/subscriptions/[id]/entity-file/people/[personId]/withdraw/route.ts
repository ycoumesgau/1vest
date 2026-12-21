import { database } from '../../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../../api/domain'
import { fileOf } from '../../../../../../../../../api/file-of'
import { withdrawPersonPiece } from '../../../../../../../../../domain/institutional/entity-people'

export const dynamic = 'force-dynamic'

/** « Retirer » a file given for a person and not yet written on their card. */
export const POST = route(
  async ({ body, params, path, writer }) =>
    answer(
      await withdrawPersonPiece(database(), writer(), fileOf({ params, path }), params.personId, {
        documentId: body.documentId,
      }),
    ),
  { body: true, ids: ['id', 'personId'] },
)
