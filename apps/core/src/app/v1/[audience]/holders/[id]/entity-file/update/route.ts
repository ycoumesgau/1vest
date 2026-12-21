import { database } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import {
  getEntityUpdate,
  openEntityUpdate,
} from '../../../../../../../domain/institutional/entity-update-service'

export const dynamic = 'force-dynamic'

/** INV-71: the cards of the entity's open update (409 when it is not open). */
export const GET = route(async ({ rights, params }) =>
  answer(await getEntityUpdate(database(), rights, params.id as string)),
)

/** INV-71 « Mettre à jour »: the team opens the update of the entity's approved file. */
export const POST = route(async ({ params, writer }) =>
  answer(await openEntityUpdate(database(), writer(), params.id as string)),
)
