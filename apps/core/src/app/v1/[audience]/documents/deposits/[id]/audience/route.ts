import { database } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { depositAudience } from '../../../../../../../domain/documents/deposits'

export const dynamic = 'force-dynamic'

/** « Qui verra quoi »: `{ files: [{ id, audience }] }`, each accepted file counted. */
export const GET = route(async ({ rights, params }) =>
  answer(await depositAudience(database(), rights, params.id as string)),
)
