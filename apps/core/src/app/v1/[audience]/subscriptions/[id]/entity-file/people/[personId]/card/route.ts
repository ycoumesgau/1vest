import { database } from '../../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../../api/domain'
import { fileOf } from '../../../../../../../../../api/file-of'
import { savePersonCard } from '../../../../../../../../../domain/institutional/entity-people'

export const dynamic = 'force-dynamic'

/** What the team types on a card, « Modifier » and « Compléter la fiche » ((suite) v31 point 10). */
export const POST = route(
  async ({ body, params, path, writer }) =>
    answer(
      await savePersonCard(database(), writer(), fileOf({ params, path }), params.personId, body),
    ),
  { body: true, ids: ['id', 'personId'] },
)
