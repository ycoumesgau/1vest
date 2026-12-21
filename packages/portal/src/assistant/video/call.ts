/**
 * The video call with Claire in the browser (INV-91; #374, #389, #395): the room `core` opened,
 * joined with LiveKit's client, the microphone published to the assistant's worker only, Runway's
 * video and voice played, captions and the session's clock heard on the room's data topics. The
 * call is a small state machine whose snapshot the screens draw (`provider.tsx`): nothing of
 * LiveKit's leaks into them. Its LiveKit side is given (`CallDeps`), so that tests drive it with
 * fakes; `livekit.ts` gives the real one.
 *
 * Cost (the owner, 2 December 2026: LiveKit's free plan at 80 %): the room exists only from the
 * person's click, `core` opens it then; the microphone is asked first, so a refused microphone
 * opens no room and counts no session; leaving ends the call, and the worker closes the room.
 */

/** Where the call stands, as D1 v239 draws it (#389). */
export type Phase =
  /** No call. */
  | 'idle'
  /** The room is being opened, then the assistant joins: « Connexion à Claire… ». */
  | 'connecting'
  /** Claire answers; the clock runs from `endsAt`. */
  | 'running'
  /** Claire says the closing line (`closing`), then leaves. */
  | 'closing'
  /** « Appel terminé ». */
  | 'ended'
  /** « L'appel vidéo n'a pas pu commencer »: no minute counted. */
  | 'failed'
  /** The day's video calls are used (`daily_cap`, `video_sessions`). */
  | 'capped'

/**
 * Why a call could not start (D1 v239 `AssistantVideoErreur`; D1 v267 `AssistantVideoMicro` and
 * `AssistantVideoMicroEtats`, #712): the room or the assistant failed (`start`); the microphone was
 * refused once and the browser may ask again (`mic-refused`); the browser keeps the refusal
 * (`mic-blocked`), and still does after « J'ai autorisé le micro » (`mic-still`); no microphone
 * (`mic-missing`); held by another application, or not answering (`mic-busy`, D1 v268, #717).
 * In the mobile app, the phone refuses the microphone to the app: only its settings give it back
 * (`mic-app`, D1 v267 « dans l'application », #714).
 */
export type Failure =
  | 'start'
  | 'mic-refused'
  | 'mic-blocked'
  | 'mic-still'
  | 'mic-missing'
  | 'mic-busy'
  | 'mic-app'

/** What the browser says of the microphone's permission (Permissions API), or null unknown. */
export type MicrophonePermission = 'granted' | 'denied' | 'prompt' | null

/** Claire's state, as her worker publishes it (`lk.agent.state`). */
export type AgentState = 'listening' | 'thinking' | 'speaking'

export type Snapshot = {
  phase: Phase
  failure: Failure | null
  /** The conversation the call speaks in: the chat's, shared (`core` started one if none). */
  conversationId: string | null
  agent: AgentState | null
  /** Runway's video is up. */
  video: boolean
  /** The video stopped while the voice goes on (« Voix seule »). */
  videoLost: boolean
  /** The session's end, from the worker's `started` (ms since the epoch). */
  endsAt: number | null
  /** The session's length the worker set (`VIDEO_SESSION_SECONDS`), from its `started`. */
  seconds: number | null
  /** The worker said its warning: under a minute left. */
  ending: boolean
  /** Claire's words being said, as the captions show them. */
  captions: string
  muted: boolean
}

export const IDLE: Snapshot = {
  phase: 'idle',
  failure: null,
  conversationId: null,
  agent: null,
  video: false,
  videoLost: false,
  endsAt: null,
  seconds: null,
  ending: false,
  captions: '',
  muted: false,
}

/** What `core` answers to the opening (`docs/adr/2026-12-01-video-session.md`). */
export type Opened = {
  url: string
  token: string
  room: string
  conversationId: string
  endsAt: string
}

/** The opening's answer: `core`'s status and body, relayed by the portal. */
export type OpenAnswer = { status: number; body: unknown }

/** A track the call plays: Runway's video, or a voice. */
export type RemoteMedia = {
  kind: 'audio' | 'video'
  attach(element?: HTMLMediaElement): HTMLMediaElement
  detach(element?: HTMLMediaElement): HTMLMediaElement[] | HTMLMediaElement
}

/** The person's microphone, made before the room is asked for. */
export type Microphone = {
  mute(): Promise<unknown> | unknown
  unmute(): Promise<unknown> | unknown
  stop(): void
}

