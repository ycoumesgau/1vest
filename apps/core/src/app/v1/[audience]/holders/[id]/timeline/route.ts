import { database } from '../../../../../../api/context'
import { answer, page, route } from '../../../../../../api/domain'
import { holderHistory } from '../../../../../../domain/reads/history'

export const dynamic = 'force-dynamic'

/**
 * PAR-21 « Activité », BO-31 « Historique »: the lines of the holder's files and subscriptions,
 * of her switch for her direct orders (D2 v133), and for staff of her requests « Être mis en
 * relation », newest first.
 */
export const GET = route(async ({ rights, params, query }) =>
  answer(await holderHistory(database(), rights, params.id as string, page(query))),
)
