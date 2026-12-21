import { after } from 'next/server'
import { fromWorker, warmForWorker } from '../../../../../../../api/assistant-turn'
import { type RouteContext, unauthenticated } from '../../../../../../../api/handler'
import { turnBearer } from '../../../../../../../domain/assistant/video'

export const dynamic = 'force-dynamic'
/** A turn calls the model and its tools, a few steps at most. */
export const maxDuration = 300

/**
 * A spoken turn: the video session's worker only, as on `…/turns` (its turn token and its own
 * secret), but a turn its caller gives up stops at once. This route alone has Vercel's
 * `supportsCancellation` (`apps/core/vercel.json`): the request's signal fires when the worker
 * cuts its request (the user went on speaking), the turn stops its model and tools, and its end,
 * kept alive by `after`, keeps what was said and frees the conversation for the next question.
 * The portals' turns stay on `…/turns`: a page reloaded does not stop its answer (#870).
 */
export async function POST(request: Request, context: RouteContext) {
  const token = turnBearer(request.headers.get('authorization'))
  if (!token) return unauthenticated()
  return fromWorker(request, context, token, {
    signal: request.signal,
    keepAlive: (work) => after(work),
  })
}

/**
 * The worker's wake-up as its session opens (`warmForWorker`): on this route, so that it is this
 * function, the one the turns take, that is started and kept warm.
 */
export async function GET(request: Request, context: RouteContext) {
  const token = turnBearer(request.headers.get('authorization'))
  if (!token) return unauthenticated()
  return warmForWorker(request, context, token)
}
