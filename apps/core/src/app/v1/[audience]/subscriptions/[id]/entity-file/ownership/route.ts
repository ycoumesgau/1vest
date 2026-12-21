import { database } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { fileOf } from '../../../../../../../api/file-of'
import {
  addOwnershipLink,
  getEntityOwnership,
} from '../../../../../../../domain/institutional/entity-ownership'

export const dynamic = 'force-dynamic'

/** INV-63 « Détention et contrôle »: the entity's graph as its team reads it. */
export const GET = route(async ({ rights, params, path }) =>
  answer(await getEntityOwnership(database(), rights, fileOf({ params, path }))),
)

/** « Ajouter au graphe » (D1 v269 `DetentionAjout`, (suite) v30 8 to 10): a link declared. */
export const POST = route(
  async ({ body, params, path, writer }) =>
    answer(await addOwnershipLink(database(), writer(), fileOf({ params, path }), body)),
  { body: true, ids: ['id'] },
)
