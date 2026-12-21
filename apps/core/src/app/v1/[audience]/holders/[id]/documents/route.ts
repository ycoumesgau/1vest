import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { listDocuments } from '../../../../../../domain/reads'

export const dynamic = 'force-dynamic'

/** The holder's documents the session may read, each checked. */
export const GET = route(async ({ rights, params }) =>
  answer(await listDocuments(database(), rights, params.id as string)),
)
