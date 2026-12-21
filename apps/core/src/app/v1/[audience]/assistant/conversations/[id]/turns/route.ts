import { fromSession, fromWorker } from '../../../../../../../api/assistant-turn'
import type { RouteContext } from '../../../../../../../api/handler'
import { turnBearer } from '../../../../../../../domain/assistant/video'

export const dynamic = 'force-dynamic'
/** A turn calls the model and its tools, a few steps at most. */
export const maxDuration = 300

/**
 * A turn of a conversation with Claire: `{ text, channel?: 'chat' | 'video', locale? }`. The
 * answer is the AI SDK's UI message stream (server-sent events): text, tool calls and their
 * results, `render_view`'s output being the view to draw. Refused before any model call when the
 * conversation is not the user's (404), the words are empty or too long (400), another question
 * of the conversation is being answered (409 `answering`, after up to 3 s of waiting for it), the
 * day's cap is reached (429), or no model is configured (503). The video session's worker calls it with its
 * turn token (`fromWorker`); any other caller, with a session. The worker's `…/spoken-turns`
 * is the same turn, stopped when the worker gives it up.
 */
export async function POST(request: Request, context: RouteContext) {
  const token = turnBearer(request.headers.get('authorization'))
  return token ? fromWorker(request, context, token) : fromSession(request, context)
}
