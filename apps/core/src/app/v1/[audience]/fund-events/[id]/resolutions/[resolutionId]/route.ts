import { database } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { removeResolution, updateResolution } from '../../../../../../../domain/votes/backoffice'

export const dynamic = 'force-dynamic'

/** BO-82 « Modifier » a resolution before the vote opens: `title`, `text`, `majority`. */
export const PATCH = route(
  async ({ body, params, writer }) =>
    answer(
      await updateResolution(
        database(),
        writer(),
        params.id as string,
        params.resolutionId as string,
        {
          title: body.title,
          text: body.text,
          majority: body.majority,
        },
      ),
    ),
  { body: true, ids: ['id', 'resolutionId'] },
)

/** BO-82 « Retirer » a resolution before the vote opens; answers what « Rétablir » puts back. */
export const DELETE = route(
  async ({ params, writer }) =>
    answer(
      await removeResolution(
        database(),
        writer(),
        params.id as string,
        params.resolutionId as string,
      ),
    ),
  { ids: ['id', 'resolutionId'] },
)
