import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { readDraft } from '../../../../../../domain/assistant/proposals'

export const dynamic = 'force-dynamic'

/** BO-24: a draft request the copilot wrote for the session's user (BO-46). */
export const GET = route(async ({ rights, params }) =>
  answer(await readDraft(database(), rights, params.id as string)),
)
