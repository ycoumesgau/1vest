import { database } from '../../../../../api/context'
import { answer, documentStorage, route, storageUnavailable } from '../../../../../api/domain'
import { changeAttribution } from '../../../../../domain/remuneration/attributions'

export const dynamic = 'force-dynamic'

/**
 * BO-85 « Enregistrer le changement »: `{ holderId, shareClassId, fromFirmId?, operationId?,
 * firmId (null: « Sans cabinet »), effectiveOn, reason, key, mimeType, title?, instructionOn? }`.
 */
export const POST = route(
  async ({ body, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    return answer(
      await changeAttribution(database(), writer(), storage, {
        holderId: body.holderId,
        shareClassId: body.shareClassId,
        fromFirmId: body.fromFirmId,
        operationId: body.operationId,
        firmId: body.firmId,
        effectiveOn: body.effectiveOn,
        reason: body.reason,
        key: body.key,
        mimeType: body.mimeType,
        title: body.title,
        instructionOn: body.instructionOn,
      }),
      201,
    )
  },
  { body: true },
)
