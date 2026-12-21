import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { requestDueDefault } from '../../../../../domain/files/service'

export const dynamic = 'force-dynamic'

/** BO-24 (#972): the due date an empty « Échéance » gives a file's request today, and its delay. */
export const GET = route(async ({ writer }) =>
  answer(await requestDueDefault(database(), writer())),
)
