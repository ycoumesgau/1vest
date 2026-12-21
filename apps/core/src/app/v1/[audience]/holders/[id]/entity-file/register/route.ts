import { database } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { getEntityRegister } from '../../../../../../../domain/institutional/entity-register'

export const dynamic = 'force-dynamic'

/** PAR-22 step 2: the register of beneficial owners for a company the firm follows (#1245). */
export const GET = route(async ({ rights, params }) =>
  answer(await getEntityRegister(database(), rights, { holder: params.id as string })),
)
