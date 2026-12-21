import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { readVote } from '../../../../../../domain/votes/backoffice'

export const dynamic = 'force-dynamic'

/**
 * BO-82, an assembly's vote: its resolutions, who votes and who voted (never a choice before the
 * close), the weighted result once closed.
 */
export const GET = route(async ({ rights, params }) =>
  answer(await readVote(database(), rights, { eventId: params.id as string })),
)
