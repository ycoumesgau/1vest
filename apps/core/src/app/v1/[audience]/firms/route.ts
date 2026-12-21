import { database } from '../../../../api/context'
import { answer, route } from '../../../../api/domain'
import { listStaffFirms } from '../../../../domain/reads/firms'

export const dynamic = 'force-dynamic'

/** BO-50 « Cabinets »: the partner firms, their clients, assets and agreement (staff). */
export const GET = route(async ({ rights }) => answer(await listStaffFirms(database(), rights)))
