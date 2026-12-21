import { database, invitationConfig } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { remindFileReview } from '../../../../../../../domain/files/remind'

export const dynamic = 'force-dynamic'

/**
 * « Relancer Olivier Santerre » (D2 v148 PAR-21-foyer, « Ce qui est attendu »): an adviser
 * reminds the signatory of a holder whose file's review is due; a client never signed in gets
 * their invitation again (D2 v173 `PAR-26-suite`).
 */
export const POST = route(async ({ writer, params }) =>
  answer(await remindFileReview(database(), writer(), params.id as string, invitationConfig())),
)
