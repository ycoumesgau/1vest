import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { notFound } from '../../../../../api/handler'
import { readContactRequest } from '../../../../../domain/contact/service'

export const dynamic = 'force-dynamic'

/** INV-105: a request, for its author and the colleagues who reach what it was made for. */
export const GET = route(async ({ rights, params }) => {
  if (rights.audience !== 'investor') return notFound()
  return answer(await readContactRequest(database(), { rights }, params.id as string))
})
