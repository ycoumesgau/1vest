import { database } from '../../../../api/context'
import { answer, documentStorage } from '../../../../api/domain'
import { body, json } from '../../../../api/handler'
import { visitorRoute } from '../../../../api/visitor'
import { OFFERED } from '../../../../domain/demo/journeys'
import { listRuns } from '../../../../domain/demo/runs'
import { startJourney } from '../../../../domain/demo/start'
import { stepsOf } from '../../../../domain/demo/steps'

export const dynamic = 'force-dynamic'
/** A portal's server only, with the browser's mark (guided journeys ADR): 404 otherwise. */
export const anonymous = ['GET', 'POST'] as const

/** The visitor's runs, started or joined (the catalogue's « En cours » and « Terminé »). */
export const GET = visitorRoute(async (_request, visitor) =>
  json(200, { items: await listRuns(database(), visitor) }),
)

/**
 * « Commencer » (DL-01): `{ journey, entry }`; J8 and J9 join their run in progress. A journey to
 * play that makes its file prepares it in the same transaction (`start.ts`), within the day's
 * starts (429).
 */
export const POST = visitorRoute(async (request, visitor) => {
  const input = await body(request)
  const fields =
    typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
  // Only an offered journey starts, from one of its entries: its steps, and file, are written.
  const { journey, entry } = fields
  if (
    typeof journey !== 'string' ||
    typeof entry !== 'string' ||
    !OFFERED.has(journey) ||
    stepsOf(journey, entry).length === 0
  )
    return json(404, { error: 'not_offered' })
  return answer(
    await startJourney(database(), visitor, fields, {
      mailbox: process.env.DEMO_MAILBOX ?? '',
      storage: documentStorage(),
    }),
    201,
  )
})
