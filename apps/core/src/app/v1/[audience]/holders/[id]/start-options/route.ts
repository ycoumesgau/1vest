import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { startOptions } from '../../../../../../domain/subscriptions/start-options'

export const dynamic = 'force-dynamic'

/**
 * PAR-31 step 1, INV-30 (#897): the classes the session may start for this holder, each with the
 * reason `createDraft` would refuse it, and whether the holder's file restricts new operations.
 */
export const GET = route(async ({ rights, params }) =>
  answer(await startOptions(database(), rights, params.id as string)),
)
