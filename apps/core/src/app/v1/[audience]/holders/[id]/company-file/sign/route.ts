import { authConfig, database } from '../../../../../../../api/context'
import { answer, documentStorage, route, str } from '../../../../../../../api/domain'
import { screeningProvider } from '../../../../../../../domain/files/live-screening'
import { signCompanyFile } from '../../../../../../../domain/institutional/company-review'

export const dynamic = 'force-dynamic'

/**
 * « Signer pour la société » (D1 (suite) v64 3), « Confirmer avec un code » (5 b): the code or
 * Face ID, and the box checked (`confirmed`).
 */
export const POST = route(
  async ({ body, params, rights, writer }) => {
    const b = (body ?? {}) as Record<string, unknown>
    const db = database()
    return answer(
      await signCompanyFile(
        db,
        writer(),
        documentStorage(),
        params.id as string,
        {
          method: b.method === 'face_id' ? 'face_id' : 'email_code',
          code: b.code,
          deviceId: str(b, 'deviceId'),
          challenge: b.challenge,
          proof: b.proof,
          confirmed: b.confirmed,
        },
        authConfig().secret,
        screeningProvider(db, rights.userId),
      ),
    )
  },
  { body: true },
)