/** What the call hears from the room: LiveKit's events, reduced to what it uses. */
export type RoomSignals = {
  /** A participant joined or changed: `agent` is the assistant's worker (not Runway's). */
  participant(p: { identity: string; agent: boolean; state?: string }): void
  participantLeft(identity: string, agent: boolean): void
  track(media: RemoteMedia, subscribed: boolean): void
  data(topic: string | undefined, payload: Uint8Array): void
  /** Claire's words as the captions show them; the person's own are not passed. */
  caption(text: string): void
  disconnected(): void
}

/** The room, as the call drives it. */
export type CallRoom = {
  connect(url: string, token: string): Promise<void>
  /** Only these participants may subscribe to the person's microphone (#408, point 2). */
  allowSubscribers(identities: string[]): Promise<void> | void
  publish(microphone: Microphone): Promise<void>
  startAudio(): Promise<void>
  disconnect(): Promise<void>
  /**
   * A question written to the worker, heard as if spoken (#861: a follow-up of the card « Dernière
   * réponse de Claire »), on LiveKit Agents' text input, `lk.chat`.
   */
  sendText?(text: string): Promise<void>
}

export type CallDeps = {
  /** Asks the portal to open the room (`POST /assistante/video/session`). */
  open(body: { conversationId?: string; locale: 'fr' | 'en' }): Promise<OpenAnswer>
  /** The microphone: throws the browser's error when the person or the browser refuses it. */
  microphone(): Promise<Microphone>
  /** The microphone's permission as the browser keeps it, read without asking anything. */
  permission?(): Promise<MicrophonePermission>
  /**
   * Whether the page runs in the mobile app, whose web view grants the microphone without a prompt
   * of its own: a refusal there is the phone's (#714).
   */
  inApp?(): boolean
  /** A room, whose events go to `signals`. */
  room(signals: RoomSignals): CallRoom
  now?(): number
  setTimer?(callback: () => void, ms: number): unknown
  clearTimer?(timer: unknown): void
}

/** How long the assistant may take to join and start (cold start 10 to 20 s, then Runway). */
export const JOIN_TIMEOUT_MS = 60_000
/** Past the session's end, how long before the call leaves by itself if nobody closed it. */
export const OVERRUN_MS = 20_000

/** The topics the worker publishes on (`agents/video-assistant/src/run.ts`). */
export const SESSION_TOPIC = 'assistant.session'
export const TURN_TOPIC = 'assistant.turn'

const isOpened = (body: unknown): body is Opened => {
  const b = body as Partial<Opened> | null
  return (
    typeof b?.url === 'string' &&
    b.url.startsWith('wss://') &&
    typeof b.token === 'string' &&
    typeof b.conversationId === 'string'
  )
}

export class VideoCall {
  #deps: CallDeps
  #onChange: (snapshot: Snapshot) => void
  #onKept: (views: string[]) => void
  #snapshot: Snapshot = IDLE
  #room: CallRoom | null = null
  #microphone: Microphone | null = null
  #agents = new Set<string>()
  #timer: unknown = null
  #media = new Set<RemoteMedia>()
  #videoTrack: RemoteMedia | null = null
  #videoElement: HTMLMediaElement | null = null
  /** Bumped at each start and each leave: a late answer of an earlier call changes nothing. */
  #generation = 0

  constructor(deps: CallDeps, onChange: (s: Snapshot) => void, onKept: (views: string[]) => void) {
    this.#deps = deps
    this.#onChange = onChange
    this.#onKept = onKept
  }

  get snapshot() {
    return this.#snapshot
  }

