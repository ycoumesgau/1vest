import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { getStatement } from '../../../../../../domain/remuneration/service'

export const dynamic = 'force-dynamic'

/** PAR-53 « Relevé de rétrocessions »: a statement of the session's firm, for its head. */
export const GET = route(async ({ rights, params }) =>
  answer(await getStatement(database(), rights, params.id as string)),
)
