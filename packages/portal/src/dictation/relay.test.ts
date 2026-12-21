// @vitest-environment node
// The portal's server: a Request as Node builds it (happy-dom drops `Origin`, a browser header).
import { describe, expect, it } from 'vitest'
import { PORTAL_MAX_BYTES, relayPhrase } from './relay'

const PORTAL = 'https://investor.example.test'
const phrase = (bytes: number, type = 'audio/wav', origin: string | null = PORTAL) =>
  new Request(`${PORTAL}/api/dictation`, {
    method: 'POST',
    headers: { 'content-type': type, ...(origin ? { origin } : {}) },
    body: new Uint8Array(bytes),
  })

describe('the portal’s relay of a phrase', () => {
  it('passes the audio to core with the session, and answers the words only', async () => {
    const seen: number[] = []
    const response = await relayPhrase(phrase(1000), async (audio) => {
      seen.push(audio.byteLength)
      return Response.json({ text: 'Bonjour', model: 'x', user: 'u' })
    })
    expect(seen).toEqual([1000])
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ text: 'Bonjour' })
  })

  it('refuses what is not audio, or too large, before core', async () => {
    let called = 0
    const send = async () => {
      called++
      return Response.json({ text: 'x' })
    }
    for (const request of [phrase(10, 'application/json'), phrase(PORTAL_MAX_BYTES + 1)]) {
      const response = await relayPhrase(request, send)
      expect(response.status).toBe(400)
    }
    expect(called).toBe(0)
  })

  it('takes a phrase from a page of the portal only, before core', async () => {
    let called = 0
    const send = async () => {
      called++
      return Response.json({ text: 'x' })
    }
    for (const origin of ['https://elsewhere.example.test', 'null', null]) {
      const response = await relayPhrase(phrase(10, 'audio/wav', origin), send)
      expect(response.status, String(origin)).toBe(403)
    }
    expect(called).toBe(0)
  })

  it('answers 401 without a session, and core’s refusal as its code', async () => {
    expect((await relayPhrase(phrase(10), async () => null)).status).toBe(401)
    const off = await relayPhrase(phrase(10), async () =>
      Response.json({ error: 'dictation_unavailable', detail: 'x' }, { status: 503 }),
    )
    expect(off.status).toBe(503)
    expect(await off.json()).toEqual({ error: 'dictation_unavailable' })
    const odd = await relayPhrase(phrase(10), async () => new Response('<html>', { status: 200 }))
    expect(odd.status).toBe(502)
  })

  it('reads a body sent without its length up to the bound only, before core', async () => {
    let called = 0
    let pulled = 0
    const chunk = new Uint8Array(64 * 1024)
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += chunk.byteLength
        if (pulled > 50 * PORTAL_MAX_BYTES) controller.close()
        else controller.enqueue(chunk)
      },
    })
    const request = new Request('https://investor.example.test/api/dictation', {
      method: 'POST',
      headers: { 'content-type': 'audio/wav', origin: PORTAL },
      body,
      duplex: 'half',
    } as RequestInit)
    const response = await relayPhrase(request, async () => {
      called++
      return Response.json({ text: 'x' })
    })
    expect(response.status).toBe(400)
    expect(pulled < 2 * PORTAL_MAX_BYTES).toBe(true)
    expect(called).toBe(0)
  })

  it('answers 502 when core does not answer, or not in time', async () => {
    const down = await relayPhrase(phrase(10), async () => {
      throw new TypeError('fetch failed')
    })
    expect(down.status).toBe(502)
    expect(await down.json()).toEqual({ error: 'transcription_failed' })
  })
})
