import { database } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import {
  getCompanyReports,
  reportCompanySection,
} from '../../../../../../../domain/institutional/company-review'

export const dynamic = 'force-dynamic'

/** The adviser's view of the reports on the company's file (D2 v212 `PAR-societe-signalement`). */
export const GET = route(async ({ params, writer }) =>
  answer(await getCompanyReports(database(), writer(), params.id as string)),
)

/** « Signaler une erreur à … » (D1 (suite) v64 2 b): to the adviser who prepared the file. */
export const POST = route(
  async ({ params, body, writer }) =>
    answer(
      await reportCompanySection(
        database(),
        writer(),
        params.id as string,
        (body ?? {}) as Record<string, unknown>,
      ),
      201,
    ),
  { body: true },
)
