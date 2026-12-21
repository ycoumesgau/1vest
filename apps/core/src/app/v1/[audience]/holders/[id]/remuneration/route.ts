import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { getHolderRemuneration } from '../../../../../../domain/remuneration/holder-remuneration'

export const dynamic = 'force-dynamic'

/**
 * D2 PAR-21 · États, state 4: « Rémunération perçue sur ce client » for the year, the firm head's
 * alone (403 for another adviser of the firm).
 */
export const GET = route(async ({ rights, params }) =>
  answer(await getHolderRemuneration(database(), rights, params.id as string)),
)
