import { database } from '../../../../api/context'
import { answer, route } from '../../../../api/domain'
import { listStaffStatements } from '../../../../domain/remuneration/backoffice'

export const dynamic = 'force-dynamic'

/** BO-84 « Rétrocessions »: the last quarter issued, its statements, and the runs before it. */
export const GET = route(async ({ rights }) =>
  answer(await listStaffStatements(database(), rights)),
)
