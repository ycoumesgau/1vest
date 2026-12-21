import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { listFirmAdvisers } from '../../../../../../domain/reads/firm-tabs'

export const dynamic = 'force-dynamic'

/** BO-51 « Conseillers »: the firm's active members (staff). */
export const GET = route(async ({ params, rights }) =>
  answer(await listFirmAdvisers(database(), rights, params.id as string, process.env.DEMO_MAILBOX)),
)
