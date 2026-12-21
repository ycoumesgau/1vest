import { afterEach, describe, expect, it, vi } from 'vitest'
import { type Capture, type EngineParts, failureOf, sendTo, startDictation } from './engine'
import { feed, RATE_48K, sequence, silence, tone } from './testing'

type Event = string
const flush = () => new Promise((r) => setTimeout(r, 0))

/** A microphone and a route under the test's hand. */
function rig(options: { open?: 'ok' | Error; answers?: string[] } = {}) {
  const events: Event[] = []
  const sent: Uint8Array[] = []
  const answers: { resolve: (t: string) => void; reject: (e: Error) => void }[] = []
  let heard: ((s: Float32Array) => void) | null = null
  let lost: (() => void) | null = null
  let opened: ((c: Capture) => void) | null = null
  let closed = 0
  const parts: EngineParts = {
    open: (h, l) => {
      heard = h
      lost = l
      if (options.open instanceof Error) return Promise.reject(options.open)
      return new Promise((resolve) => {
        opened = resolve
        if (options.open === 'ok') resolve({ rate: RATE_48K, close: () => closed++ })
      })
    },
    send: (wav) => {
      sent.push(wav)
      return new Promise((resolve, reject) => answers.push({ resolve, reject }))
    },
  }
  const on = {
    heard: () => events.push('heard'),
    words: (t: string) => events.push(`words:${t}`),
    end: () => events.push('end'),
    failed: (why: string) => events.push(`failed:${why}`),
  }
  return {
    events,
    sent,
    answers,
    parts,
    on,
    speak: (samples: Float32Array) => feed((c) => heard?.(c), samples),
    lose: () => lost?.(),
    grant: () => opened?.({ rate: RATE_48K, close: () => closed++ }),
    closed: () => closed,
  }
}
const phrase = () => sequence(tone(0.8), silence(1))
const spoken = (events: Event[]) => events.filter((e) => e !== 'heard')

