import { database } from '../../../../api/context'
import { answer, route } from '../../../../api/domain'
import { listParameters } from '../../../../domain/parameters/service'

export const dynamic = 'force-dynamic'

/** BO-94: the parameters this staff user may change. */
export const GET = route(async ({ writer }) => answer(await listParameters(database(), writer())))
