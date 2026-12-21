import { database } from '../../../../api/context'
import { answer, route } from '../../../../api/domain'
import { notFound } from '../../../../api/handler'
import {
  introductionsForClient,
  introductionsForFirm,
} from '../../../../domain/introductions/reads'
import { requestIntroduction } from '../../../../domain/introductions/service'

export const dynamic = 'force-dynamic'

/**
 * « Être mis en relation » (#245, #253): the investor's own requests and the invitation that
 * answers one; the partner's, those 1vest proposed to its firm (her name and address only).
 */
export const GET = route(async ({ rights }) => {
  if (rights.audience === 'investor')
    return answer(await introductionsForClient(database(), rights))
  if (rights.audience === 'partner') return answer(await introductionsForFirm(database(), rights))
  return notFound()
})

/**
 * The investor asks from a fund sold with an adviser only, or from « Mon conseiller » with no
 * `fundId` (INV-102): 201 `{ id, to }`, 200 when one is open.
 */
export const POST = route(
  async ({ body, writer }) => {
    const asked = await requestIntroduction(database(), writer(), { fundId: body.fundId })
    if (!asked.ok) return answer(asked)
    return answer(
      { ok: true, value: { id: asked.value.id, to: asked.value.to } },
      asked.value.created ? 201 : 200,
    )
  },
  { body: true },
)
