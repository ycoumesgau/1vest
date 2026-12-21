import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { getRequest } from '../../../../../domain/reads'

export const dynamic = 'force-dynamic'

/** One request and its thread of messages, for whoever reads its subscription or file. */
export const GET = route(async ({ rights, params }) =>
  answer(await getRequest(database(), rights, params.id as string)),
)
