import { database, invitationConfig } from '../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../api/domain'
import { fileOf } from '../../../../../../../../api/file-of'
import { sendTaxForm } from '../../../../../../../../domain/institutional/entity-tax'

export const dynamic = 'force-dynamic'

/**
 * INV-65 « Envoyer à … pour signature », or « Inviter … et envoyer pour signature » with the
 * address typed for a legal representative who has no access yet (#1152).
 */
export const POST = route(
  async ({ body, params, path, writer }) =>
    answer(
      await sendTaxForm(database(), writer(), fileOf({ params, path }), true, {
        email: (body as Record<string, unknown> | null)?.email,
        config: invitationConfig(),
      }),
    ),
  { body: true },
)

/** INV-65 « Annuler l'envoi ». */
export const DELETE = route(async ({ params, path, writer }) =>
  answer(await sendTaxForm(database(), writer(), fileOf({ params, path }), false)),
)