  #set(patch: Partial<Snapshot>) {
    this.#snapshot = { ...this.#snapshot, ...patch }
    this.#onChange(this.#snapshot)
  }

  #now() {
    return this.#deps.now?.() ?? Date.now()
  }

  #arm(ms: number, callback: () => void) {
    this.#disarm()
    const set = this.#deps.setTimer ?? ((c: () => void, t: number) => setTimeout(c, t))
    this.#timer = set(callback, ms)
  }

  #disarm() {
    if (this.#timer === null) return
    const clear = this.#deps.clearTimer ?? ((t: unknown) => clearTimeout(t as number))
    clear(this.#timer)
    this.#timer = null
  }

  /** Whether a call is under way: a new one cannot start meanwhile. */
  get busy() {
    return (
      this.#snapshot.phase === 'connecting' ||
      this.#snapshot.phase === 'running' ||
      this.#snapshot.phase === 'closing'
    )
  }

  /**
   * Starts a call in `conversationId` (the chat's), or a new conversation. The microphone first:
   * refused, nothing is asked of `core`. Then the room, joined at once (its token is short).
   */
  async start(
    conversationId: string | null,
    locale: 'fr' | 'en',
    options: { allowed?: boolean } = {},
  ): Promise<void> {
    if (this.busy) return
    const generation = ++this.#generation
    const live = () => generation === this.#generation
    this.#set({ ...IDLE, phase: 'connecting', conversationId })
    let microphone: Microphone
    try {
      microphone = await this.#deps.microphone()
    } catch (error) {
      const failure = await this.#microphoneFailure(error, options.allowed === true)
      if (live()) this.#set({ phase: 'failed', failure })
      return
    }
    if (!live()) {
      microphone.stop()
      return
    }
    this.#microphone = microphone
    const answer = await this.#deps
      .open({ ...(conversationId ? { conversationId } : {}), locale })
      .catch(() => null)
    if (!live()) return
    if (answer?.status !== 201 || !isOpened(answer.body)) {
      const capped =
        answer?.status === 429 &&
        (answer.body as { error?: string; feature?: string } | null)?.feature === 'video_sessions'
      this.#release()
      this.#set({ phase: capped ? 'capped' : 'failed', failure: capped ? null : 'start' })
      return
    }
    const opened = answer.body
    this.#set({ conversationId: opened.conversationId })
    const room = this.#deps.room(this.#signals(generation))
    this.#room = room
    try {
      await room.connect(opened.url, opened.token)
      if (!live()) return
      // Before the microphone is published: nobody but the assistant's worker may hear it.
      await room.allowSubscribers([...this.#agents])
      await room.publish(microphone)
      await room.startAudio().catch(() => undefined)
    } catch {
      if (live()) this.#fail()
      return
    }
    // Started already (the worker spoke during the joining): its own deadline holds.
    if (!live() || this.#snapshot.phase !== 'connecting') return
    this.#arm(JOIN_TIMEOUT_MS, () => {
      if (live() && this.#snapshot.phase === 'connecting') this.#fail()
    })
  }

  /**
   * The browser's refusal, told apart (#712, #717): missing, busy elsewhere, blocked for good, or
   * refused once.
   */
  async #microphoneFailure(error: unknown, allowed: boolean): Promise<Failure> {
    const name = (error as { name?: unknown } | null)?.name
    if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'mic-missing'
    if (name === 'NotReadableError' || name === 'AbortError') return 'mic-busy'
    if (name !== 'NotAllowedError' && name !== 'SecurityError') return 'start'
    if (this.#deps.inApp?.() === true) return 'mic-app'
    const permission = await this.#permission()
    // Unknown, a refusal after « J'ai autorisé le micro » is still a block.
    if (permission === 'denied' || (permission === null && allowed)) {
      return allowed ? 'mic-still' : 'mic-blocked'
    }
    return 'mic-refused'
  }

  async #permission(): Promise<MicrophonePermission> {
    return (await this.#deps.permission?.().catch(() => null)) ?? null
  }

  /**
   * « J'ai autorisé le micro » (#712): the permission read again, with no room asked; still
   * blocked, the state says so; allowed, or the browser may ask, the call starts.
   */
  async microphoneAllowed(conversationId: string | null, locale: 'fr' | 'en'): Promise<void> {
    if (this.busy) return
    if ((await this.#permission()) === 'denied') {
      if (!this.busy) this.#set({ phase: 'failed', failure: 'mic-still' })
      return
    }
    await this.start(conversationId, locale, { allowed: true })
  }

  #signals(generation: number): RoomSignals {
    const live = () => generation === this.#generation
    return {
      participant: ({ identity, agent, state }) => {
        if (!live() || !agent) return
        if (!this.#agents.has(identity)) {
          this.#agents.add(identity)
          void this.#room?.allowSubscribers([...this.#agents])
        }
        if (state === 'listening' || state === 'thinking' || state === 'speaking') {
          this.#set({ agent: state })
        }
      },
      participantLeft: (_identity, agent) => {
        // The worker left: the session is over (or never began).
        if (live() && agent)
          void this.#leave(this.#snapshot.phase === 'connecting' ? 'failed' : 'ended')
      },
      track: (media, subscribed) => {
        if (!live()) return
        if (media.kind === 'audio') {
          if (subscribed) {
            this.#media.add(media)
            const element = media.attach()
            element.hidden = true
            document.body.append(element)
          } else {
            this.#media.delete(media)
            const detached = media.detach()
            for (const element of Array.isArray(detached) ? detached : [detached]) element.remove()
          }
          return
        }
        if (subscribed) {
          this.#videoTrack = media
          if (this.#videoElement) media.attach(this.#videoElement)
          this.#set({ video: true, videoLost: false })
        } else if (this.#videoTrack === media) {
          media.detach()
          this.#videoTrack = null
          const running = this.#snapshot.phase === 'running'
          this.#set({ video: false, videoLost: running })
        }
      },
      data: (topic, payload) => {
        if (!live()) return
        let message: { type?: unknown; endsAt?: unknown; views?: unknown; seconds?: unknown }
        try {
          message = JSON.parse(new TextDecoder().decode(payload))
        } catch {
          return
        }
        if (topic === TURN_TOPIC && message.type === 'kept') {
          const views = Array.isArray(message.views)
            ? message.views.filter((v): v is string => typeof v === 'string')
            : []
          this.#onKept(views)
        }
        if (topic !== SESSION_TOPIC) return
        const endsAt = typeof message.endsAt === 'string' ? Date.parse(message.endsAt) : Number.NaN
        if (message.type === 'started' && Number.isFinite(endsAt)) {
          const seconds =
            typeof message.seconds === 'number' && message.seconds > 0 ? message.seconds : null
          this.#set({ phase: 'running', endsAt, seconds })
          this.#overrun(endsAt, live)
        } else if (message.type === 'ending') {
          this.#set({ ending: true, ...(Number.isFinite(endsAt) ? { endsAt } : {}) })
          if (Number.isFinite(endsAt)) this.#overrun(endsAt, live)
        } else if (message.type === 'closing') {
          this.#set({ phase: 'closing', ending: true })
        }
      },
      caption: (text) => {
        if (live()) this.#set({ captions: text })
      },
      disconnected: () => {
        if (live()) void this.#leave(this.#snapshot.phase === 'connecting' ? 'failed' : 'ended')
      },
    }
  }

  /** The worker closes the session; past its end the call leaves by itself. */
  #overrun(endsAt: number, live: () => boolean) {
    this.#arm(Math.max(0, endsAt - this.#now()) + OVERRUN_MS, () => {
      if (live()) void this.#leave('ended')
    })
  }

  #fail() {
    void this.#leave('failed')
  }

  /** Stops the microphone and the tracks of the call; the room is left by `#leave`. */
  #release() {
    this.#microphone?.stop()
    this.#microphone = null
    for (const media of this.#media) {
      const detached = media.detach()
      for (const element of Array.isArray(detached) ? detached : [detached]) element.remove()
    }
    this.#media.clear()
    this.#videoTrack?.detach()
    this.#videoTrack = null
    this.#agents.clear()
  }

  async #leave(to: 'ended' | 'failed') {
    this.#generation += 1
    this.#disarm()
    const room = this.#room
    this.#room = null
    this.#release()
    this.#set({
      phase: to,
      failure: to === 'failed' ? 'start' : null,
      agent: null,
      video: false,
      videoLost: false,
      ending: false,
    })
    await room?.disconnect().catch(() => undefined)
  }

  /** « Terminer la session », « Annuler l'appel », or leaving for writing: the call ends. */
  async end(): Promise<void> {
    if (!this.busy) return
    await this.#leave('ended')
  }

  /**
   * A follow-up asked as if said (#861): only while the session runs, to the room of this call.
   * Whether it left; a room that cannot write, or a call not running, sends nothing.
   */
  async ask(text: string): Promise<boolean> {
    const room = this.#room
    const question = text.trim()
    if (this.#snapshot.phase !== 'running' || !room?.sendText || !question) return false
    try {
      await room.sendText(question)
      return true
    } catch {
      return false
    }
  }

  /** Whether this call's room can carry a follow-up (the live room cannot yet: no data grant). */
  get canAsk(): boolean {
    return Boolean(this.#room?.sendText)
  }

  /** Forgets an ended, failed or capped call: back to no call. */
  reset() {
    if (this.busy) return
    this.#generation += 1
    this.#set({ ...IDLE, conversationId: this.#snapshot.conversationId })
  }

  async setMuted(muted: boolean) {
    const microphone = this.#microphone
    if (!microphone) return
    await (muted ? microphone.mute() : microphone.unmute())
    this.#set({ muted })
  }

  /** The `<video>` the screen shows now (the page's or the bubble's), or none. */
  setVideoElement(element: HTMLMediaElement | null) {
    if (this.#videoElement && this.#videoTrack) this.#videoTrack.detach(this.#videoElement)
    this.#videoElement = element
    if (element && this.#videoTrack) this.#videoTrack.attach(element)
  }
}
