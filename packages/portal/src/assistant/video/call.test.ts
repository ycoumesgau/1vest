// @vitest-environment happy-dom
// The video call's state machine (#395), LiveKit faked: what is asked of `core`, in what order the
// room is joined, and what the worker's topics do to the snapshot.
import { describe, expect, it } from 'vitest'
import {
  type CallDeps,
  type CallRoom,
  JOIN_TIMEOUT_MS,
  type Microphone,
  OVERRUN_MS,
  type RemoteMedia,
  type RoomSignals,
  SESSION_TOPIC,
  type Snapshot,
  TURN_TOPIC,
  VideoCall,
} from './call'

const CONVERSATION = '0f1e2d3c-4b5a-4968-8776-a5b4c3d2e1f0'
const OPENED = {
  url: 'wss://claire.example.livekit.cloud',
  token: 'room-token',
  room: 'video-abc',
  conversationId: CONVERSATION,
  endsAt: '2026-12-05T10:05:00.000Z',
}

type Fake = {
  call: VideoCall
  snapshots: Snapshot[]
  log: string[]
  kept: string[][]
  signals: () => RoomSignals
  timers: { ms: number; run: () => void; cleared: boolean }[]
  microphone: Microphone & { stopped: boolean; muted: boolean }
  allowed: string[][]
  release: () => void
}

function fake(
  options: {
    microphone?: 'refused' | 'missing' | 'busy' | 'broken'
    permission?: 'granted' | 'denied' | 'prompt' | null
    open?: { status: number; body: unknown } | 'down'
    connect?: 'fails'
    /** Held until `release()`: the browser's prompt, or core opening the room. */
    hold?: 'microphone' | 'open'
  } = {},
): Fake {
  const log: string[] = []
  const snapshots: Snapshot[] = []
  const kept: string[][] = []
  const timers: Fake['timers'] = []
  const allowed: string[][] = []
  let signals: RoomSignals | null = null
  let release = () => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  const microphone = {
    stopped: false,
    muted: false,
    mute() {
      this.muted = true
    },
    unmute() {
      this.muted = false
    },
    stop() {
      this.stopped = true
      log.push('microphone stopped')
    },
  }
  const deps: CallDeps = {
    microphone: async () => {
      log.push('microphone')
      if (options.hold === 'microphone') await held
      if (options.microphone === 'refused') throw new DOMException('denied', 'NotAllowedError')
      if (options.microphone === 'missing') throw new DOMException('none', 'NotFoundError')
      if (options.microphone === 'busy') throw new DOMException('busy', 'NotReadableError')
      if (options.microphone === 'broken') throw new TypeError('no media devices')
      return microphone
    },
    permission: async () => {
      log.push('permission')
      return options.permission === undefined ? 'prompt' : options.permission
    },
    open: async (body) => {
      log.push(`open ${JSON.stringify(body)}`)
      if (options.hold === 'open') await held
      if (options.open === 'down') throw new TypeError('fetch failed')
      return options.open ?? { status: 201, body: OPENED }
    },
    room: (s) => {
      signals = s
      const room: CallRoom = {
        connect: async (url, token) => {
          log.push(`connect ${url} ${token}`)
          if (options.connect === 'fails') throw new Error('no')
        },
        allowSubscribers: (identities) => {
          allowed.push(identities)
          log.push(`allow ${identities.join(',')}`)
        },
        publish: async () => {
          log.push('publish')
        },
        startAudio: async () => {
          log.push('startAudio')
        },
        disconnect: async () => {
          log.push('disconnect')
        },
      }
      return room
    },
    now: () => Date.parse('2026-12-05T10:00:00.000Z'),
    setTimer: (run, ms) => {
      const timer = { ms, run, cleared: false }
      timers.push(timer)
      return timer
    },
    clearTimer: (timer) => {
      ;(timer as { cleared: boolean }).cleared = true
    },
  }
  const call = new VideoCall(
    deps,
    (s) => snapshots.push(s),
    (views) => kept.push(views),
  )
  return {
    call,
    snapshots,
    log,
    kept,
    timers,
    microphone,
    allowed,
    release: () => release(),
    signals: () => {
      if (!signals) throw new Error('no room')
      return signals
    },
  }
}

