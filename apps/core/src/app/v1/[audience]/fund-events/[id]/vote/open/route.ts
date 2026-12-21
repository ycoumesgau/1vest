import { database } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { openVote } from '../../../../../../../domain/votes/backoffice'

export const dynamic = 'force-dynamic'

/**
 * BO-82 « Ouvrir le vote »: `opensOn` (`YYYY-MM-DD`, Paris) and `closesAt` (an instant, at the
 * latest on the assembly's day). Refused with no resolution or no committed holder.
 */
export const POST = route(
  async ({ body, params, writer }) =>
    answer(
      await openVote(database(), writer(), params.id as string, {
        opensOn: body.opensOn,
        closesAt: body.closesAt,
      }),
    ),
  { body: true },
)
