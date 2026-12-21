import { type Audience, callCore } from '../core'
import { callerOf, SESSION_COOKIE } from '../session'
import { PINS_TIMEOUT_MS } from './pins'

/**
 * The portal's side of Claire's conversations (#436): the page talks to its own portal, which
 * calls `core` from its server with the caller's session (rule 5; the browser never holds the
 * session's token nor reaches `core`). Mounted by each portal as one route handler under its
 * assistant's page (`/assistante/conversations/…`, `/copilote/conversations/…`):
 *
 * - `GET  …/conversations`              → `core`'s list
 * - `POST …/conversations`              → a new conversation `{ context? }`
 * - `GET  …/conversations/{id}`         → one conversation and its messages
 * - `DELETE …/conversations/{id}`       → deleted
 * - `POST …/conversations/{id}/turns`   → `{ text, locale? }`, answered as `core`'s stream, passed
 *   through unchanged (always the chat's channel: the video session's turns are its worker's).
 * - `POST …/conversations/{id}/reports` → `{ answerHash, reason, details? }`, « Signaler cette
 *   réponse » (#1106).
 *
 * A write must come from the portal's own page (its `Origin`), as the dictation's relay asks.
 * Only `core`'s status and body come back; none of its headers but the content's type.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
/** Above `core`'s own bound on a question (2 000 characters): refused before it is read whole. */
export const MAX_BODY = 16_000
/**
 * How long the portal lets a whole turn run, its stream included: above `core`'s own bound on a
 * turn (120 s, `apps/core/src/domain/assistant/turns.ts`), so that `core` ends it first and says so.
 */
export const TURN_TIMEOUT_MS = 150_000

const refuse = (status: number, error: string) => Response.json({ error }, { status })

function cookie(request: Request, name: string): string | null {
  const header = request.headers.get('cookie') ?? ''
  for (const piece of header.split(';')) {
    const [k, ...v] = piece.trim().split('=')
    if (k !== name) continue
    try {
      return decodeURIComponent(v.join('='))
    } catch {
      // A malformed cookie is no session.
      return null
    }
  }
  return null
}

