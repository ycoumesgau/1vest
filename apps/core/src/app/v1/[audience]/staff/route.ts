import { database } from '../../../../api/context'
import { answer, route } from '../../../../api/domain'
import { listStaff } from '../../../../domain/work/tasks'

export const dynamic = 'force-dynamic'

/** `?role=`: the members of one of the session's staff teams, to give a task to (BO-10). */
export const GET = route(async ({ rights, query }) =>
  answer(await listStaff(database(), rights, query.get('role'))),
)
