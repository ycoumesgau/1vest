import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { keepWithoutFirm } from '../../../../../domain/remuneration/attributions'

export const dynamic = 'force-dynamic'

/** BO-85 « Sans cabinet »: `{ operationId }` or `{ holderId, shareClassId, fromFirmId }`, `reason`. */
export const POST = route(
  async ({ body, writer }) =>
    answer(
      await keepWithoutFirm(database(), writer(), {
        operationId: body.operationId,
        holderId: body.holderId,
        shareClassId: body.shareClassId,
        fromFirmId: body.fromFirmId,
        reason: body.reason,
      }),
    ),
  { body: true },
)
