import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { getStaffFirm } from '../../../../../domain/reads/firms'

export const dynamic = 'force-dynamic'

/** BO-51, the firm's record: its head, its agreement's versions and its rates (staff). */
export const GET = route(async ({ params, rights }) =>
  answer(await getStaffFirm(database(), rights, params.id as string)),
)
