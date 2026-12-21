import { database } from '../../../../../../api/context'
import { answer, route, str, strings } from '../../../../../../api/domain'
import { forHolderOf } from '../../../../../../api/subjects'
import { answerRequest } from '../../../../../../domain/requests/service'

export const dynamic = 'force-dynamic'

/** The addressee answers; the other party and the middle office may answer on behalf (7.1). */
export const POST = route(
  async ({ body, params, writer }) => {
    const id = params.id as string
    return answer(
      await answerRequest(database(), writer(await forHolderOf('request', id)), id, {
        body: str(body, 'body') ?? '',
        documentIds: strings(body, 'documentIds'),
      }),
    )
  },
  { body: true },
)
