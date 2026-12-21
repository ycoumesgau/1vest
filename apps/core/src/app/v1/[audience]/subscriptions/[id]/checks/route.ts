import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { getChecks } from '../../../../../../domain/subscriptions/checks'

export const dynamic = 'force-dynamic'

/** BO-21 « Contrôle » (fourteen lines) or BO-22's seven, with what the middle office saw. */
export const GET = route(async ({ params, rights }) =>
  answer(await getChecks(database(), rights, params.id as string)),
)
