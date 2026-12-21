import { createUIMessageStreamResponse, generateText } from 'ai'
import { keepTextsFresh } from '../cms/texts/load'
import type { Rights } from '../domain/access/authorize'
import { loadRights } from '../domain/access/authorize'
import { type TurnDeps, takeTurn } from '../domain/assistant/turns'
import { videoTurnSession, WORKER_SECRET_HEADER } from '../domain/assistant/video'
import { invalid } from '../domain/outcome'
import { answerLocale, assistantUnavailable, chatModel, lexiconOf } from './assistant'
import { authConfig, database } from './context'
import { answer, route, str } from './domain'
import { audienceOf, type RouteContext, body as readBody, unauthenticated } from './handler'

/** What a turn's route gives it of its request: the caller's going, and the server kept alive. */
export type Cancelling = Pick<TurnDeps, 'signal' | 'keepAlive'>

async function turn(
  rights: Rights,
  conversationId: string,
  body: Record<string, unknown>,
  channel: unknown,
  cancelling: Cancelling = {},
) {
  const model = chatModel()
  if (!model) return assistantUnavailable()
  const locale = await answerLocale(body.locale, rights)
  if (locale === 'invalid') return answer(invalid({ locale: 'fr_or_en' }))
  const outcome = await takeTurn(
    database(),
    rights,
    { conversationId, text: str(body, 'text') ?? '', channel: channel as 'chat' | 'video', locale },
    { model, lexicon: lexiconOf(rights), ...cancelling },
  )
  if (!outcome.ok) return answer(outcome)
  return createUIMessageStreamResponse({ stream: outcome.value })
}

/** The portal's call, with the signed-in user's session. */
export const fromSession = route(
  async ({ rights, params, body }) =>
    turn(rights, params.id as string, body, str(body, 'channel') ?? 'chat'),
  { body: true },
)

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/**
 * The video session's worker (#395, point 2): `Authorization: Bearer <turn token>` minted when
 * the session opened, and its own secret in `x-video-worker-secret`. It speaks for the token's
 * user, in the token's conversation only, and always on the video channel.
 */
export async function fromWorker(
  request: Request,
  context: RouteContext,
  token: string,
  cancelling: Cancelling = {},
) {
  const found = await workerSession(request, context, token)
  if (!found) return unauthenticated()
  // The builders' texts, as `route` reads them for the portal's call.
  keepTextsFresh()
  const input = await readBody(request)
  if (typeof input !== 'object' || input === null || Array.isArray(input))
    return answer(invalid({ body: 'json_object' }))
  return turn(
    await loadRights(found.db, found.session),
    found.id,
    input as Record<string, unknown>,
    'video',
    cancelling,
  )
}

/** The worker's token and secret, for the token's conversation: its session, or null. */
async function workerSession(request: Request, context: RouteContext, token: string) {
  if ((await audienceOf(context)) !== 'investor') return null
  const { id } = await context.params
  if (!id || !UUID.test(id)) return null
  const db = database()
  const session = await videoTurnSession(
    db,
    {
      token,
      workerSecret: request.headers.get(WORKER_SECRET_HEADER),
      expectedWorkerSecret: process.env.VIDEO_WORKER_SECRET,
      conversationId: id,
    },
    authConfig().secret,
    new Date(),
  )
  return session ? { db, session, id } : null
}

/** How long the wake-up waits for the model's first answer: past it, the turn will. */
export const WARM_MS = 10_000

/**
 * The worker wakes this route as its session opens, while the greeting plays (the owner's test
 * of 14 December 2026: the first question met a function started cold after the evening's
 * deployments, whose first call to Gemini stayed silent past its 12 s, so Mistral took the turn
 * over, and the session with it). The function, its database pool, the builders' texts, the
 * lexicon and the model's connection and token are then ready before the first question; a
 * Gemini that refuses here hands the session to Mistral before anyone waits. Nothing is written.
 */
export async function warmForWorker(request: Request, context: RouteContext, token: string) {
  const found = await workerSession(request, context, token)
  if (!found) return unauthenticated()
  const model = chatModel()
  if (!model) return assistantUnavailable()
  keepTextsFresh()
  const rights = await loadRights(found.db, found.session)
  await Promise.allSettled([
    lexiconOf(rights)('fr'),
    lexiconOf(rights)('en'),
    generateText({
      model,
      prompt: 'OK',
      maxOutputTokens: 16,
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(WARM_MS),
    }),
  ])
  return new Response(null, { status: 204 })
}
