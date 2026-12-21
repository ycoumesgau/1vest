import { database } from '../../../../api/context'
import { answer, route, UUID } from '../../../../api/domain'
import { invalid } from '../../../../domain/outcome'
import { BOOK_HOLDERS, listBook } from '../../../../domain/reads/positions'

export const dynamic = 'force-dynamic'

/**
 * `GET book?holders=a,b` (D1 (suite) v64 4 c, Portefeuille « Titulaire : Tout »): the books of
 * the holders named, his own and his companies', as one. Each must be his to read.
 */
export const GET = route(async ({ rights, query }) => {
  const ids = (query.get('holders') ?? '').split(',').filter(Boolean)
  if (ids.length > BOOK_HOLDERS || !ids.every((id) => UUID.test(id)))
    return answer(invalid({ holders: 'invalid' }))
  return answer(await listBook(database(), rights, ids))
})
