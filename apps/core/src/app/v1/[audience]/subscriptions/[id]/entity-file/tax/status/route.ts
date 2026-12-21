import { database } from '../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../api/domain'
import { fileOf } from '../../../../../../../../api/file-of'
import { confirmTaxStatus } from '../../../../../../../../domain/institutional/entity-tax'

export const dynamic = 'force-dynamic'

/** INV-65 « Confirmer ce statut ». */
export const POST = route(async ({ params, path, writer }) =>
  answer(await confirmTaxStatus(database(), writer(), fileOf({ params, path }), true)),
)

/** INV-65 « Modifier les réponses »: the status proposed again. */
export const DELETE = route(async ({ params, path, writer }) =>
  answer(await confirmTaxStatus(database(), writer(), fileOf({ params, path }), false)),
)
