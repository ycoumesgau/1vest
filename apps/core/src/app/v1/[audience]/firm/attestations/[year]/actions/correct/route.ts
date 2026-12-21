import { database } from '../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../api/domain'
import { correctAttestation } from '../../../../../../../../domain/households/attestation'

export const dynamic = 'force-dynamic'

/** PAR-60 « Corriger », then « Préparer la version 2 »: `{ reason }` (D2 v148 `PAR-62-suite`). */
export const POST = route(
  async ({ body, params, writer }) =>
    answer(
      await correctAttestation(database(), writer(), Number(params.year), { reason: body.reason }),
    ),
  { body: true },
)