const bytes = (value: object) => new TextEncoder().encode(JSON.stringify(value))

/** A started call: the worker joined and said `started`. */
async function running(f = fake()) {
  await f.call.start(CONVERSATION, 'fr')
  f.signals().participant({ identity: 'agent-1', agent: true, state: 'listening' })
  f.signals().data(SESSION_TOPIC, bytes({ type: 'started', endsAt: OPENED.endsAt, seconds: 300 }))
  return f
}

function media(kind: 'audio' | 'video') {
  const element = document.createElement(kind)
  const seen = { attached: [] as HTMLMediaElement[], detached: 0 }
  const track: RemoteMedia = {
    kind,
    attach: (target) => {
      const used = target ?? element
      seen.attached.push(used)
      return used
    },
    detach: () => {
      seen.detached += 1
      return [element]
    },
  }
  return { track, element, seen }
}

describe('the start of a call', () => {
  it('asks the microphone before core, so a refused microphone opens no room', async () => {
    const f = fake({ microphone: 'refused' })
    await f.call.start(CONVERSATION, 'fr')
    expect(f.log).toEqual(['microphone', 'permission'])
    expect(f.call.snapshot.phase).toBe('failed')
    expect(f.call.snapshot.failure).toBe('mic-refused')
  })

  it('opens no room when the call is cancelled while the browser asks for the microphone', async () => {
    const f = fake({ hold: 'microphone' })
    const started = f.call.start(CONVERSATION, 'fr')
    await f.call.end()
    f.release()
    await started
    expect(f.log.some((line) => line.startsWith('open'))).toBe(false)
    expect(f.microphone.stopped).toBe(true)
    expect(f.call.snapshot.phase).toBe('ended')
  })

  it('joins no room when the call is cancelled while core opens it', async () => {
    const f = fake({ hold: 'open' })
    const started = f.call.start(CONVERSATION, 'fr')
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(f.log.some((line) => line.startsWith('open'))).toBe(true)
    await f.call.end()
    f.release()
    await started
    expect(f.log.some((line) => line.startsWith('connect'))).toBe(false)
    expect(f.microphone.stopped).toBe(true)
    expect(f.call.snapshot.phase).toBe('ended')
  })

  it('tells a refusal kept, no microphone, one busy elsewhere, and another failure apart (#712, #717)', async () => {
    const cases = [
      [{ microphone: 'refused', permission: 'denied' }, 'mic-blocked'],
      [{ microphone: 'refused', permission: 'prompt' }, 'mic-refused'],
      [{ microphone: 'refused', permission: null }, 'mic-refused'],
      [{ microphone: 'missing' }, 'mic-missing'],
      [{ microphone: 'busy' }, 'mic-busy'],
      [{ microphone: 'broken' }, 'start'],
    ] as const
    for (const [options, failure] of cases) {
      const f = fake(options)
      await f.call.start(CONVERSATION, 'fr')
      expect([options, f.call.snapshot.failure]).toEqual([options, failure])
      expect(f.log.some((line) => line.startsWith('open'))).toBe(false)
    }
  })

  it('reads the permission again on « J’ai autorisé le micro », with no room asked', async () => {
    const blocked = fake({ microphone: 'refused', permission: 'denied' })
    await blocked.call.microphoneAllowed(CONVERSATION, 'fr')
    expect(blocked.log).toEqual(['permission'])
    expect(blocked.call.snapshot.failure).toBe('mic-still')
    // The browser cannot say: the microphone is asked, and a refusal again is still a block.
    const unknown = fake({ microphone: 'refused', permission: null })
    await unknown.call.microphoneAllowed(CONVERSATION, 'fr')
    expect(unknown.call.snapshot.failure).toBe('mic-still')
    const allowed = fake({ permission: 'granted' })
    await allowed.call.microphoneAllowed(CONVERSATION, 'fr')
    expect(allowed.call.snapshot.phase).toBe('connecting')
    expect(allowed.log.some((line) => line.startsWith('open'))).toBe(true)
  })

  it('asks core for the room in the conversation in progress, or a new one', async () => {
    const f = fake()
    await f.call.start(CONVERSATION, 'en')
    expect(f.log[1]).toBe(`open {"conversationId":"${CONVERSATION}","locale":"en"}`)
    const g = fake()
    await g.call.start(null, 'fr')
    expect(g.log[1]).toBe('open {"locale":"fr"}')
  })

  it('lets only the assistant hear the microphone, set before it is published', async () => {
    const f = fake()
    await f.call.start(CONVERSATION, 'fr')
    expect(f.log).toEqual([
      'microphone',
      `open {"conversationId":"${CONVERSATION}","locale":"fr"}`,
      `connect ${OPENED.url} ${OPENED.token}`,
      'allow ',
      'publish',
      'startAudio',
    ])
    expect(f.call.snapshot.phase).toBe('connecting')
    // The worker joins: it alone is allowed; Runway's participant, which is no worker, is not.
    f.signals().participant({ identity: 'runway-avatar', agent: false })
    f.signals().participant({ identity: 'agent-1', agent: true, state: 'initializing' })
    expect(f.allowed.at(-1)).toEqual(['agent-1'])
    expect(f.allowed.some((list) => list.includes('runway-avatar'))).toBe(false)
  })

  it('is capped on core’s 429 for the video sessions, and gives the microphone back', async () => {
    const f = fake({
      open: { status: 429, body: { error: 'daily_cap', feature: 'video_sessions' } },
    })
    await f.call.start(CONVERSATION, 'fr')
    expect(f.call.snapshot.phase).toBe('capped')
    expect(f.microphone.stopped).toBe(true)
    expect(f.log.some((line) => line.startsWith('connect'))).toBe(false)
  })

  it('fails, with no minute counted, when core refuses or cannot be reached', async () => {
    for (const open of [
      { status: 503, body: { error: 'video_unavailable' } },
      { status: 429, body: { error: 'daily_cap', feature: 'assistant_turns' } },
      { status: 201, body: { ...OPENED, url: 'https://not-a-room' } },
      'down' as const,
    ]) {
      const f = fake({ open })
      await f.call.start(CONVERSATION, 'fr')
      expect(f.call.snapshot.phase).toBe('failed')
      expect(f.call.snapshot.failure).toBe('start')
      expect(f.microphone.stopped).toBe(true)
    }
  })

  it('fails and leaves the room when the room cannot be joined', async () => {
    const f = fake({ connect: 'fails' })
    await f.call.start(CONVERSATION, 'fr')
    expect(f.call.snapshot.phase).toBe('failed')
    expect(f.log).toContain('disconnect')
    expect(f.log).not.toContain('publish')
  })

  it('fails and leaves when the assistant does not start in time', async () => {
    const f = fake()
    await f.call.start(CONVERSATION, 'fr')
    const join = f.timers.at(-1)
    expect(join?.ms).toBe(JOIN_TIMEOUT_MS)
    join?.run()
    await Promise.resolve()
    expect(f.call.snapshot.phase).toBe('failed')
    expect(f.log).toContain('disconnect')
    expect(f.microphone.stopped).toBe(true)
  })

  it('starts no second call while one is under way', async () => {
    const f = fake()
    await f.call.start(CONVERSATION, 'fr')
    await f.call.start(CONVERSATION, 'fr')
    expect(f.log.filter((line) => line === 'microphone')).toHaveLength(1)
  })

  it('takes the conversation core names, and keeps it after the call', async () => {
    const f = fake()
    await f.call.start(null, 'fr')
    expect(f.call.snapshot.conversationId).toBe(CONVERSATION)
    await f.call.end()
    f.call.reset()
    expect(f.call.snapshot.phase).toBe('idle')
    expect(f.call.snapshot.conversationId).toBe(CONVERSATION)
  })
})

