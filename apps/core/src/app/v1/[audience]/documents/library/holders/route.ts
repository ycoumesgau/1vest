import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { libraryHolders } from '../../../../../../domain/documents/library'

export const dynamic = 'force-dynamic'

/** The holders « Porteur » offers, with their orders: all of them, or those `q` finds. */
export const GET = route(async ({ rights, query }) =>
  answer(await libraryHolders(database(), rights, query.get('q'))),
)
