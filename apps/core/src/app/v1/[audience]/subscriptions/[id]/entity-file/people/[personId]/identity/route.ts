import { database } from '../../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../../api/domain'
import { fileOf } from '../../../../../../../../../api/file-of'
import { savePersonIdentity } from '../../../../../../../../../domain/institutional/entity-people'

export const dynamic = 'force-dynamic'

/** A person's reading accepted, written on their card ((suite) v29 point 11 d). */
export const POST = route(
  async ({ body, params, path, writer }) =>
    answer(
      await savePersonIdentity(
        database(),
        writer(),
        fileOf({ params, path }),
        params.personId,
        body,
      ),
    ),
  { body: true, ids: ['id', 'personId'] },
)
