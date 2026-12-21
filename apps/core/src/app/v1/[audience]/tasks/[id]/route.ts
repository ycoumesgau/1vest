import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { contactTask } from '../../../../../domain/assisted/reads'

export const dynamic = 'force-dynamic'

/** BO-26 « Demande de contact », open or closed: the middle office's task and its request. */
export const GET = route(async ({ rights, params }) =>
  answer(await contactTask(database(), rights, params.id as string, process.env.DEMO_MAILBOX)),
)
