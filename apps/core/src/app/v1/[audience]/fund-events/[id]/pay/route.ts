import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { payDistribution } from '../../../../../../domain/events/service'

export const dynamic = 'force-dynamic'

/** BO-82 « Payer la distribution »: every payment still to send is sent (simulated). */
export const POST = route(async ({ params, writer }) =>
  answer(await payDistribution(database(), writer(), params.id as string)),
)
