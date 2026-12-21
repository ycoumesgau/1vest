import { ReadableStream } from 'node:stream/web'
import { llm } from '@livekit/agents'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Assistant } from './assistant.js'
import { readConfig } from './config.js'
import { type Job, type Parts, runSession, type SessionMessage, TURN_TOPIC } from './run.js'
import { texts } from './texts.generated.js'

const config = readConfig({
  MISTRAL_API_KEY: 'k-m',
  RUNWAYML_API_SECRET: 'k-r',
  VIDEO_AVATAR_ID: '7c1e2f40-5b6a-4d3e-9f80-1a2b3c4d5e6f',
  VIDEO_BRAIN: 'stub',
})

function rig(room = 'video-test-1', failStart = false, engines: Job['engines'] = {}) {
  const cleanups: (() => Promise<void>)[] = []
  const calls: { name: string; args: unknown }[] = []
  const said: string[] = []
  let ending: (() => void) | undefined
  const playout = new Promise<void>((resolve) => {
    ending = resolve
  })
  const parts: Parts = {
    mistral: (args) => {
      calls.push({ name: 'mistral', args })
      return { client: true }
    },
    stt: (args) => {
      calls.push({ name: 'stt', args })
      return 'stt'
    },
    tts: (args) => {
      calls.push({ name: 'tts', args })
      return 'tts'
    },
    hostedStt: (args) => {
      calls.push({ name: 'hostedStt', args })
      return 'hosted-stt'
    },
    hostedTts: (args) => {
      calls.push({ name: 'hostedTts', args })
      return 'hosted-tts'
    },
    wait: async (seconds) => void calls.push({ name: 'wait', args: seconds }),
    info: (message, fields) => void calls.push({ name: 'info', args: { message, fields } }),
    session: (args) => ({
      start: async (startArgs) => {
        calls.push({ name: 'session', args })
        calls.push({ name: 'start', args: startArgs })
        if (failStart) throw new Error('start failed')
      },
      say: (text) => {
        said.push(typeof text === 'string' ? text : '(stream)')
        return { waitForPlayout: () => playout, interrupt: () => {} }
      },
      interrupt: () => void calls.push({ name: 'interrupt', args: said.length }),
      raw: 'raw-session',
    }),
    avatar: (args) => {
      calls.push({ name: 'avatar', args })
      return {
        start: async (raw) => void calls.push({ name: 'avatar.start', args: raw }),
        ready: async () => void calls.push({ name: 'avatar.ready', args: said.length }),
      }
    },
  }
  const job: Job & {
    reasons: string[]
    published: SessionMessage[]
    topics: { topic: string; message: unknown }[]
  } = {
    room,
    locale: 'fr',
    engines,
    ticket: null,
    reasons: [],
    shutdown(reason) {
      this.reasons.push(reason)
    },
    onShutdown: (callback) => void cleanups.push(callback),
    published: [] as SessionMessage[],
    topics: [],
    publish(topic, message) {
      this.topics.push({ topic, message })
      if (topic === 'assistant.session') this.published.push(message as SessionMessage)
    },
  }
  return { calls, said, parts, job, cleanups, endPlayout: () => ending?.() }
}

/** Lets the promise callbacks queued by a playout run. */
const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve()
}

const args = (calls: { name: string; args: unknown }[], name: string) =>
  calls.find((call) => call.name === name)?.args

