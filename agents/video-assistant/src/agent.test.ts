import { EventEmitter } from 'node:events'
import { RoomEvent, TrackKind } from '@livekit/rtc-node'
import { describe, expect, it, vi } from 'vitest'
import {
  AGENT_NAME,
  AVATAR_VIDEO_TIMEOUT_SECONDS,
  type LIBRARIES,
  makeParts,
  PARTICIPANT_WAIT_SECONDS,
  publisher,
  userOrLeave,
  videoFrom,
  withinSeconds,
} from './agent.js'
import { BrainSlot } from './assistant.js'

const seen: Record<string, unknown[]> = {}
const note = (name: string, value: unknown) => {
  seen[name] = [...(seen[name] ?? []), value]
}

class Fake {
  constructor(
    public name: string,
    public options: unknown,
  ) {
    note(name, options)
  }
}

const libs = {
  Mistral: class extends Fake {
    constructor(options: unknown) {
      super('mistral', options)
    }
  },
  STT: class extends Fake {
    constructor(options: unknown) {
      super('stt', options)
    }
  },
  TTS: class extends Fake {
    constructor(options: unknown) {
      super('tts', options)
    }
  },
  AgentSession: class extends Fake {
    constructor(options: unknown) {
      super('session', options)
    }
    start(options: unknown) {
      note('session.start', options)
      return Promise.resolve()
    }
    on(name: string, listener: (event: unknown) => void) {
      note('session.on', { name, listener })
      return this
    }
    interrupt(options: unknown) {
      note('session.interrupt', options)
      throw new Error('AgentSession is not running')
    }
  },
  AvatarSession: class extends Fake {
    readonly avatarIdentity = 'runway-avatar-agent'
    constructor(options: unknown) {
      super('avatar', options)
    }
    start(raw: unknown, room: unknown) {
      note('avatar.start', { raw, room })
      return Promise.resolve()
    }
  },
  TurnDetector: class extends Fake {
    constructor(options: unknown) {
      super('turnDetector', options)
    }
  },
  HostedSTT: class extends Fake {
    constructor(options: unknown) {
      super('hostedStt', options)
    }
  },
  HostedTTS: class extends Fake {
    constructor(options: unknown) {
      super('hostedTts', options)
    }
  },
  DirectSTT: class extends Fake {
    constructor(options: unknown) {
      super('directStt', options)
    }
  },
  DirectTTS: class extends Fake {
    constructor(options: unknown) {
      super('directTts', options)
    }
  },
  info: (message: string, fields: object) => note('info', { message, fields }),
} as unknown as typeof LIBRARIES

