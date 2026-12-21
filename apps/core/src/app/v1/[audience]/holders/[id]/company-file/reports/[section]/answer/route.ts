import { database } from '../../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../../api/domain'
import { answerCompanyReport } from '../../../../../../../../../domain/institutional/company-review'

export const dynamic = 'force-dynamic'

/** « Répondre sans corriger » (D2 v212 4): the adviser's answer, sent with « Renvoyer ». */
export const POST = route(
  async ({ params, body, writer }) =>
    answer(
      await answerCompanyReport(
        database(),
        writer(),
        params.id as string,
        params.section,
        (body ?? {}) as Record<string, unknown>,
      ),
    ),
  { body: true },
)