const sameOrigin = (request: Request) =>
  request.headers.get('origin') === new URL(request.url).origin

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  if (Number(request.headers.get('content-length') ?? '0') > MAX_BODY) return null
  const text = await request.text().catch(() => null)
  if (text === null || new TextEncoder().encode(text).byteLength > MAX_BODY) return null
  if (!text) return {}
  try {
    const value = JSON.parse(text) as unknown
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

/** `core`'s JSON answer, as it came; a body that is not JSON is `core`'s failure. */
async function passJson(answer: Response): Promise<Response> {
  const text = await answer.text().catch(() => '')
  try {
    return Response.json(text ? JSON.parse(text) : {}, { status: answer.status })
  } catch {
    return refuse(502, 'assistant_failed')
  }
}

/** What the route's path names: the list, one conversation, or its turns. */
export type Target =
  | { kind: 'list' }
  | { kind: 'one'; id: string }
  | { kind: 'turns'; id: string }
  | { kind: 'reports'; id: string }

export function targetOf(path: string[] | undefined): Target | null {
  const p = path ?? []
  if (p.length === 0) return { kind: 'list' }
  const id = p[0] as string
  if (!UUID.test(id)) return null
  if (p.length === 1) return { kind: 'one', id }
  if (p.length === 2 && p[1] === 'turns') return { kind: 'turns', id }
  if (p.length === 2 && p[1] === 'reports') return { kind: 'reports', id }
  return null
}

type Call = typeof callCore

/**
 * The handlers of one portal's route (`[[...path]]`): `GET`, `POST`, `DELETE`. `call` is `core`'s
 * client, given for tests.
 */
export function assistantRoutes(audience: Audience, call: Call = callCore) {
  type Ctx = { params: Promise<{ path?: string[] }> }
  const base = `${audience}/assistant/conversations`

  type Prepared =
    | { ok: false; error: Response }
    | { ok: true; target: Target; caller: ReturnType<typeof callerOf> }

  async function prepare(request: Request, ctx: Ctx, write: boolean): Promise<Prepared> {
    if (write && !sameOrigin(request)) return { ok: false, error: refuse(403, 'forbidden') }
    const token = cookie(request, SESSION_COOKIE)
    if (!token) return { ok: false, error: refuse(401, 'unauthenticated') }
    const target = targetOf((await ctx.params).path)
    if (!target) return { ok: false, error: refuse(404, 'not_found') }
    return { ok: true, target, caller: callerOf(request, token) }
  }

  return {
    async GET(request: Request, ctx: Ctx): Promise<Response> {
      const p = await prepare(request, ctx, false)
      if (!p.ok) return p.error
      if (p.target.kind === 'turns' || p.target.kind === 'reports') {
        return refuse(405, 'method_not_allowed')
      }
      const path = p.target.kind === 'list' ? base : `${base}/${p.target.id}`
      const answer = await call(path, { ...p.caller, method: 'GET' }).catch(() => null)
      return answer ? passJson(answer) : refuse(502, 'assistant_failed')
    },

    async DELETE(request: Request, ctx: Ctx): Promise<Response> {
      const p = await prepare(request, ctx, true)
      if (!p.ok) return p.error
      if (p.target.kind !== 'one') return refuse(405, 'method_not_allowed')
      const answer = await call(`${base}/${p.target.id}`, {
        ...p.caller,
        method: 'DELETE',
      }).catch(() => null)
      return answer ? passJson(answer) : refuse(502, 'assistant_failed')
    },

    async POST(request: Request, ctx: Ctx): Promise<Response> {
      const p = await prepare(request, ctx, true)
      if (!p.ok) return p.error
      if (p.target.kind === 'one') return refuse(405, 'method_not_allowed')
      const body = await readBody(request)
      if (!body) return refuse(400, 'invalid')
      if (p.target.kind === 'list') {
        const answer = await call(base, {
          ...p.caller,
          method: 'POST',
          body: { channel: 'chat', ...(body.context ? { context: body.context } : {}) },
        }).catch(() => null)
        return answer ? passJson(answer) : refuse(502, 'assistant_failed')
      }
      if (p.target.kind === 'reports') {
        const { answerHash, reason, details } = body
        const answer = await call(`${base}/${p.target.id}/reports`, {
          ...p.caller,
          method: 'POST',
          body: { answerHash, reason, ...(details === undefined ? {} : { details }) },
        }).catch(() => null)
        return answer ? passJson(answer) : refuse(502, 'assistant_failed')
      }
      const text = typeof body.text === 'string' ? body.text : ''
      const locale = body.locale === 'fr' || body.locale === 'en' ? body.locale : undefined
      const answer = await call(`${base}/${p.target.id}/turns`, {
        ...p.caller,
        method: 'POST',
        body: { text, channel: 'chat', ...(locale ? { locale } : {}) },
        signal: AbortSignal.timeout(TURN_TIMEOUT_MS),
      }).catch(() => null)
      if (!answer) return refuse(502, 'assistant_failed')
      const type = answer.headers.get('content-type') ?? ''
      if (!answer.ok || !type.startsWith('text/event-stream') || !answer.body) {
        return passJson(answer)
      }
      // The stream as `core` sent it, chunk by chunk: nothing is buffered here.
      return new Response(answer.body, {
        status: 200,
        headers: {
          'content-type': 'text/event-stream',
          'cache-control': 'no-cache, no-transform',
          'x-accel-buffering': 'no',
        },
      })
    },
  }
}

/** A call of `render_view` in an answer: `core` takes any id of 1 to 200 characters (`pins.ts`). */
const CALL_ID_MAX = 200
/** How long the portal waits for a PDF: `core` fills the view again before it prints it. */
export const PDF_TIMEOUT_MS = 60_000

/**
 * What the views' route names: the pins, one pin, a pin's PDF (a home's « Exporter en PDF »), or
 * the PDF of a view in an answer.
 */
export type ViewTarget =
  | { kind: 'pins' }
  | { kind: 'pin'; id: string }
  | { kind: 'pinpdf'; id: string }
  | { kind: 'pdf' }

export function viewTargetOf(path: string[] | undefined): ViewTarget | null {
  const p = path ?? []
  if (p.length === 1 && p[0] === 'pins') return { kind: 'pins' }
  if (p.length === 1 && p[0] === 'pdf') return { kind: 'pdf' }
  if (p[0] !== 'pins' || !UUID.test(p[1] ?? '')) return null
  if (p.length === 2) return { kind: 'pin', id: p[1] as string }
  if (p.length === 3 && p[2] === 'pdf') return { kind: 'pinpdf', id: p[1] as string }
  return null
}

/** The locale a request names, fr or en, or none. */
const localeOf = (value: unknown) => (value === 'fr' || value === 'en' ? value : undefined)

/** A PDF as `core` made it: its type, its name and `private, no-store`; anything else as JSON. */
async function passPdf(answer: Response | null): Promise<Response> {
  if (!answer) return refuse(502, 'assistant_failed')
  const type = answer.headers.get('content-type') ?? ''
  if (!answer.ok || !type.startsWith('application/pdf') || !answer.body) {
    return passJson(answer)
  }
  const name = /filename="([\w.-]{1,120})"/.exec(answer.headers.get('content-disposition') ?? '')
  return new Response(answer.body, {
    status: 200,
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': name ? `inline; filename="${name[1]}"` : 'inline',
      'cache-control': 'private, no-store',
    },
  })
}

