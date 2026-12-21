import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { getAttestation, saveAttestation } from '../../../../../../domain/households/attestation'

export const dynamic = 'force-dynamic'

/** PAR-62 « Attestation annuelle »: its households, their reviews and the head's draft. */
export const GET = route(async ({ params, writer }) =>
  answer(await getAttestation(database(), writer(), Number(params.year))),
)

/**
 * PAR-62 « Continuer », « Retour », step 2's services, a correction's « Modifier la raison »:
 * `{ step?, services?, reason? }`.
 */
export const PATCH = route(
  async ({ body, params, writer }) =>
    answer(
      await saveAttestation(database(), writer(), Number(params.year), {
        step: body.step,
        services: body.services,
        reason: body.reason,
      }),
    ),
  { body: true },
)
