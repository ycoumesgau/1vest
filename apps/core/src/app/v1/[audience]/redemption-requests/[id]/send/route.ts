import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { sendRedemptionDraft } from '../../../../../../domain/redemptions/service'

export const dynamic = 'force-dynamic'

/** PAR-21 « Envoyer à la cliente »: the draft waits for her confirmation, with its reference. */
export const POST = route(async ({ params, writer }) =>
  answer(await sendRedemptionDraft(database(), writer(), params.id as string)),
)
