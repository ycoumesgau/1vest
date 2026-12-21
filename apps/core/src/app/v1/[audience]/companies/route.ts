import { database } from '../../../../api/context'
import { answer, route } from '../../../../api/domain'
import { myCompanies } from '../../../../domain/institutional/company-review'

export const dynamic = 'force-dynamic'

/** « Vos sociétés » (D1 (suite) v64 1 b) and the home's lines (1 a, 5 a). */
export const GET = route(async ({ writer }) => answer(await myCompanies(database(), writer())))
