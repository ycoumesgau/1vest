import { database } from '../../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../../api/domain'
import { fileOf } from '../../../../../../../../../api/file-of'
import { removePerson } from '../../../../../../../../../domain/institutional/entity-person-add'

export const dynamic = 'force-dynamic'

/** « Retirer cette personne »: a card the team added taken off the file. */
export const POST = route(
  async ({ params, path, writer }) =>
    answer(await removePerson(database(), writer(), fileOf({ params, path }), params.personId)),
  { body: 'optional', ids: ['id', 'personId'] },
)
