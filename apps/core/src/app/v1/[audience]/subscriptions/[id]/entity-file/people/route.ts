import { database } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { fileOf } from '../../../../../../../api/file-of'
import { getEntityPeople } from '../../../../../../../domain/institutional/entity-people'
import { addPerson } from '../../../../../../../domain/institutional/entity-person-add'

export const dynamic = 'force-dynamic'

/** INV-64 « Personnes »: one card per person of the entity, and its signature rule. */
export const GET = route(async ({ rights, params, path }) =>
  answer(await getEntityPeople(database(), rights, fileOf({ params, path }))),
)

/** « Ajouter une personne », « Enregistrer la fiche » ((suite) v31 point 9): the new card saved. */
export const POST = route(
  async ({ body, params, path, writer }) =>
    answer(await addPerson(database(), writer(), fileOf({ params, path }), body)),
  { body: true, ids: ['id'] },
)
