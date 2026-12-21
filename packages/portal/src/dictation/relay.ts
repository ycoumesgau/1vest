/**
 * The portal's side of the dictation (dictation ADR): its route takes a phrase from its page
 * and passes it to `core` with the caller's session, which only the portal's server holds. It
 * keeps nothing and writes nothing of it.
 */

/** Above `core`'s own bound (30 s at 16 kHz): a coarse refusal before the body is read. */
export const PORTAL_MAX_BYTES = 1_000_000

const AUDIO = /^audio\/(wav|x-wav|wave)$/

/** The body up to `max` bytes, never more held in memory; null when it is larger. */
async function readCapped(request: Request, max: number): Promise<ArrayBuffer | null> {
  if (!request.body) return new ArrayBuffer(0)
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > max) {
      await reader.cancel().catch(() => undefined)
      return null
    }
    chunks.push(value)
  }
  const out = new Uint8Array(size)
  let at = 0
  for (const chunk of chunks) {
    out.set(chunk, at)
    at += chunk.byteLength
  }
  return out.buffer
}

/**
 * Relays one phrase, posted by a page of the portal itself (its `Origin`). `send` calls `core`'s `POST /v1/{audience}/dictation` with the session and
 * the body as `audio/wav`; null when the caller has no session. Only `{ text }` or `core`'s
 * error code is answered, so nothing else of `core`'s answer reaches the page.
 */
export async function relayPhrase(
  request: Request,
  send: (audio: ArrayBuffer) => Promise<Response | null>,
): Promise<Response> {
  // The portal's own page only: a browser sends `Origin` on every POST of a fetch.
  const origin = request.headers.get('origin')
  if (origin !== new URL(request.url).origin) {
    return Response.json({ error: 'forbidden' }, { status: 403 })
  }
  const type = (request.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase()
  if (!type || !AUDIO.test(type)) return Response.json({ error: 'invalid' }, { status: 400 })
  if (Number(request.headers.get('content-length') ?? '0') > PORTAL_MAX_BYTES) {
    return Response.json({ error: 'invalid' }, { status: 400 })
  }
  // Read up to the bound only: a body sent without its length is not held whole.
  const audio = await readCapped(request, PORTAL_MAX_BYTES)
  if (!audio) return Response.json({ error: 'invalid' }, { status: 400 })
  // `core` unreachable, or past the wait: the page says the connection cut.
  const answer = await send(audio).catch(() => undefined)
  if (answer === undefined) {
    return Response.json({ error: 'transcription_failed' }, { status: 502 })
  }
  if (!answer) return Response.json({ error: 'unauthenticated' }, { status: 401 })
  const body = (await answer.json().catch(() => null)) as { text?: unknown; error?: unknown } | null
  if (answer.ok && typeof body?.text === 'string') return Response.json({ text: body.text })
  const error = typeof body?.error === 'string' ? body.error : 'transcription_failed'
  return Response.json({ error }, { status: answer.ok ? 502 : answer.status })
}
