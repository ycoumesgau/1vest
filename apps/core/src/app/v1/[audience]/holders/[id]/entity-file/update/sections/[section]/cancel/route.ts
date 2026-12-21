import { database } from '../../../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../../../api/domain'
import { cancelEntityEdit } from '../../../../../../../../../../domain/institutional/entity-update-service'

export const dynamic = 'force-dynamic'

/** INV-71 « Annuler la modification »: the card's section back as the change found it ((suite) v61 4 f). */
export const POST = route(async ({ params, writer }) =>
  answer(
    await cancelEntityEdit(database(), writer(), params.id as string, params.section as string),
  ),
)