describe('the Voxtral engine', () => {
  it('sends each phrase as it ends, and writes the words in the order they were said', async () => {
    const r = rig({ open: 'ok' })
    const stop = startDictation(r.on, r.parts, 120)
    await flush()
    r.speak(sequence(phrase(), phrase()))
    expect(r.sent).toHaveLength(2)
    r.answers[1]?.resolve(' deuxième ')
    await flush()
    expect(spoken(r.events)).toEqual([])
    r.answers[0]?.resolve('Première')
    await flush()
    expect(spoken(r.events)).toEqual(['words:Première', 'words:deuxième'])
    stop()
    await flush()
    expect(spoken(r.events)).toEqual(['words:Première', 'words:deuxième', 'end'])
    expect(r.closed()).toBe(1)
  })

  it('tells the field a voice is heard, once a second at most, never in silence nor once stopped', async () => {
    const r = rig({ open: 'ok' })
    const stop = startDictation(r.on, r.parts, 120)
    await flush()
    r.speak(silence(3))
    expect(r.events).toEqual([])
    // Twelve seconds of speech in one breath: more than the field's ten seconds of silence.
    r.speak(tone(12))
    const told = r.events.filter((e) => e === 'heard').length
    expect(told >= 11 && told <= 13).toBe(true)
    r.speak(silence(5))
    expect(r.events.filter((e) => e === 'heard').length).toBe(told)
    stop()
    r.speak(tone(3))
    expect(r.events.filter((e) => e === 'heard').length).toBe(told)
  })

  it('stopped, closes the microphone, sends the phrase under way, gives its words, then ends', async () => {
    const r = rig({ open: 'ok' })
    const stop = startDictation(r.on, r.parts, 120)
    await flush()
    r.speak(sequence(silence(0.3), tone(1)))
    expect(r.sent).toHaveLength(0)
    stop()
    expect(r.closed()).toBe(1)
    expect(r.sent).toHaveLength(1)
    await flush()
    expect(spoken(r.events)).toEqual([])
    r.answers[0]?.resolve('les derniers mots')
    await flush()
    expect(spoken(r.events)).toEqual(['words:les derniers mots', 'end'])
    // The field's stop after the end, and what the microphone would still hear, do nothing.
    stop()
    r.speak(phrase())
    await flush()
    expect(spoken(r.events)).toEqual(['words:les derniers mots', 'end'])
    expect(r.sent).toHaveLength(1)
  })

  it('writes nothing for an empty answer, and ends at once with nothing said', async () => {
    const r = rig({ open: 'ok' })
    const stop = startDictation(r.on, r.parts, 120)
    await flush()
    r.speak(phrase())
    r.answers[0]?.resolve('   ')
    stop()
    await flush()
    expect(spoken(r.events)).toEqual(['end'])
  })

  it('stops by itself at the longest dictation, with the last words', async () => {
    const r = rig({ open: 'ok' })
    startDictation(r.on, r.parts, 3)
    await flush()
    r.speak(sequence(silence(1), tone(2.5)))
    expect(r.closed()).toBe(1)
    expect(r.sent).toHaveLength(1)
    r.answers[0]?.resolve('Jusqu’au bout')
    await flush()
    expect(spoken(r.events)).toEqual(['words:Jusqu’au bout', 'end'])
  })

  it('closes a microphone granted after the stop, and ends', async () => {
    const r = rig()
    const stop = startDictation(r.on, r.parts, 120)
    stop()
    await flush()
    expect(spoken(r.events)).toEqual(['end'])
    r.grant()
    await flush()
    expect(r.closed()).toBe(1)
    r.speak(phrase())
    expect(r.sent).toHaveLength(0)
  })

  it('says the microphone refused, or missing, from the browser’s error', async () => {
    for (const [name, why] of [
      ['NotAllowedError', 'refused'],
      ['SecurityError', 'refused'],
      ['NotFoundError', 'missing'],
      ['NotReadableError', 'missing'],
      ['OverconstrainedError', 'missing'],
    ] as const) {
      const error = Object.assign(new Error(name), { name })
      expect(failureOf(error), name).toBe(why)
      const r = rig({ open: error })
      startDictation(r.on, r.parts, 120)
      await flush()
      expect(r.events, name).toEqual([`failed:${why}`])
    }
  })

  it('says the microphone missing when it goes away, and stops', async () => {
    const r = rig({ open: 'ok' })
    const stop = startDictation(r.on, r.parts, 120)
    await flush()
    r.lose()
    expect(spoken(r.events)).toEqual(['failed:missing'])
    expect(r.closed()).toBe(1)
    stop()
    await flush()
    expect(spoken(r.events)).toEqual(['failed:missing'])
  })

  it('says the connection cut when a phrase fails, keeps the words before it, and stops', async () => {
    const r = rig({ open: 'ok' })
    const stop = startDictation(r.on, r.parts, 120)
    await flush()
    r.speak(sequence(phrase(), phrase(), phrase()))
    r.answers[0]?.resolve('Bonjour')
    r.answers[1]?.reject(new Error('dictation 502'))
    r.answers[2]?.resolve('jamais écrit')
    await flush()
    expect(spoken(r.events)).toEqual(['words:Bonjour', 'failed:cut'])
    expect(r.closed()).toBe(1)
    stop()
    r.speak(phrase())
    await flush()
    expect(spoken(r.events)).toEqual(['words:Bonjour', 'failed:cut'])
    expect(r.sent).toHaveLength(3)
  })
})

describe('the phrase sent to the portal', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })
  const route = (answer: (init: RequestInit) => Promise<Response>) => {
    const calls: { url: string; init: RequestInit }[] = []
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push({ url, init })
      return answer(init)
    })
    return calls
  }

  it('posts the WAV to the portal’s own route, with its cookie, and gives the words', async () => {
    const calls = route(async () => Response.json({ text: 'Bonjour' }))
    const wav = new Uint8Array([1, 2, 3])
    expect(await sendTo('/api/dictation')(wav)).toBe('Bonjour')
    const [call] = calls
    expect(call?.url).toBe('/api/dictation')
    expect(call?.init.method).toBe('POST')
    expect(new Headers(call?.init.headers).get('content-type')).toBe('audio/wav')
    expect(call?.init.credentials).toBe('same-origin')
    const body = call?.init.body as Blob
    expect(new Uint8Array(await body.arrayBuffer())).toEqual(wav)
  })

  it('rejects a refusal of the route, so the field says the connection cut', async () => {
    for (const status of [401, 502, 503]) {
      route(async () => Response.json({ error: 'x' }, { status }))
      await expect(sendTo('/api/dictation')(new Uint8Array(1))).rejects.toThrow(`${status}`)
    }
  })

  it('rejects a phrase that does not come back in time', async () => {
    route(
      (init) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(init.signal?.reason))
        }),
    )
    await expect(sendTo('/api/dictation', 30)(new Uint8Array(1))).rejects.toBeDefined()
  })
})
