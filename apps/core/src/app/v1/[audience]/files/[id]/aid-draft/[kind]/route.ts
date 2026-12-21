import { database } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import {
  dropAidDraft,
  getAidDraft,
  saveAidDraft,
} from '../../../../../../../domain/files/aid-draft'

export const dynamic = 'force-dynamic'

/**
 * « Aider le client » (D2 v184 `PAR-26-aide` 18 f): the adviser's draft of a file's drawer,
 * kept apart from the file until it is sent. `GET` reads it (404 when none), `PUT { data }` saves
 * it, `DELETE` drops it. The adviser's only.
 */
export const GET = route(async ({ params, writer }) =>
  answer(await getAidDraft(database(), writer(), params.id as string, params.kind as string)),
)

export const PUT = route(
  async ({ body, params, writer }) =>
    answer(
      await saveAidDraft(
        database(),
        writer(),
        params.id as string,
        params.kind as string,
        body.data,
      ),
    ),
  { body: true },
)

export const DELETE = route(async ({ params, writer }) =>
  answer(await dropAidDraft(database(), writer(), params.id as string, params.kind as string)),
)