/**
 * The portal's side of a generated view (#447, D0 v103 and v104), mounted by each portal beside
 * its conversations (`/assistante/vues/…`, `/copilote/vues/…`):
 *
 * - `GET    …/vues/pins`       → the person's pins, each filled now; `?fill=false`, their titles
 *   alone (#510), which is all the chat asks: which of its views are pinned
 * - `POST   …/vues/pins`       → `{ conversationId, toolCallId, component? }`, the view, or one of
 *   its charts by its place, pinned to the home
 * - `DELETE …/vues/pins/{id}`  → unpinned
 * - `GET    …/vues/pins/{id}/pdf?locale=` → a pinned view's PDF (a home's « Exporter en PDF »)
 * - `POST   …/vues/pdf`        → `{ conversationId, toolCallId, locale? }`, « Exporter en PDF »: the
 *   document as `core` made it, its type, its name and `private, no-store` passed through.
 *
 * Every write comes from the portal's own page (its `Origin`); every call carries the caller's
 * session.
 */
export function viewRoutes(audience: Audience, call: Call = callCore) {
  type Ctx = { params: Promise<{ path?: string[] }> }
  const base = `${audience}/assistant`
  // The back office pins nothing (D3 `BO-47-vue`: the view stays in its conversation).
  const pins = audience !== 'backoffice'

  async function prepare(request: Request, ctx: Ctx, write = true) {
    if (write && !sameOrigin(request))
      return { ok: false as const, error: refuse(403, 'forbidden') }
    const token = cookie(request, SESSION_COOKIE)
    if (!token) return { ok: false as const, error: refuse(401, 'unauthenticated') }
    const target = viewTargetOf((await ctx.params).path)
    if (!target) return { ok: false as const, error: refuse(404, 'not_found') }
    return { ok: true as const, target, caller: callerOf(request, token) }
  }

  /** The answer's view a body names, or null. */
  function viewOf(body: Record<string, unknown>) {
    const { conversationId, toolCallId } = body
    if (typeof conversationId !== 'string' || !UUID.test(conversationId)) return null
    if (typeof toolCallId !== 'string' || !toolCallId || toolCallId.length > CALL_ID_MAX) {
      return null
    }
    // One chart of the view, by its place (D0 v144); core checks that the view has it.
    const { component } = body
    if (component === undefined || component === null) return { conversationId, toolCallId }
    // A view holds six components at most (core's `MAX_COMPONENTS`).
    if (
      typeof component !== 'number' ||
      !Number.isInteger(component) ||
      component < 0 ||
      component > 5
    ) {
      return null
    }
    return { conversationId, toolCallId, component }
  }

  return {
    async GET(request: Request, ctx: Ctx): Promise<Response> {
      // A read: a link or a fetch of the page, with the session's cookie, writes nothing.
      const p = await prepare(request, ctx, false)
      if (!p.ok) return p.error
      if (p.target.kind !== 'pins' && p.target.kind !== 'pinpdf') {
        return refuse(405, 'method_not_allowed')
      }
      if (!pins) return refuse(404, 'not_found')
      const locale = localeOf(new URL(request.url).searchParams.get('locale'))
      const query = locale ? `?locale=${locale}` : ''
      if (p.target.kind === 'pins') {
        // The titles alone when asked (#510): the chat only needs which views are pinned. Core
        // fills each pin otherwise, and the chat waits no longer than a home would.
        const titles = new URL(request.url).searchParams.get('fill') === 'false'
        const list = titles ? `${query ? `${query}&` : '?'}fill=false` : query
        const answer = await call(`${base}/pins${list}`, {
          ...p.caller,
          signal: AbortSignal.timeout(PINS_TIMEOUT_MS),
        }).catch(() => null)
        return answer ? passJson(answer) : refuse(502, 'assistant_failed')
      }
      return passPdf(
        await call(`${base}/pins/${p.target.id}/pdf${query}`, {
          ...p.caller,
          signal: AbortSignal.timeout(PDF_TIMEOUT_MS),
        }).catch(() => null),
      )
    },

    async DELETE(request: Request, ctx: Ctx): Promise<Response> {
      const p = await prepare(request, ctx)
      if (!p.ok) return p.error
      if (p.target.kind !== 'pin') return refuse(405, 'method_not_allowed')
      if (!pins) return refuse(404, 'not_found')
      const answer = await call(`${base}/pins/${p.target.id}`, {
        ...p.caller,
        method: 'DELETE',
      }).catch(() => null)
      return answer ? passJson(answer) : refuse(502, 'assistant_failed')
    },

    async POST(request: Request, ctx: Ctx): Promise<Response> {
      const p = await prepare(request, ctx)
      if (!p.ok) return p.error
      if (p.target.kind === 'pin' || p.target.kind === 'pinpdf') {
        return refuse(405, 'method_not_allowed')
      }
      if (p.target.kind === 'pins' && !pins) return refuse(404, 'not_found')
      const body = await readBody(request)
      const view = body ? viewOf(body) : null
      if (!body || !view) return refuse(400, 'invalid')
      const locale = localeOf(body.locale)
      if (p.target.kind === 'pins') {
        const answer = await call(`${base}/pins`, {
          ...p.caller,
          method: 'POST',
          body: { ...view, ...(locale ? { locale } : {}) },
        }).catch(() => null)
        return answer ? passJson(answer) : refuse(502, 'assistant_failed')
      }
      return passPdf(
        await call(`${base}/views/pdf`, {
          ...p.caller,
          method: 'POST',
          // The answer's whole view: its PDF prints every chart.
          body: {
            conversationId: view.conversationId,
            toolCallId: view.toolCallId,
            ...(locale ? { locale } : {}),
          },
          signal: AbortSignal.timeout(PDF_TIMEOUT_MS),
        }).catch(() => null),
      )
    },
  }
}

