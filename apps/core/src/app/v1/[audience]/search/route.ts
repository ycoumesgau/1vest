import { database } from '../../../../api/context'
import { answer, route } from '../../../../api/domain'
import { searchOffice } from '../../../../domain/reads/search'

export const dynamic = 'force-dynamic'

/** BO-11 « Recherche »: `?q=`, two characters or more; the back office's alone. */
export const GET = route(async ({ rights, query }) =>
  answer(await searchOffice(database(), rights, query.get('q') ?? '')),
)
