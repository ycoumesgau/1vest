import { database } from '../../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../../api/domain'
import { confirmCompanySection } from '../../../../../../../../../domain/institutional/company-review'

export const dynamic = 'force-dynamic'

/** « Confirmer » a section of the company's file (D1 (suite) v64 2 a). */
export const POST = route(async ({ params, writer }) =>
  answer(await confirmCompanySection(database(), writer(), params.id as string, params.section)),
)
