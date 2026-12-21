import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { getRisk } from '../../../../../../domain/files/risk'

export const dynamic = 'force-dynamic'

/** BO-41 « Risque » (back-office PRD, BO-41): the grid's factors and the level it proposes. */
export const GET = route(async ({ rights, params }) =>
  answer(await getRisk(database(), rights, params.id as string)),
)
