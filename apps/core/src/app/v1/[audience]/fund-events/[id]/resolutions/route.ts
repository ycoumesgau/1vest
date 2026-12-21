import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { addResolution } from '../../../../../../domain/votes/backoffice'

export const dynamic = 'force-dynamic'

/**
 * BO-82 « Ajouter la résolution »: `title`, `text`, `majority` (`simple`, `two_thirds`,
 * `unanimity`); `rank` puts a removed resolution back at its number (« Rétablir »).
 */
export const POST = route(
  async ({ body, params, writer }) =>
    answer(
      await addResolution(database(), writer(), params.id as string, {
        title: body.title,
        text: body.text,
        majority: body.majority,
        rank: body.rank,
      }),
      201,
    ),
  { body: true },
)
