import { database } from '../../../../../../api/context'
import { answer, page, route } from '../../../../../../api/domain'
import { listNavs } from '../../../../../../domain/reads/funds'

export const dynamic = 'force-dynamic'

/** BO-62 « Historique »: the class's NAVs, newest first, each with who entered it and its run, a page at a time. */
export const GET = route(async ({ rights, params, query }) =>
  answer(await listNavs(database(), rights, params.id as string, page(query))),
)
