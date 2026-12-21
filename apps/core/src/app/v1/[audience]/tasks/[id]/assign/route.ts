import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { assignTask } from '../../../../../../domain/work/tasks'

export const dynamic = 'force-dynamic'

/** « Réassigner » (BO-10): `{ userId, reason? }`, to another member of the task's team. */
export const POST = route(
  async ({ body, params, writer }) =>
    answer(
      await assignTask(database(), writer(), params.id as string, {
        userId: body.userId,
        reason: body.reason,
      }),
    ),
  { body: true },
)
