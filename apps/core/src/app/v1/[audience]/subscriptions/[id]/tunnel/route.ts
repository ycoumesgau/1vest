import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { getTunnel } from '../../../../../../domain/institutional/tunnel'

export const dynamic = 'force-dynamic'

/** An institutional subscription's five phases, the line « À vous » and the 1vest contact. */
export const GET = route(async ({ rights, params }) =>
  answer(await getTunnel(database(), rights, params.id as string)),
)
