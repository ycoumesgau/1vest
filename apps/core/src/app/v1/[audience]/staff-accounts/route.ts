import { database } from '../../../../api/context'
import { answer, route } from '../../../../api/domain'
import { listStaffAccounts } from '../../../../domain/staff/accounts'

export const dynamic = 'force-dynamic'

/** BO-90 « Utilisateurs et rôles »: the staff accounts, their roles and last sign-in (admin). */
export const GET = route(async ({ rights }) => answer(await listStaffAccounts(database(), rights)))
