import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { cancelRedemption } from '../../../../../../domain/redemptions/service'

export const dynamic = 'force-dynamic'

/**
 * INV-26 « Annuler ma demande », until 5 pm on its centralisation day; the firm withdraws its
 * draft only, which she never saw.
 */
export const POST = route(async ({ params, writer }) =>
  answer(await cancelRedemption(database(), writer(), params.id as string)),
)
