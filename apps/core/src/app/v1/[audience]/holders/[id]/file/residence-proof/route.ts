import { database, invitationConfig } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { joinResidenceProof } from '../../../../../../../domain/files/residence-proof'

export const dynamic = 'force-dynamic'

/**
 * « Rappeler à Albane Ravier de signer », « Joindre le justificatif » (D2 v184 `PAR-26-aide` 19 c,
 * 19 d): `{ documentId, source, receivedOn, fields, marks, read }`, the proof of the new tax
 * residence the adviser checked joins the file, and the holder is reminded to sign when PAR-26's
 * 48 hours allow. Answers `{ joined, sent, nextAt, email? }`.
 */
export const POST = route(
  async ({ body, writer, params }) =>
    answer(
      await joinResidenceProof(database(), writer(), params.id as string, body, invitationConfig()),
    ),
  { body: true },
)
