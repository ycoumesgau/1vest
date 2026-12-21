import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { getRedemptionRequest } from '../../../../../domain/redemptions/reads'
import { updateRedemptionDraft } from '../../../../../domain/redemptions/service'

export const dynamic = 'force-dynamic'

/** INV-26, PAR-21's states, BO-83's line: the request with its position, estimate and dates. */
export const GET = route(async ({ rights, params }) =>
  answer(await getRedemptionRequest(database(), rights, params.id as string)),
)

/**
 * PAR-21 « Enregistré à 11:02 »: the firm's draft as entered, `{ shareClassId, kind: 'all' |
 * 'units' | 'amount', unitsScaled?, amount? }` (units in the class's smallest fraction, cents).
 */
export const PATCH = route(
  async ({ params, body, writer }) =>
    answer(
      await updateRedemptionDraft(database(), writer(), params.id as string, {
        shareClassId: body.shareClassId,
        kind: body.kind,
        unitsScaled: body.unitsScaled,
        amount: body.amount,
      }),
    ),
  { body: true },
)
