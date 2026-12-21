import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { unpinView } from '../../../../../../domain/assistant/pins'

export const dynamic = 'force-dynamic'

/** « Retirer de l'accueil » (#447): the user unpins one of her views. */
export const DELETE = route(async ({ rights, params }) =>
  answer(await unpinView(database(), rights, params.id as string)),
)