describe('the worker', () => {
  it('is dispatched explicitly, under the name core asks for', () => {
    expect(AGENT_NAME).toBe('video-assistant')
  })

  it('hands both speech engines the client it is given, never a client of their own', () => {
    const room = { name: 'video-test-1' } as never
    const parts = makeParts(room, 'vad' as never, libs)
    const client = parts.mistral({ apiKey: 'k', serverURL: 'https://api.eu.mistral.ai' })
    parts.stt({ model: 'm', language: 'fr', client })
    parts.tts({
      model: 'm',
      voice: 'v',
      expressiveness: 3.5,
      phonemeHints: { je: ['ʒ', 'ə'] },
      client,
    })
    expect(seen.mistral?.[0]).toHaveProperty('serverURL', 'https://api.eu.mistral.ai')
    expect(seen.stt?.[0]).toHaveProperty('client', client)
    expect(seen.stt?.[0]).toHaveProperty('turnDetection', null)
    expect(seen.stt?.[0]).toHaveProperty('targetStreamingDelayMs', 240)
    expect(seen.tts?.[0]).toHaveProperty('client', client)
    expect(seen.tts?.[0]).toHaveProperty('useRealtime', false)
    expect(seen.tts?.[0]).toHaveProperty('expressiveness', 3.5)
    expect(seen.tts?.[0]).toHaveProperty('phonemeHints', { je: ['ʒ', 'ə'] })
  })

  it('passes recording, captions and the room to LiveKit, and asks the brain once a turn', async () => {
    const room = { name: 'video-test-1' } as never
    const parts = makeParts(room, 'vad' as never, libs)
    const session = parts.session({ stt: 's', tts: 't', llm: new BrainSlot() })
    const record = { audio: false, traces: false, logs: false, transcript: false }
    await session.start({ agent: 'agent' as never, record, captions: true })
    expect(seen['session.start']?.[0]).toEqual({
      agent: 'agent',
      room,
      record,
      outputOptions: { transcriptionEnabled: true },
    })
    expect(seen.session?.[0]).toMatchObject({
      vad: 'vad',
      turnHandling: {
        preemptiveGeneration: { enabled: false },
        endpointing: { mode: 'fixed', minDelay: 1200, maxDelay: 4000 },
      },
    })
    const created = seen.session?.[0] as { turnHandling: { turnDetection: Fake } } | undefined
    expect(created?.turnHandling.turnDetection.name).toBe('turnDetector')
    expect(created?.turnHandling.turnDetection.options).toEqual({
      version: 'v1',
      baseUrl: 'https://agent-gateway.livekit.cloud/v1',
    })
  })

  it('gives Runway its options as they are and attaches it to the room', async () => {
    const room = { name: 'video-test-1' } as never
    const parts = makeParts(room, 'vad' as never, libs)
    const options = {
      avatarId: 'a',
      apiKey: 'k',
      apiUrl: 'https://api.dev.runwayml.com',
      maxDuration: 300,
    }
    await parts.avatar(options).start('raw')
    expect(seen.avatar?.[0]).toEqual(options)
    expect(seen['avatar.start']?.[0]).toEqual({ raw: 'raw', room })
  })

  it('builds the hosted engines LiveKit names, on its pinned gateway', () => {
    const parts = makeParts({ name: 'video-test-1' } as never, 'vad' as never, libs)
    parts.hostedStt({ model: 'deepgram/nova-3', language: 'fr' })
    parts.hostedTts({ model: 'cartesia/sonic-3.6', voice: 'v', language: 'fr' })
    const gateway = { baseURL: 'https://agent-gateway.livekit.cloud/v1' }
    expect(seen.hostedStt?.[0]).toEqual({ model: 'deepgram/nova-3', language: 'fr', ...gateway })
    expect(seen.hostedTts?.[0]).toEqual({
      model: 'cartesia/sonic-3.6',
      voice: 'v',
      language: 'fr',
      ...gateway,
      disableSystemDefaultFallback: true,
    })
  })

  it('calls Deepgram on its EU host and Cartesia directly with the owner’s keys, off the gateway', () => {
    const parts = makeParts({ name: 'video-test-1' } as never, 'vad' as never, libs)
    const gateway = () => (seen.hostedStt?.length ?? 0) + (seen.hostedTts?.length ?? 0)
    const before = gateway()
    parts.hostedStt({ model: 'deepgram/nova-3', language: 'fr', apiKey: 'k-d' })
    parts.hostedTts({ model: 'cartesia/sonic-3.6', voice: 'v', language: 'fr', apiKey: 'k-c' })
    expect(seen.directStt?.at(-1)).toEqual({
      apiKey: 'k-d',
      model: 'nova-3',
      language: 'fr',
      baseUrl: 'wss://api.eu.deepgram.com',
      mipOptOut: true,
    })
    expect(seen.directTts?.at(-1)).toEqual({
      apiKey: 'k-c',
      model: 'sonic-3.6',
      voice: 'v',
      language: 'fr',
      baseUrl: 'https://api.cartesia.ai',
    })
    expect(gateway()).toBe(before)
  })

  it('never hands a key to another provider’s model: those stay on the gateway, keyless', () => {
    const parts = makeParts({ name: 'video-test-1' } as never, 'vad' as never, libs)
    const direct = () => (seen.directStt?.length ?? 0) + (seen.directTts?.length ?? 0)
    const before = direct()
    parts.hostedStt({
      model: 'assemblyai/assemblyai-stt-3-7-realtime-agent',
      language: 'fr',
      apiKey: 'k-d',
    })
    parts.hostedTts({ model: 'gradium/default', voice: 'v', language: 'fr', apiKey: 'k-c' })
    expect(direct()).toBe(before)
    expect(JSON.stringify([seen.hostedStt?.at(-1), seen.hostedTts?.at(-1)]).includes('k-')).toBe(
      false,
    )
  })

  it('waits for the avatar’s video, not its audio nor another participant’s video', async () => {
    const room = Object.assign(new EventEmitter(), { remoteParticipants: new Map() })
    let ready = false
    void videoFrom(room as never, 'runway-avatar-agent', 60).then(() => {
      ready = true
    })
    const flush = () => new Promise((resolve) => setTimeout(resolve, 0))
    room.emit(
      RoomEvent.TrackPublished,
      { kind: TrackKind.KIND_AUDIO },
      { identity: 'runway-avatar-agent' },
    )
    room.emit(RoomEvent.TrackPublished, { kind: TrackKind.KIND_VIDEO }, { identity: 'tester' })
    room.emit(RoomEvent.TrackPublished, { kind: TrackKind.KIND_VIDEO }, undefined)
    await flush()
    expect(ready).toBe(false)
    room.emit(
      RoomEvent.TrackPublished,
      { kind: TrackKind.KIND_VIDEO },
      { identity: 'runway-avatar-agent' },
    )
    await flush()
    expect(ready).toBe(true)
    expect(room.listenerCount(RoomEvent.TrackPublished)).toBe(0)
  })

  it('waits for the avatar Runway names, through the avatar part', async () => {
    const room = Object.assign(new EventEmitter(), {
      name: 'video-test-1',
      remoteParticipants: new Map(),
    })
    const parts = makeParts(room as never, 'vad' as never, libs)
    let ready = false
    void parts
      .avatar({
        avatarId: 'a',
        apiKey: 'k',
        apiUrl: 'https://api.dev.runwayml.com',
        maxDuration: 300,
      })
      .ready()
      .then(() => {
        ready = true
      })
    room.emit(
      RoomEvent.TrackPublished,
      { kind: TrackKind.KIND_VIDEO },
      { identity: 'runway-avatar-agent' },
    )
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(ready).toBe(true)
  })

  it('keeps waiting when the avatar has published only its audio so far', async () => {
    const room = Object.assign(new EventEmitter(), {
      remoteParticipants: new Map([
        [
          'runway-avatar-agent',
          { trackPublications: new Map([['a', { kind: TrackKind.KIND_AUDIO }]]) },
        ],
      ]),
    })
    let ready = false
    void videoFrom(room as never, 'runway-avatar-agent', 60).then(() => {
      ready = true
    })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(ready).toBe(false)
    room.emit(
      RoomEvent.TrackPublished,
      { kind: TrackKind.KIND_VIDEO },
      { identity: 'runway-avatar-agent' },
    )
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(ready).toBe(true)
  })

  it('does not wait for a video already published, and gives up at the time limit', async () => {
    const published = {
      remoteParticipants: new Map([
        [
          'runway-avatar-agent',
          { trackPublications: new Map([['t', { kind: TrackKind.KIND_VIDEO }]]) },
        ],
      ]),
      on: () => {
        throw new Error('should not listen')
      },
    }
    await videoFrom(published as never, 'runway-avatar-agent', 60)
    vi.useFakeTimers()
    const empty = Object.assign(new EventEmitter(), { remoteParticipants: new Map() })
    const waiting = videoFrom(empty as never, 'runway-avatar-agent', 15)
    vi.advanceTimersByTime(15_000)
    await waiting
    vi.useRealTimers()
  })

  it('gives the avatar’s video fifteen seconds by default', async () => {
    expect(AVATAR_VIDEO_TIMEOUT_SECONDS).toBe(15)
    vi.useFakeTimers()
    const empty = Object.assign(new EventEmitter(), { remoteParticipants: new Map() })
    let done = false
    void videoFrom(empty as never, 'runway-avatar-agent').then(() => {
      done = true
    })
    await vi.advanceTimersByTimeAsync(14_999)
    expect(done).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(done).toBe(true)
    vi.useRealTimers()
  })

  it('waits a minute at most for its user, so an empty room does not use agent minutes', async () => {
    expect(PARTICIPANT_WAIT_SECONDS).toBe(60)
    expect(await withinSeconds(Promise.resolve('user'), 60)).toBe('user')
    vi.useFakeTimers()
    const waiting = withinSeconds(new Promise(() => {}), 60)
    vi.advanceTimersByTime(60_000)
    expect(await waiting).toBeUndefined()
    vi.useRealTimers()
  })

  it('leaves an empty room after a minute, and stays with a user who came', async () => {
    const reasons: string[] = []
    const shutdown = (reason: string) => void reasons.push(reason)
    expect(await userOrLeave({ waitForParticipant: async () => 'user', shutdown })).toBe('user')
    expect(reasons).toEqual([])
    vi.useFakeTimers()
    const waiting = userOrLeave({ waitForParticipant: () => new Promise(() => {}), shutdown })
    vi.advanceTimersByTime(59_000)
    await Promise.resolve()
    expect(reasons).toEqual([])
    vi.advanceTimersByTime(1_000)
    expect(await waiting).toBeUndefined()
    expect(reasons).toEqual(['no_participant'])
    vi.useRealTimers()
  })

  it('interrupts by force before the closing line, and shrugs at a session already gone', () => {
    const parts = makeParts({ name: 'video-test-1' } as never, 'vad' as never, libs)
    const session = parts.session({ stt: 's', tts: 't', llm: new BrainSlot() })
    expect(() => session.interrupt()).not.toThrow()
    expect(seen['session.interrupt']?.[0]).toEqual({ force: true })
  })

  it('publishes the session’s messages as JSON on a reliable topic, to the user only', async () => {
    const sent: { data: Uint8Array; options: unknown }[] = []
    const local = {
      publishData: async (data: Uint8Array, options: unknown) => void sent.push({ data, options }),
    }
    publisher(local, 'user-1')('assistant.session', { type: 'closing', reason: 'time_over' })
    expect(sent[0]?.options).toEqual({
      topic: 'assistant.session',
      reliable: true,
      destination_identities: ['user-1'],
    })
    expect(JSON.parse(new TextDecoder().decode(sent[0]?.data))).toEqual({
      type: 'closing',
      reason: 'time_over',
    })
  })

  it('logs a failed publish instead of throwing, and publishes nothing before the room is joined', async () => {
    const warned: unknown[] = []
    const warn = (message: string, fields: object) => void warned.push({ message, fields })
    const failing = { publishData: () => Promise.reject(new Error('gone')) }
    publisher(
      failing,
      'user-1',
      warn,
    )('assistant.session', { type: 'closing', reason: 'time_over' })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(warned).toEqual([
      { message: 'video-assistant: publish failed', fields: { error: 'Error: gone' } },
    ])
    expect(() =>
      publisher(undefined, 'user-1')('assistant.session', { type: 'closing', reason: 'time_over' }),
    ).not.toThrow()
  })

  it('logs each step’s delay from LiveKit’s metrics, in numbers only, with LiveKit’s logger', () => {
    makeParts({ name: 'video-test-1' } as never, 'vad' as never, libs).session({
      stt: 's',
      tts: 't',
      llm: new BrainSlot(),
    })
    const listened = seen['session.on']?.at(-1) as {
      name: string
      listener: (event: unknown) => void
    }
    expect(listened.name).toBe('metrics_collected')
    const before = seen.info?.length ?? 0
    listened.listener({ metrics: { type: 'tts_metrics', ttfbMs: 420, durationMs: 1300 } })
    listened.listener({ metrics: { type: 'vad_metrics' } })
    expect(seen.info?.slice(before)).toEqual([
      {
        message: 'video-assistant: timing',
        fields: { step: 'tts', ttfbMs: 420, durationMs: 1300 },
      },
    ])
  })
})
