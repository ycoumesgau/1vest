import { authConfig, database } from '../../../../../../api/context'
import { answer, route, str } from '../../../../../../api/domain'
import { confirmRedemption } from '../../../../../../domain/redemptions/service'

export const dynamic = 'force-dynamic'

/**
 * INV-26 « Confirmer la demande »: `{ code }`, the code sent for the request her adviser prepared
 * (#563), or in the app `{ method: 'face_id', deviceId, challenge, proof }` (#439).
 */
export const POST = route(
  async ({ body, params, writer }) =>
    answer(
      await confirmRedemption(
        database(),
        writer(),
        params.id as string,
        {
          method: str(body, 'method') === 'face_id' ? 'face_id' : 'email_code',
          code: body.code,
          deviceId: str(body, 'deviceId'),
          challenge: body.challenge,
          proof: body.proof,
        },
        authConfig().secret,
      ),
    ),
  { body: true },
)
