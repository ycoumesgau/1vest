import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { getStaffStatement } from '../../../../../domain/remuneration/backoffice'

export const dynamic = 'force-dynamic'

/** BO-84 « Un relevé et ses lignes »: a statement, with what can hold its payment. */
export const GET = route(async ({ rights, params }) =>
  answer(await getStaffStatement(database(), rights, params.id as string)),
)
