import { database } from '../../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../../api/domain'
import { fileOf } from '../../../../../../../../../api/file-of'
import { restorePerson } from '../../../../../../../../../domain/institutional/entity-person-add'

export const dynamic = 'force-dynamic'

/** « Annuler » after « Retirer cette personne »: the card put back as it was. */
export const POST = route(
  async ({ params, path, writer }) =>
    answer(await restorePerson(database(), writer(), fileOf({ params, path }), params.personId)),
  { body: 'optional', ids: ['id', 'personId'] },
)
