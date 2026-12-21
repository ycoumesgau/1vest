import { database } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { publishShareClass } from '../../../../../../../domain/funds/service'

export const dynamic = 'force-dynamic'

/** BO-61 « Publier »: a draft class becomes one the portals see. */
export const POST = route(async ({ params, writer }) =>
  answer(await publishShareClass(database(), writer(), params.id as string)),
)
