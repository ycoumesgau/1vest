import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { notFound } from '../../../../../api/handler'
import { contactChannel } from '../../../../../domain/contact/service'

export const dynamic = 'force-dynamic'

/** INV-105 (D1 v281, #803 point 9): whether the reader's requests reach 1vest's follow-up tool. */
export const GET = route(async ({ rights }) => {
  if (rights.audience !== 'investor' && rights.audience !== 'partner') return notFound()
  return answer(await contactChannel(database(), { rights }))
})
