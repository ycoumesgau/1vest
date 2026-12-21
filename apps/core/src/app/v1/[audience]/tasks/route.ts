import { database } from '../../../../api/context'
import { answer, route } from '../../../../api/domain'
import { listTasks } from '../../../../domain/reads'

export const dynamic = 'force-dynamic'

/** The back office's work queue: the open tasks of the session's roles. */
export const GET = route(async ({ rights }) => answer(await listTasks(database(), rights)))
