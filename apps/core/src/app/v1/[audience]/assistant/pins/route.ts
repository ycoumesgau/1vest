import { toolContextOf } from '../../../../../api/assistant'
import { answer, route } from '../../../../../api/domain'
import { json } from '../../../../../api/handler'
import { listPins, MAX_PINS, pinView } from '../../../../../domain/assistant/pins'
import { invalid, ok } from '../../../../../domain/outcome'

export const dynamic = 'force-dynamic'

/** INV-10 « Vues épinglées » (#447): the user's pinned views of this audience, filled now. */
export const GET = route(async ({ rights, query }) => {
  const ctx = await toolContextOf(rights, query.get('locale') ?? undefined)
  if (!ctx) return answer(invalid({ locale: 'fr_or_en' }))
  // `?fill=false`: the titles alone, before the figures (#510).
  return answer(await listPins(ctx, { fill: query.get('fill') !== 'false' }))
})

/**
 * « Épingler à l'accueil »: `{ conversationId, toolCallId, component? }`, one chart of the
 * `render_view` of one answer, or the whole view.
 */
export const POST = route(
  async ({ rights, body }) => {
    const ctx = await toolContextOf(rights, body.locale)
    if (!ctx) return answer(invalid({ locale: 'fr_or_en' }))
    const pinned = await pinView(ctx, {
      conversationId: body.conversationId,
      toolCallId: body.toolCallId,
      component: body.component,
    })
    // Past the home's count, the refusal says the count (#510).
    if (!pinned.ok && 'current' in pinned && pinned.current === 'max_pins') {
      return json(409, { error: 'wrong_status', status: 'max_pins', max: MAX_PINS })
    }
    if (!pinned.ok) return answer(pinned)
    // The same answer pinned again answers the pin it has, 200 (#491); a new pin, 201.
    const { created, ...pin } = pinned.value
    return answer(ok(pin), created ? 201 : 200)
  },
  { body: true },
)
