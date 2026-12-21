import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { listFirmClients } from '../../../../../../domain/reads/firm-tabs'

export const dynamic = 'force-dynamic'

/** BO-51 « Clients »: the firm's holders (staff). */
export const GET = route(async ({ params, rights }) =>
  answer(await listFirmClients(database(), rights, params.id as string)),
)
