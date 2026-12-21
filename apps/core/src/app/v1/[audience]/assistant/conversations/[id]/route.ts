import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import {
  deleteConversation,
  readConversation,
} from '../../../../../../domain/assistant/conversations'

export const dynamic = 'force-dynamic'

/** One conversation of the session's user, with its messages as the AI SDK's UI messages. */
export const GET = route(async ({ rights, params }) =>
  answer(await readConversation(database(), rights, params.id as string)),
)

/** INV-90: the user deletes a conversation, messages and all. */
export const DELETE = route(async ({ rights, params }) =>
  answer(await deleteConversation(database(), rights, params.id as string)),
)
