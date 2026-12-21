import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { summaryOf } from '../../../../../domain/account/daily-summary'

export const dynamic = 'force-dynamic'

/** PAR-80 « Voir un exemple »: the counts the adviser's daily summary would give now. */
export const GET = route(async ({ rights }) => answer(await summaryOf(database(), rights)))
