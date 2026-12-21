import { clientIp, database } from '../../../../api/context'
import { answer, documentStorage, later } from '../../../../api/domain'
import { bearer, body } from '../../../../api/handler'
import { visitorRoute } from '../../../../api/visitor'
import {
  announceReset,
  previewReset,
  runWhenDue,
  sessionOfToken,
} from '../../../../domain/demo/countdown'

export const dynamic = 'force-dynamic'
// The server runs the reset when its countdown ends, after the answer (`runWhenDue`).
export const maxDuration = 120
/** A portal's server only, with the browser's mark (guided journeys ADR): 404 otherwise. */
export const anonymous = ['GET', 'POST'] as const

/**
 * The card of a journey played once between two resets (J7, J8, J9; D0 v159 `DemoReset`): what
 * the soft reset erases and keeps, and the people active, before « Remettre la démo à zéro et
 * rejouer » is confirmed.
 */
export const GET = visitorRoute(async (request, visitor) =>
  answer(
    await previewReset(
      database(),
      {
        w: null,
        visitor,
        ip: clientIp(request),
        // The asker's own session, when the browser is signed in: not one of the people active.
        sessionId: await sessionOfToken(database(), bearer(request)),
        now: new Date(),
      },
      'demo',
    ),
  ),
)

/** Confirmed from the card: the soft reset is announced, and runs in 10 seconds. */
export const POST = visitorRoute(async (request, visitor) => {
  await body(request)
  const who = { w: null, visitor, ip: clientIp(request), now: new Date() }
  const announced = await announceReset(database(), who, { gesture: 'demo' })
  if (announced.ok) {
    const id = announced.value.id
    later(async () => {
      await runWhenDue(database(), id, who, process.env, documentStorage())
    })
  }
  return answer(announced, 201)
})
