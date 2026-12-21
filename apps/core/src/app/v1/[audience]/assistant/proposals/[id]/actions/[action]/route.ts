import { database } from '../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../api/domain'
import { notFound } from '../../../../../../../../api/handler'
import { decideDraft } from '../../../../../../../../domain/assistant/proposals'

export const dynamic = 'force-dynamic'

/** BO-46 and BO-24: the user takes the copilot's draft up (`accept`) or dismisses it (`dismiss`). */
export const POST = route(async ({ rights, params }) => {
  const action = params.action === 'accept' || params.action === 'dismiss' ? params.action : null
  if (!action) return notFound()
  return answer(await decideDraft(database(), rights, params.id as string, action))
})