describe('a video session', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('wakes core as it opens, before Runway starts and the greeting plays', async () => {
    const asked: { url: string; method: string | undefined; at: number }[] = []
    const { calls, parts, job } = rig('video-1')
    job.ticket = {
      conversationId: '0f1e2d3c-4b5a-4968-8776-a5b4c3d2e1f0',
      turnToken: `vt1.eyJ1IjoxfQ.${'a'.repeat(43)}`,
    }
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
        asked.push({ url: String(url), method: init?.method, at: calls.length })
        return new Response(null, { status: 204 })
      }),
    )
    const core = readConfig({
      MISTRAL_API_KEY: 'k-m',
      RUNWAYML_API_SECRET: 'k-r',
      VIDEO_AVATAR_ID: '7c1e2f40-5b6a-4d3e-9f80-1a2b3c4d5e6f',
      VIDEO_BRAIN: 'core',
      CORE_URL: 'https://core.test',
      VIDEO_WORKER_SECRET: 's'.repeat(40),
    })
    await runSession(job, core, parts)
    expect(asked).toHaveLength(1)
    expect(asked[0]?.method).toBe('GET')
    expect(asked[0]?.url.endsWith('/spoken-turns')).toBe(true)
    // Asked before Runway's avatar starts.
    const avatarAt = calls.findIndex((call) => call.name === 'avatar.start')
    expect((asked[0]?.at ?? Infinity) <= avatarAt).toBe(true)
  })

  it('starts with recording off and says first that she is an AI', async () => {
    const { calls, said, parts, job } = rig()
    await runSession(job, config, parts)
    expect(args(calls, 'start')).toMatchObject({
      record: { audio: false, traces: false, logs: false, transcript: false },
      captions: true,
    })
    expect(said[0]).toBe(texts.fr['video_assistant.greeting'])
  })

  it('hears with Deepgram and speaks with Cartesia « Solène », both hosted by LiveKit, by default', async () => {
    const { calls, parts, job } = rig()
    await runSession(job, config, parts)
    expect(args(calls, 'hostedStt')).toEqual({ model: 'deepgram/nova-3', language: 'fr' })
    expect(args(calls, 'hostedTts')).toEqual({
      model: 'cartesia/sonic-3.6',
      voice: 'c9f95851-235c-458c-acfb-67cdb2558538',
      language: 'fr',
    })
    expect(calls.some((call) => call.name === 'stt' || call.name === 'tts')).toBe(false)
  })

  it('hands each hosted engine the owner’s key for its provider, when set, and no other', async () => {
    const { calls, parts, job } = rig()
    const keyed = readConfig({
      MISTRAL_API_KEY: 'k-m',
      RUNWAYML_API_SECRET: 'k-r',
      VIDEO_AVATAR_ID: '7c1e2f40-5b6a-4d3e-9f80-1a2b3c4d5e6f',
      VIDEO_BRAIN: 'stub',
      DEEPGRAM_API_KEY: 'k-d',
      CARTESIA_API_KEY: 'k-c',
    })
    await runSession(job, keyed, parts)
    expect(args(calls, 'hostedStt')).toEqual({
      model: 'deepgram/nova-3',
      language: 'fr',
      apiKey: 'k-d',
    })
    expect(args(calls, 'hostedTts')).toEqual({
      model: 'cartesia/sonic-3.6',
      voice: 'c9f95851-235c-458c-acfb-67cdb2558538',
      language: 'fr',
      apiKey: 'k-c',
    })
  })

  it('keeps the owner’s keys from a test room’s engines of other providers', async () => {
    const { calls, parts, job } = rig('video-test-1', false, {
      stt: 'assemblyai/assemblyai-stt-3-7-realtime-agent',
      tts: { model: 'gradium/default', voice: 'YhIHaAfQ0cQPDV9R' },
    })
    const keyed = readConfig({
      MISTRAL_API_KEY: 'k-m',
      RUNWAYML_API_SECRET: 'k-r',
      VIDEO_AVATAR_ID: '7c1e2f40-5b6a-4d3e-9f80-1a2b3c4d5e6f',
      VIDEO_BRAIN: 'stub',
      DEEPGRAM_API_KEY: 'k-d',
      CARTESIA_API_KEY: 'k-c',
    })
    await runSession(job, keyed, parts)
    expect(Object.hasOwn(args(calls, 'hostedStt') as object, 'apiKey')).toBe(false)
    expect(Object.hasOwn(args(calls, 'hostedTts') as object, 'apiKey')).toBe(false)
  })

  it('sends the voice to Mistral’s EU host when the settings name Voxtral, and Runway to its pinned host', async () => {
    const { calls, parts, job } = rig()
    const mistral = readConfig({
      MISTRAL_API_KEY: 'k-m',
      RUNWAYML_API_SECRET: 'k-r',
      VIDEO_AVATAR_ID: '7c1e2f40-5b6a-4d3e-9f80-1a2b3c4d5e6f',
      VIDEO_BRAIN: 'stub',
      VIDEO_STT_MODEL: 'voxtral-mini-transcribe-realtime-3',
      VIDEO_TTS_MODEL: 'voxtral-mini-tts-3',
    })
    await runSession(job, mistral, parts)
    expect(args(calls, 'mistral')).toEqual({
      apiKey: 'k-m',
      serverURL: 'https://api.eu.mistral.ai',
    })
    expect(args(calls, 'stt')).toMatchObject({
      model: 'voxtral-mini-transcribe-realtime-3',
      language: 'fr',
    })
    expect(args(calls, 'tts')).toMatchObject({
      model: 'voxtral-mini-tts-3',
      voice: 'voice_592',
      expressiveness: 3.5,
      phonemeHints: { je: ['ʒ', 'ə'], Je: ['ʒ', 'ə'] },
    })
    expect(args(calls, 'avatar')).toMatchObject({
      avatarId: '7c1e2f40-5b6a-4d3e-9f80-1a2b3c4d5e6f',
      apiUrl: 'https://api.dev.runwayml.com',
    })
    expect(args(calls, 'avatar.start')).toBe('raw-session')
  })

  it('greets once the avatar’s video is up and has settled, so the lips follow the sound', async () => {
    const { calls, said, parts, job } = rig()
    await runSession(job, config, parts)
    const order = calls.map((call) => call.name)
    expect(args(calls, 'avatar.ready')).toBe(0)
    expect(args(calls, 'wait')).toBe(3)
    expect(order.indexOf('avatar.ready')).toBeLessThan(order.indexOf('wait'))
    expect(said).toEqual([texts.fr['video_assistant.greeting']])
  })

  it('lets the brain answer only once the greeting is queued', async () => {
    const { calls, said, parts, job } = rig()
    let greetedDuringWait: boolean | undefined
    const agent = () => (args(calls, 'start') as { agent: Assistant }).agent
    parts.wait = async () => {
      greetedDuringWait = agent().greeted
    }
    await runSession(job, config, parts)
    expect(greetedDuringWait).toBe(false)
    expect(agent().greeted).toBe(true)
    expect(said[0]).toBe(texts.fr['video_assistant.greeting'])
  })

  it('says the greeting before the warning when the avatar is slow, and only once', async () => {
    vi.useFakeTimers()
    const { said, parts, job } = rig()
    let release: (() => void) | undefined
    const slow: Parts = {
      ...parts,
      avatar: (options) => ({
        ...parts.avatar(options),
        ready: () => new Promise<void>((resolve) => (release = resolve)),
      }),
    }
    const running = runSession(job, config, slow)
    await flush()
    vi.advanceTimersByTime(255_000)
    expect(said).toEqual([
      texts.fr['video_assistant.greeting'],
      texts.fr['video_assistant.warning'],
    ])
    release?.()
    await running
    expect(said.filter((line) => line === texts.fr['video_assistant.greeting']).length).toBe(1)
  })

  it('does not greet once the session has closed during the wait', async () => {
    const { calls, said, parts, job } = rig()
    let release: (() => void) | undefined
    parts.wait = () => new Promise<void>((resolve) => (release = resolve))
    const running = runSession(job, config, parts)
    await flush()
    await flush()
    const agent = (args(calls, 'start') as { agent: Assistant }).agent
    agent.onStopAccepted()
    release?.()
    await running
    expect(said).toEqual([texts.fr['video_assistant.closing']])
  })

  it('asks Mistral Small the family of the words, logging only the family and its delay', async () => {
    const { calls, parts, job } = rig()
    const models: string[] = []
    parts.mistral = () => ({
      chat: {
        complete: async (request: { model: string }) => {
          models.push(request.model)
          return { choices: [{ message: { content: '{"family":"figures"}' } }] }
        },
      },
    })
    await runSession(job, config, parts)
    const agent = (args(calls, 'start') as { agent: Assistant }).agent
    const family = await agent.mood('Combien vaut mon portefeuille ?', new AbortController().signal)
    expect(family).toBe('figures')
    expect(models).toEqual(['mistral-small-2603'])
    const logged = calls
      .filter((call) => call.name === 'info')
      .map((call) => call.args as { message: string; fields: unknown })
      .filter((line) => line.message === 'video-assistant: mood')
    expect(logged).toEqual([
      { message: 'video-assistant: mood', fields: { family: 'figures', ms: expect.any(Number) } },
    ])
  })

  it('uses the engines a test room asks for instead of the settings’', async () => {
    const { calls, parts, job } = rig('video-test-2', false, {
      stt: 'assemblyai/assemblyai-stt-3-7-realtime-agent',
      tts: { model: 'cartesia/sonic-3.6', voice: 'a249eaff-1e96-4d2c-b23b-12efa4f66f41' },
    })
    await runSession(job, config, parts)
    expect(args(calls, 'hostedStt')).toEqual({
      model: 'assemblyai/assemblyai-stt-3-7-realtime-agent',
      language: 'fr',
    })
    expect(args(calls, 'hostedTts')).toEqual({
      model: 'cartesia/sonic-3.6',
      voice: 'a249eaff-1e96-4d2c-b23b-12efa4f66f41',
      language: 'fr',
    })
    expect(args(calls, 'session')).toMatchObject({ stt: 'hosted-stt', tts: 'hosted-tts' })
    expect(calls.some((call) => call.name === 'stt' || call.name === 'tts')).toBe(false)
    const logged = calls.filter((call) => call.name === 'info').map((call) => call.args)
    expect(logged).toContainEqual({ message: 'video-assistant: test engines', fields: job.engines })
  })

  it('tells the room on `assistant.turn` once core holds a turn, in a room core opened', async () => {
    const { calls, parts, job } = rig('video-0f1e')
    job.ticket = {
      conversationId: '0f1e2d3c-4b5a-4968-8776-a5b4c3d2e1f0',
      turnToken: `vt1.eyJ1IjoxfQ.${'a'.repeat(43)}`,
    }
    const stream = [
      { type: 'tool-input-available', toolCallId: 'c2', toolName: 'render_view', input: {} },
      { type: 'tool-output-available', toolCallId: 'c2', output: { view: 1 } },
      { type: 'text-delta', id: 't', delta: 'Voici.' },
      { type: 'finish' },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            `${stream.map((c) => `data: ${JSON.stringify(c)}\n\n`).join('')}data: [DONE]\n\n`,
          ),
      ),
    )
    try {
      await runSession(
        job,
        readConfig({
          MISTRAL_API_KEY: 'k-m',
          RUNWAYML_API_SECRET: 'k-r',
          VIDEO_AVATAR_ID: '7c1e2f40-5b6a-4d3e-9f80-1a2b3c4d5e6f',
          VIDEO_BRAIN: 'core',
          CORE_URL: 'https://api.example.test',
          VIDEO_WORKER_SECRET: 's'.repeat(32),
        }),
        parts,
      )
      const agent = Object.assign((args(calls, 'start') as { agent: Assistant }).agent, {
        greeted: true,
      })
      const ctx = llm.ChatContext.empty()
      ctx.addMessage({ role: 'user', content: 'Où en est ma souscription ?' })
      for await (const _ of await agent.llmNode(ctx)) void _
      // The step line ends the reply; the words follow as a speech of their own.
      await vi.waitFor(() =>
        expect(job.topics.filter((t) => t.topic === TURN_TOPIC)).toEqual([
          { topic: TURN_TOPIC, message: { type: 'kept', views: ['c2'] } },
        ]),
      )
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('says the parts of an answer after a pause through the session, and none after the thanks', async () => {
    const { said, calls, parts, job } = rig()
    await runSession(job, config, parts)
    const agent = (args(calls, 'start') as { agent: Assistant }).agent
    expect(agent.speak(new ReadableStream<string>())).toBeDefined()
    expect(said.at(-1)).toBe('(stream)')
    const hush = vi.spyOn(agent, 'hush')
    agent.onStopAccepted()
    expect(hush).toHaveBeenCalledTimes(1)
    expect(said.at(-1)).toBe(texts.fr['video_assistant.closing'])
  })

  it('refuses to let the stub answer in a room core opened for a user', async () => {
    const { parts, job } = rig('video-0f1e')
    await expect(runSession(job, config, parts)).rejects.toThrow('test room')
  })

  it('lasts five minutes by default: warns 45 s before, closes with thanks 15 s before', async () => {
    vi.useFakeTimers()
    const { said, parts, job, calls } = rig()
    const t0 = Date.now()
    await runSession(job, config, parts)
    const endsAt = new Date(t0 + 300_000).toISOString()
    expect(config.VIDEO_SESSION_SECONDS).toBe(300)
    expect(job.published[0]).toEqual({ type: 'started', endsAt, seconds: 300 })
    vi.advanceTimersByTime(254_999)
    expect(said.includes(texts.fr['video_assistant.warning'])).toBe(false)
    vi.advanceTimersByTime(1)
    expect(said.at(-1)).toBe(texts.fr['video_assistant.warning'])
    expect(job.published[1]).toEqual({ type: 'ending', endsAt })
    vi.advanceTimersByTime(30_000)
    expect(said.at(-1)).toBe(texts.fr['video_assistant.closing'])
    // Whatever was still being said gives way to the thanks, which are not queued behind it.
    expect(args(calls, 'interrupt')).toBe(said.length - 1)
    expect(job.published[2]).toEqual({ type: 'closing', reason: 'time_over' })
    vi.advanceTimersByTime(14_999)
    expect(job.reasons).toEqual([])
    vi.advanceTimersByTime(1)
    // At the session's end, which is Runway's limit, the job ends even if the line has not.
    expect(job.reasons).toEqual(['session_time_over'])
  })

  it('counts the time from Runway’s start, where Runway’s own limit starts', async () => {
    vi.useFakeTimers()
    const { parts, job, said } = rig()
    const t0 = Date.now()
    const slow: Parts = {
      ...parts,
      session: (options) => {
        const inner = parts.session(options)
        return {
          ...inner,
          start: async (startOptions) => {
            vi.advanceTimersByTime(10_000)
            await inner.start(startOptions)
          },
        }
      },
    }
    await runSession(job, config, slow)
    expect(job.published[0]).toMatchObject({ endsAt: new Date(t0 + 300_000).toISOString() })
    vi.advanceTimersByTime(244_999)
    expect(said.includes(texts.fr['video_assistant.warning'])).toBe(false)
    vi.advanceTimersByTime(1)
    expect(said.at(-1)).toBe(texts.fr['video_assistant.warning'])
  })

  it('offers to stop once the warning is heard, closes at once on a yes, and only once', async () => {
    vi.useFakeTimers()
    const { said, parts, job, calls, endPlayout } = rig()
    await runSession(job, config, parts)
    const agent = (args(calls, 'start') as { agent: Assistant }).agent
    vi.advanceTimersByTime(255_000)
    // Said, not yet heard: an answer still playing may come before it.
    expect(agent.offeredToStop).toBe(false)
    endPlayout()
    await flush()
    expect(agent.offeredToStop).toBe(true)
    agent.onStopAccepted()
    agent.onStopAccepted()
    expect(said.at(-1)).toBe(texts.fr['video_assistant.closing'])
    expect(job.published.at(-1)).toEqual({ type: 'closing', reason: 'user_stopped' })
    await flush()
    expect(job.reasons).toEqual(['session_user_stopped'])
    vi.advanceTimersByTime(60_000)
    expect(said.filter((line) => line === texts.fr['video_assistant.closing']).length).toBe(1)
    // The closing line ended the job; the hard stop does not end it a second time.
    expect(job.reasons).toEqual(['session_user_stopped'])
  })

  it('ends the job when the user has left and the session can no longer speak', async () => {
    vi.useFakeTimers()
    const { parts, job } = rig()
    let gone = false
    const leaving: Parts = {
      ...parts,
      session: (options) => {
        const inner = parts.session(options)
        return {
          ...inner,
          say: (text, sayOptions) => {
            if (gone) throw new Error('AgentSession is not running')
            return inner.say(text, sayOptions)
          },
        }
      },
    }
    await runSession(job, config, leaving)
    gone = true
    expect(() => vi.advanceTimersByTime(255_000)).not.toThrow()
    expect(job.reasons).toEqual(['session_closed'])
  })

  it('ends the job when the session cannot start, so Runway stops billing', async () => {
    const { parts, job } = rig('video-test-1', true)
    await expect(runSession(job, config, parts)).rejects.toThrow('start failed')
    expect(job.reasons).toEqual(['session_start_failed'])
  })

  it('stops both clocks when the job ends, so neither the warning nor the closing line follows', async () => {
    vi.useFakeTimers()
    const { said, parts, job, cleanups, calls } = rig()
    await runSession(job, config, parts)
    const hush = vi.spyOn((args(calls, 'start') as { agent: Assistant }).agent, 'hush')
    for (const cleanup of cleanups) await cleanup()
    // Nor any part of an answer still being looked up.
    expect(hush).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(config.VIDEO_SESSION_SECONDS * 1000 + 30_000)
    expect(said.includes(texts.fr['video_assistant.warning'])).toBe(false)
    expect(said.includes(texts.fr['video_assistant.closing'])).toBe(false)
    expect(job.published.map((message) => message.type)).toEqual(['started'])
    expect(job.reasons).toEqual([])
  })
})
