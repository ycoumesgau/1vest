import { database } from '../../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../../api/domain'
import { fileOf } from '../../../../../../../../../api/file-of'
import { getEntityPeople } from '../../../../../../../../../domain/institutional/entity-people'
import { reportPersonError } from '../../../../../../../../../domain/institutional/person-reports'

export const dynamic = 'force-dynamic'

/** « Signaler une erreur » on a person's card (#1095): `{ info, field?, text }`, the cards back. */
export const POST = route(
  async ({ body, params, path, writer }) => {
    const w = writer()
    const done = await reportPersonError(
      database(),
      w,
      fileOf({ params, path }),
      params.personId,
      (body as Record<string, unknown> | null) ?? {},
    )
    return answer(
      done.ok ? await getEntityPeople(database(), w.rights, fileOf({ params, path }), w.now) : done,
    )
  },
  { body: true, ids: ['id', 'personId'] },
)
