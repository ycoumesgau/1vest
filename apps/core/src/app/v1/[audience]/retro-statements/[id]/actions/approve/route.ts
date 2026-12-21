import { database } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { approveStatement } from '../../../../../../../domain/remuneration/backoffice'

export const dynamic = 'force-dynamic'

/** BO-84 « Approuver »: one approval, or the second above the threshold. */
export const POST = route(async ({ params, writer }) =>
  answer(await approveStatement(database(), writer(), params.id as string)),
)
