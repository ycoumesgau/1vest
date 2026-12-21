import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { getSignatories } from '../../../../../../domain/institutional/signatories'

export const dynamic = 'force-dynamic'

/** INV-68's summary: the signatories and the rule, the commitment and the entity file (#721 pt 21). */
export const GET = route(async ({ rights, params }) =>
  answer(await getSignatories(database(), rights, params.id as string)),
)
