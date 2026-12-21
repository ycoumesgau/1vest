import { database } from '../../../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../../../api/domain'
import { saveEntityEdit } from '../../../../../../../../../../domain/institutional/entity-update-service'

export const dynamic = 'force-dynamic'

/** INV-71 « Enregistrer »: the change of a card ends, the card « Modifié » ((suite) v61 4 d). */
export const POST = route(async ({ params, writer }) =>
  answer(await saveEntityEdit(database(), writer(), params.id as string, params.section as string)),
)
