import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { holdAssembly } from '../../../../../../domain/events/service'

export const dynamic = 'force-dynamic'

/** BO-82 « Marquer comme tenue »: an assembly held. */
export const POST = route(async ({ params, writer }) =>
  answer(await holdAssembly(database(), writer(), params.id as string)),
)
