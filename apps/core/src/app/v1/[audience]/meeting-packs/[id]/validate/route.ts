import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { validatePack } from '../../../../../../domain/meeting-packs/service'

export const dynamic = 'force-dynamic'

/** « J'ai relu ce document » (PAR-71, rule 4): `{ validated, version }`, the version read (409 `changed`). */
export const POST = route(
  async ({ body, writer, params }) =>
    answer(
      await validatePack(database(), writer(), params.id as string, {
        validated: body.validated,
        version: body.version,
      }),
    ),
  { body: true },
)
