import { database } from '../../../../../api/context'
import { answer, page, route } from '../../../../../api/domain'
import { listPaymentsToSend } from '../../../../../domain/events/reads'

export const dynamic = 'force-dynamic'

/**
 * BO-80 « Paiements à envoyer » (`?status=expected`, default) or the payments sent (`sent`),
 * a distribution's, a statement's, a refund's and a redemption's
 * (`?object=distribution|retro_statement|refund|redemption`, all by default),
 * paged (`?cursor=…&limit=…`).
 */
export const GET = route(async ({ rights, query }) =>
  answer(
    await listPaymentsToSend(database(), rights, {
      ...page(query),
      status: query.get('status'),
      object: query.get('object'),
    }),
  ),
)
