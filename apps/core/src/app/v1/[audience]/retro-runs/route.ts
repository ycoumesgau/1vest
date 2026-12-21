import { database } from '../../../../api/context'
import { answer, route, str, strings } from '../../../../api/domain'
import { issueRun } from '../../../../domain/remuneration/run'

export const dynamic = 'force-dynamic'

/** BO-84 « Émettre »: `{ start, end, fundIds }`, one statement per firm, its heads told. */
export const POST = route(
  async ({ body, writer }) =>
    answer(
      await issueRun(database(), writer(), {
        start: str(body, 'start'),
        end: str(body, 'end'),
        fundIds: strings(body, 'fundIds'),
      }),
      201,
    ),
  { body: true },
)
