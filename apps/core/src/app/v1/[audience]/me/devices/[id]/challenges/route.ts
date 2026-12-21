import { authConfig, database } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { requestRedemptionChallenge } from '../../../../../../../domain/redemptions/service'
import { type ChallengeInput, requestChallenge } from '../../../../../../../domain/signing/face-id'

export const dynamic = 'force-dynamic'

/**
 * #393: a Face ID challenge for one act, `{ purpose: 'sign' | 'mandate', subscriptionId }` or
 * `{ purpose: 'file', investorFileId }`, or a redemption (#439) `{ purpose: 'redemption',
 * holderId, requestId }` for the request her adviser prepared, `{ purpose: 'redemption', holderId,
 * shareClassId, kind, … }` for her own as the code's, asked for the calling session's own device. 201
 * `{ challenge, message, expiresAt }`: after Face ID the shell answers
 * `proof = HMAC-SHA256(secret, message)` in base64url, sent with the act as
 * `{ method: 'face_id', deviceId, challenge, proof }`. 404 for another device, or an order or
 * file the caller does not read; 400 `deviceId: face_id_off` without Face ID or its secret.
 */
export const POST = route(
  async ({ params, body, writer }) => {
    const input = body as ChallengeInput
    const asked =
      input?.purpose === 'redemption'
        ? await requestRedemptionChallenge(
            database(),
            writer(),
            params.id as string,
            body as Parameters<typeof requestRedemptionChallenge>[3],
            authConfig().secret,
          )
        : await requestChallenge(
            database(),
            writer(),
            params.id as string,
            input,
            authConfig().secret,
          )
    return asked.ok
      ? answer(
          {
            ok: true,
            value: {
              challenge: asked.value.challenge,
              message: asked.value.message,
              expiresAt: asked.value.expiresAt.toISOString(),
            },
          },
          201,
        )
      : answer(asked)
  },
  { body: true },
)
