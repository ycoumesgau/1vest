import { database } from '../../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../../api/domain'
import { fileOf } from '../../../../../../../../../api/file-of'
import { withdrawNewPersonPiece } from '../../../../../../../../../domain/institutional/entity-person-add'

export const dynamic = 'force-dynamic'

/** The piece dropped on the new card taken back before the card is saved. */
export const POST = route(
  async ({ body, params, path, writer }) =>
    answer(
      await withdrawNewPersonPiece(database(), writer(), fileOf({ params, path }), {
        documentId: body.documentId,
      }),
    ),
  { body: true, ids: ['id'] },
)
