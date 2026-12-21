import { authConfig, database } from '../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../api/domain'
import { signAttestation } from '../../../../../../../../domain/households/attestation'

export const dynamic = 'force-dynamic'

/** PAR-62 « Signer et envoyer à 1vest »: `{ code }`. */
export const POST = route(
  async ({ body, params, writer }) =>
    answer(
      await signAttestation(
        database(),
        writer(),
        Number(params.year),
        body.code,
        authConfig().secret,
      ),
    ),
  { body: true },
)
