import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { getFirmRemuneration } from '../../../../../../domain/remuneration/firm-remuneration'

export const dynamic = 'force-dynamic'

/** BO-51 « Rémunération »: statements, attestation, billing account (retrocession staff). */
export const GET = route(async ({ params, writer, rights }) =>
  answer(await getFirmRemuneration(database(), rights, params.id as string, writer().now)),
)
