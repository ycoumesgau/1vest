import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { changeStaffRoles } from '../../../../../../domain/staff/roles'

export const dynamic = 'force-dynamic'

/** BO-90 « Modifier »: an account's roles, `{ roles, secondApproval, reason }` (#675). */
export const PUT = route(
  async ({ body, params, writer }) =>
    answer(await changeStaffRoles(database(), writer(), params.id as string, body)),
  { body: true },
)
