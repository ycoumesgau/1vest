import { authConfig, database } from '../../../../../../api/context'
import { answer, route, shown } from '../../../../../../api/domain'
import { requestRedemptionCode } from '../../../../../../domain/redemptions/service'

export const dynamic = 'force-dynamic'

/**
 * INV-26 « Recevoir le code par e-mail » (#563): the code that confirms a redemption, sealed for
 * one act, `{ requestId }` (the request her adviser prepared) or her own request as she fills it
 * in, `{ shareClassId, kind, unitsScaled?, amount? }`. Answers the masked address and the end of
 * validity, never the code.
 */
export const POST = route(
  async ({ body, params, writer }) =>
    answer(
      shown(
        await requestRedemptionCode(
          database(),
          writer(),
          params.id as string,
          {
            requestId: body.requestId,
            shareClassId: body.shareClassId,
            kind: body.kind,
            unitsScaled: body.unitsScaled,
            amount: body.amount,
          },
          authConfig().secret,
        ),
        ({ to, expiresAt }) => ({ to, expiresAt }),
      ),
      201,
    ),
  { body: true },
)
