import { database } from '../../../../../../../../api/context'
import { answer, obj, route, str } from '../../../../../../../../api/domain'
import { type Referents, removeMember } from '../../../../../../../../domain/firm/service'

export const dynamic = 'force-dynamic'

/** PAR-60 « Retirer du cabinet » `{ referents: { holderId: adviserId } }`. */
export const POST = route(
  async ({ params, body, writer }) =>
    answer(
      await removeMember(database(), writer(), {
        firmId: str(body, 'firmId') ?? null,
        userId: params.id as string,
        referents: (obj(body, 'referents') ?? {}) as Referents,
      }),
    ),
  { body: true },
)
