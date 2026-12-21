import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { listFirmIssued } from '../../../../../../domain/reads/firm-tabs'

export const dynamic = 'force-dynamic'

/** BO-51 « Souscriptions », « Parts émises »: the firm's orders whose units are issued (staff). */
export const GET = route(async ({ params, rights }) =>
  answer(await listFirmIssued(database(), rights, params.id as string)),
)