describe('the session’s topics', () => {
  it('runs from the worker’s start, with its end, and leaves by itself past it', async () => {
    const f = await running()
    expect(f.call.snapshot.phase).toBe('running')
    expect(f.call.snapshot.endsAt).toBe(Date.parse(OPENED.endsAt))
    expect(f.call.snapshot.agent).toBe('listening')
    const overrun = f.timers.at(-1)
    expect(overrun?.ms).toBe(5 * 60_000 + OVERRUN_MS)
    expect(f.timers[0]?.cleared).toBe(true)
    overrun?.run()
    await Promise.resolve()
    expect(f.call.snapshot.phase).toBe('ended')
    expect(f.log).toContain('disconnect')
  })

  it('says the warning, then the closing', async () => {
    const f = await running()
    f.signals().data(SESSION_TOPIC, bytes({ type: 'ending', endsAt: OPENED.endsAt }))
    expect(f.call.snapshot.ending).toBe(true)
    expect(f.call.snapshot.phase).toBe('running')
    f.signals().data(SESSION_TOPIC, bytes({ type: 'closing', reason: 'time' }))
    expect(f.call.snapshot.phase).toBe('closing')
  })

  it('tells each kept turn, with the views it drew, and ignores what it cannot read', async () => {
    const f = await running()
    f.signals().data(TURN_TOPIC, bytes({ type: 'kept', views: ['c2', 3] }))
    f.signals().data(TURN_TOPIC, new TextEncoder().encode('{'))
    f.signals().data('other', bytes({ type: 'kept', views: [] }))
    expect(f.kept).toEqual([['c2']])
  })

  it('ends when the worker leaves, and fails when it leaves before the start', async () => {
    const f = await running()
    f.signals().participantLeft('runway-avatar', false)
    expect(f.call.snapshot.phase).toBe('running')
    f.signals().participantLeft('agent-1', true)
    await Promise.resolve()
    expect(f.call.snapshot.phase).toBe('ended')
    expect(f.microphone.stopped).toBe(true)
    const g = fake()
    await g.call.start(CONVERSATION, 'fr')
    g.signals().participantLeft('agent-1', true)
    expect(g.call.snapshot.phase).toBe('failed')
  })

  it('hears nothing more from a call that ended', async () => {
    const f = await running()
    const old = f.signals()
    await f.call.end()
    old.caption('Encore là ?')
    old.data(SESSION_TOPIC, bytes({ type: 'started', endsAt: OPENED.endsAt }))
    expect(f.call.snapshot.phase).toBe('ended')
    expect(f.call.snapshot.captions).toBe('')
  })

  it('shows Claire’s words as captions', async () => {
    const f = await running()
    f.signals().caption('Votre souscription attend votre signature.')
    expect(f.call.snapshot.captions).toBe('Votre souscription attend votre signature.')
  })
})

describe('the media of the call', () => {
  it('plays the voices hidden, and removes them at the end', async () => {
    const f = await running()
    const voice = media('audio')
    f.signals().track(voice.track, true)
    expect(voice.element.isConnected).toBe(true)
    expect(voice.element.hidden).toBe(true)
    await f.call.end()
    expect(voice.element.isConnected).toBe(false)
  })

  it('draws the video in the screen’s element, and says the voice alone when it stops', async () => {
    const f = await running()
    const screen = document.createElement('video')
    f.call.setVideoElement(screen)
    const video = media('video')
    f.signals().track(video.track, true)
    expect(video.seen.attached).toEqual([screen])
    expect(f.call.snapshot.video).toBe(true)
    f.signals().track(video.track, false)
    expect(f.call.snapshot.videoLost).toBe(true)
  })

  it('mutes and unmutes the microphone', async () => {
    const f = await running()
    await f.call.setMuted(true)
    expect(f.microphone.muted).toBe(true)
    expect(f.call.snapshot.muted).toBe(true)
    await f.call.setMuted(false)
    expect(f.microphone.muted).toBe(false)
  })
})
