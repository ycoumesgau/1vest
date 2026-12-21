import { database } from '../../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../../api/domain'
import { markAttestationRead } from '../../../../../../../../../domain/remuneration/firm-remuneration'

export const dynamic = 'force-dynamic'

/**
 * BO-51 « Marquer comme lue »: the middle office read the attestation's version in force;
 * `version` is the one it read (409 `wrong_status` `corrected` once corrected since).
 */
export const POST = route(
  async ({ params, body, writer }) =>
    answer(
      await markAttestationRead(
        database(),
        writer(),
        params.id as string,
        Number(params.year),
        body ?? {},
      ),
    ),
  { body: true },
)
