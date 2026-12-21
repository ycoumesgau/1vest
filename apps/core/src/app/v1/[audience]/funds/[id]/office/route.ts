import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { fundOffice } from '../../../../../../domain/reads/fund-office'

export const dynamic = 'force-dynamic'

/**
 * BO-61 « Fiche fonds » (#572): what the back office reads beside the fund, its tax option,
 * the count of its declaration texts, each class's retrocession rule and what the session may
 * change. Staff only.
 */
export const GET = route(async ({ rights, params }) =>
  answer(await fundOffice(database(), rights, params.id as string)),
)
