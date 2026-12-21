import { assistantUnavailable, chatModel } from '../../../../../../api/assistant'
import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { requestAssembly } from '../../../../../../domain/meeting-packs/service'
import { assembleLater } from '../../run'

export const dynamic = 'force-dynamic'
/** The assembly runs after the answer, within the request's life. */
export const maxDuration = 300

/**
 * « Régénérer avec les données du jour » (D2 v163 `PAR-71-regenerer`): 202 `{ id }`, the
 * assembly running after the answer under the day's cap (429); 409 while one runs; 503 without a
 * model. The pack changes only when it succeeds.
 */
export const POST = route(async ({ writer, params }) => {
  if (!chatModel()) return assistantUnavailable()
  const w = writer()
  const asked = await requestAssembly(database(), w, params.id as string)
  if (asked.ok) assembleLater(w, asked.value.id)
  return answer(asked, 202)
})
