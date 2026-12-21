import { authConfig, database } from '../../../../../../../../../api/context'
import { answer, documentStorage, route, str } from '../../../../../../../../../api/domain'
import { fileOf } from '../../../../../../../../../api/file-of'
import { signTaxForm } from '../../../../../../../../../domain/institutional/entity-tax'

export const dynamic = 'force-dynamic'

/** INV-65: the legal representative signs the form, by her code or Face ID. */
export const POST = route(
  async ({ body, params, path, writer }) => {
    const b = (body ?? {}) as Record<string, unknown>
    return answer(
      await signTaxForm(
        database(),
        writer(),
        documentStorage(),
        fileOf({ params, path }),
        {
          method: b.method === 'face_id' ? 'face_id' : 'email_code',
          code: b.code,
          deviceId: str(b, 'deviceId'),
          challenge: b.challenge,
          proof: b.proof,
        },
        authConfig().secret,
      ),
    )
  },
  { body: true },
)
