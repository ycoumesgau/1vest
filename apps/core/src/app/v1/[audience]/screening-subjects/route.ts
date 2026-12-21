import { database } from '../../../../api/context'
import { answer, route } from '../../../../api/domain'
import { searchScreeningSubjects } from '../../../../domain/reads/screening'

export const dynamic = 'force-dynamic'

/** « Relancer un criblage », its search `?q=`: people and entities that have a
 * file; every one of them without `q`, for the field to search as one types. */
export const GET = route(async ({ rights, query }) =>
  answer(await searchScreeningSubjects(database(), rights, query.get('q') ?? '')),
)
