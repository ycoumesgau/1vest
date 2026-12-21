import { database } from '../../../../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../../../../api/domain'
import { relaunchSpotCheckRequest } from '../../../../../../../../../../../domain/remuneration/spot-checks'

export const dynamic = 'force-dynamic'

/** BO-24 on a sampling check's request: 1vest writes again (D3 v202 `-suite` 3 and 4). */
export const POST = route(
  async ({ params, writer, body }) =>
    answer(
      await relaunchSpotCheckRequest(
        database(),
        writer(),
        params.id as string,
        Number(params.year),
        params.checkId as string,
        params.requestId as string,
        (body ?? {}) as { body?: unknown },
      ),
    ),
  { body: true },
)
