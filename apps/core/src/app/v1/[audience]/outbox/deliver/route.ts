import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { runDelivery } from '../../../../../domain/outbox/log'
import { deliver } from '../../../../../email'

export const dynamic = 'force-dynamic'

/** Delivers the pending messages now, as the scheduler does (an administrator's right). */
export const POST = route(async ({ rights }) =>
  answer(await runDelivery(database(), rights, deliver())),
)
