import { database } from '../../../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../../../api/domain'
import { startEntityEdit } from '../../../../../../../../../../domain/institutional/entity-update-service'

export const dynamic = 'force-dynamic'

/** INV-71 « Modifier », « Fournir » or « Reprendre »: the change of a card opens ((suite) v61 4). */
export const POST = route(async ({ params, writer }) =>
  answer(
    await startEntityEdit(database(), writer(), params.id as string, params.section as string),
  ),
)
