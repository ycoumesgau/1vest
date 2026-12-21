import { database } from '../../../../../api/context'
import { answer, obj, route, str } from '../../../../../api/domain'
import { assignReferents, type Referents } from '../../../../../domain/firm/service'

export const dynamic = 'force-dynamic'

/** PAR-60 « Choisir son conseiller » `{ referents: { holderId: adviserId } }`. */
export const POST = route(
  async ({ body, writer }) =>
    answer(
      await assignReferents(database(), writer(), {
        firmId: str(body, 'firmId') ?? null,
        referents: (obj(body, 'referents') ?? {}) as Referents,
      }),
    ),
  { body: true },
)