/**
 * The portal's side of the video call's opening (INV-91, #395), mounted by the investor portal at
 * `/assistante/video/session`: `POST { conversationId?, locale }` → `core`'s
 * `POST /v1/investor/assistant/video-sessions`, with the caller's session, its answer relayed as
 * it came (`{ url, token, room, conversationId, endsAt }`, 429 `daily_cap`, 503
 * `video_unavailable`). The page asks it at the person's click only: `core` opens the room then
 * (the owner, 2 December 2026: no room opened in advance). The LiveKit token goes to the page,
 * which joins that room alone with it; the session's own token never leaves the server.
 */
/** How long the portal waits for `core` to open the room (LiveKit's API, the dispatch). */
export const VIDEO_OPEN_TIMEOUT_MS = 30_000

export function videoSessionRoute(call: Call = callCore) {
  return {
    async POST(request: Request): Promise<Response> {
      if (!sameOrigin(request)) return refuse(403, 'forbidden')
      const token = cookie(request, SESSION_COOKIE)
      if (!token) return refuse(401, 'unauthenticated')
      const body = await readBody(request)
      if (!body) return refuse(400, 'invalid')
      const locale = localeOf(body.locale)
      if (!locale) return refuse(400, 'invalid')
      const { conversationId } = body
      if (
        conversationId !== undefined &&
        (typeof conversationId !== 'string' || !UUID.test(conversationId))
      ) {
        return refuse(400, 'invalid')
      }
      const answer = await call('investor/assistant/video-sessions', {
        ...callerOf(request, token),
        method: 'POST',
        body: { locale, ...(conversationId ? { conversationId } : {}) },
        signal: AbortSignal.timeout(VIDEO_OPEN_TIMEOUT_MS),
      }).catch(() => null)
      if (!answer) return refuse(502, 'video_unavailable')
      const relayed = await passJson(answer)
      // The answer holds a token for the room: never kept by a cache.
      relayed.headers.set('cache-control', 'private, no-store')
      return relayed
    },
  }
}
