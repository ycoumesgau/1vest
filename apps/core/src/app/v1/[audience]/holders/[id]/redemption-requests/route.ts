import { authConfig, database } from '../../../../../../api/context'
import { answer, route, str } from '../../../../../../api/domain'
import { listRedemptionRequests } from '../../../../../../domain/reads/redemptions'
import { askRedemption, prepareRedemption } from '../../../../../../domain/redemptions/service'

export const dynamic = 'force-dynamic'

/** INV-23 « Demandes de rachat »: the holder's redemption requests, newest first, by cursor. */
export const GET = route(async ({ rights, params, query }) =>
  answer(
    await listRedemptionRequests(database(), rights, params.id as string, {
      cursor: query.get('cursor'),
      limit: Number(query.get('limit')) || null,
    }),
  ),
)

/**
 * PAR-21 « Préparer un rachat »: the firm's draft for its client, `{ shareClassId, kind: 'all' |
 * 'units' | 'amount', unitsScaled?, amount? }`, on the units it advised (#262). INV-26: her own
 * request, the same fields and `{ code }`, the code sent for that very request (#563), or in the
 * app `{ method: 'face_id', deviceId, challenge, proof }`, the proof over that very act (#439).
 */
export const POST = route(
  async ({ rights, params, body, writer }) => {
    const ask = {
      shareClassId: body.shareClassId,
      kind: body.kind,
      unitsScaled: body.unitsScaled,
      amount: body.amount,
    }
    const holderId = params.id as string
    return answer(
      rights.audience === 'investor'
        ? await askRedemption(
            database(),
            writer(),
            holderId,
            ask,
            {
              method: str(body, 'method') === 'face_id' ? 'face_id' : 'email_code',
              code: body.code,
              deviceId: str(body, 'deviceId'),
              challenge: body.challenge,
              proof: body.proof,
            },
            authConfig().secret,
          )
        : await prepareRedemption(database(), writer(), holderId, ask),
      201,
    )
  },
  { body: true },
)
