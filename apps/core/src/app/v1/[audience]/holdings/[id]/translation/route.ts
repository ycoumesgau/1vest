import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { translator } from '../../../../../../api/holdings-engines'
import { retryTranslation } from '../../../../../../domain/holdings/translation'

export const dynamic = 'force-dynamic'
/** The model answers in the request: the function waits for it. */
export const maxDuration = 300

/**
 * BO-63 « Réessayer la traduction » (D3 v151, 5): the line's French translated now, under the
 * day's cap of translations; 200 `{ id, outcome }` (`done`, `failed`, `capped`); 409 when the
 * English is a person's or already there.
 */
export const POST = route(async ({ params, writer }) =>
  answer(await retryTranslation(database(), writer(), translator(), params.id as string)),
)
