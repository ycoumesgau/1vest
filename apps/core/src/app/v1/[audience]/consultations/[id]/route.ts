import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { getConsultation } from '../../../../../domain/votes/consultations'

export const dynamic = 'force-dynamic'

/** INV-28: a consultation, its resolutions, the session's entities' votes, its result once closed. */
export const GET = route(async ({ rights, params }) =>
  answer(await getConsultation(database(), rights, params.id as string)),
)
