import { database } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { fileOf } from '../../../../../../../api/file-of'
import {
  getEntityIdentity,
  saveEntityIdentity,
} from '../../../../../../../domain/institutional/entity-identity'

export const dynamic = 'force-dynamic'

/** INV-62 « Identité de l'entité »: the register's facts, the answers, the proposal, the pieces. */
export const GET = route(async ({ rights, params, path }) =>
  answer(await getEntityIdentity(database(), rights, fileOf({ params, path }))),
)

/** INV-62: the answers saved as typed (`{ answers }`, whole); the register's facts never change. */
export const PUT = route(
  async ({ body, params, path, writer }) =>
    answer(
      await saveEntityIdentity(
        database(),
        writer(),
        fileOf({ params, path }),
        (body as Record<string, unknown> | null)?.answers,
      ),
    ),
  { body: true },
)
