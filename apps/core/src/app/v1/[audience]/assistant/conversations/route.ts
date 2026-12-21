import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { listConversations, openConversation } from '../../../../../domain/assistant/conversations'

export const dynamic = 'force-dynamic'

/** INV-90 « Vos conversations », PAR-70, BO-95: the session's user's conversations with Claire. */
export const GET = route(async ({ rights }) => answer(await listConversations(database(), rights)))

/** A new conversation, with where it was opened: `{ context?: { screen, … }, channel? }`. */
export const POST = route(
  async ({ rights, body }) =>
    answer(
      await openConversation(database(), rights, { context: body.context, channel: body.channel }),
      201,
    ),
  { body: true },
)
