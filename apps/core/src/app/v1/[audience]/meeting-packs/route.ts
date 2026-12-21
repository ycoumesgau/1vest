import { assistantUnavailable, chatModel } from '../../../../api/assistant'
import { database } from '../../../../api/context'
import { answer, route } from '../../../../api/domain'
import { createPack } from '../../../../domain/meeting-packs/service'
import { assembleLater } from './run'

export const dynamic = 'force-dynamic'
/** The assembly runs after the answer, within the request's life. */
export const maxDuration = 300

/**
 * PAR-71 « Préparer un rendez-vous » (#558): `{ holderId | householdId, purpose, purposeText?,
 * fundIds? }`, a client or a household of the adviser's firm, in the client's language. 202
 * `{ id }`, the first assembly running after the answer; 429 `daily_cap` `meeting_packs`; 503
 * without a model, with nothing written.
 */
export const POST = route(
  async ({ body, writer }) => {
    if (!chatModel()) return assistantUnavailable()
    const w = writer()
    const created = await createPack(database(), w, {
      holderId: body.holderId,
      householdId: body.householdId,
      purpose: body.purpose,
      purposeText: body.purposeText,
      fundIds: body.fundIds,
    })
    if (created.ok) assembleLater(w, created.value.id)
    return answer(created, 202)
  },
  { body: true },
)
