import { database, invitationConfig } from '../../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../../api/domain'
import { fileOf } from '../../../../../../../../../api/file-of'
import { resendTaxInvitation } from '../../../../../../../../../domain/institutional/entity-tax'

export const dynamic = 'force-dynamic'

/** INV-65 « Renvoyer l'invitation » once the signer's invitation has expired (#1152, 3b). */
export const POST = route(async ({ params, path, writer }) =>
  answer(
    await resendTaxInvitation(database(), writer(), fileOf({ params, path }), invitationConfig()),
  ),
)
