import { database } from '../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../api/domain'
import { resendCompanyFile } from '../../../../../../../../domain/institutional/company-review'

export const dynamic = 'force-dynamic'

/** « Renvoyer à … » (D2 v212 3): what was corrected or answered goes back to the representative. */
export const POST = route(async ({ params, writer }) =>
  answer(await resendCompanyFile(database(), writer(), params.id as string)),
)
