import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { readCaptureLink } from '../../../../../domain/documents/capture'

export const dynamic = 'force-dynamic'

/** MOB-06 (#443): the drop zone's poll, `waiting`, `opened`, `received`, `finished` or `expired`. */
export const GET = route(async ({ rights, params }) =>
  answer(await readCaptureLink(database(), rights, params.id as string)),
)
