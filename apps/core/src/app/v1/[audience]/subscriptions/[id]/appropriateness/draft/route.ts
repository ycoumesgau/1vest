import { database } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { saveTestDraft } from '../../../../../../../domain/suitability/service'

export const dynamic = 'force-dynamic'

/**
 * « Enregistré à » (D1 Test, investor PRD 1.3): the holder's answers to the test of a direct
 * order, saved as she chooses them, `{ answers }` partial, before « Voir le résultat ».
 */
export const PUT = route(
  async ({ body, params, writer }) =>
    answer(
      await saveTestDraft(database(), writer(), params.id as string, { answers: body.answers }),
    ),
  { body: true },
)
