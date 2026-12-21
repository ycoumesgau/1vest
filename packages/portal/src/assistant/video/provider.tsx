'use client'

import { usePathname, useRouter } from 'next/navigation'
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { openPhoneSettings, useBackInFront } from '../../native/use-shell'
import { useAssistant } from '../provider'
import { type CallDeps, IDLE, type Snapshot, VideoCall } from './call'

/**
 * The video call held by the investor's shell (INV-91, #395), beside the conversation it speaks
 * in: one history, the chat's (the owner, 1 December 2026). So the switch works both ways:
 *
 * - **From writing to video.** « Appel vidéo » (the chat's head, its invitation, the companion)
 *   starts the call in the conversation in progress: Claire hears the person with what was
 *   written before, since `core` reads the same history.
 * - **From video to writing.** As `core` keeps each spoken turn, the worker says so
 *   (`assistant.turn`) and the thread is read again, so the transcript is there already;
 *   « Passer à l'écrit » and « Continuer par écrit » end the call and open the written pane, or
 *   the assistant's page, on that same conversation.
 *
 * The call lives in the shell so that it follows the person from page to page (the bubble);
 * `/assistante/video` draws it full size.
 */

/** INV-91's page, under the assistant's. */
export const VIDEO_PAGE = '/assistante/video'
/** The portal's route that asks `core` for the room. */
export const VIDEO_SESSION_ROUTE = '/assistante/video/session'

/** The session's length the screens say before the worker's `started` gives its own (`seconds`). */
export const SESSION_MINUTES = 5

/**
 * The day the person's video calls ran out, kept in the browser: the cap is `core`'s, per person
 * and per Paris day (`parisDayStart`), so the entry is the person's (a digest of their name, not
 * the name) and its day Paris's. `core` stays the authority: a stale entry only hides the button.
 */
export const cappedKey = (who: string) => {
  let hash = 2166136261
  for (const char of who) hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), 16777619) >>> 0
  return `iv-video-capped:${hash.toString(36)}`
}
export const parisDay = (at: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(at)

export function readCapped(who: string, at = new Date()): boolean {
  try {
    return window.localStorage.getItem(cappedKey(who)) === parisDay(at)
  } catch {
    return false
  }
}

export function keepCapped(who: string, at = new Date()) {
  try {
    window.localStorage.setItem(cappedKey(who), parisDay(at))
  } catch {
    // A private window keeps nothing: `core` refuses again, and the bubble says so.
  }
}

export type VideoApi = {
  snapshot: Snapshot
  /** Seconds left, from the worker's `started`; null before. */
  left: number | null
  /** The day's video calls are used: « Appel vidéo » is off (D1 v239 `AssistantPlafondVideo`). */
  capped: boolean
  captions: boolean
  toggleCaptions: () => void
  toggleMute: () => void
  /** Starts a call in the conversation in progress. */
  start: () => void
  retry: () => void
  /** « J'ai autorisé le micro » (#712): the permission read again, then the call if allowed. */
  microphoneAllowed: () => void
  /** « Ouvrir les réglages » in the mobile app (#714): the app's page in the phone's settings. */
  openSettings: () => void
  /** « Terminer la session », « Annuler l'appel », « Terminer maintenant ». */
  end: () => void
  /** « Passer à l'écrit », « Continuer par écrit »: the call ends, the writing opens on its conversation. */
  toWriting: (where: 'page' | 'pane') => void
  /** « Fermer », once the call is over: no call, and the companion closed. */
  dismiss: () => void
  /** « Agrandir la vidéo ». */
  expand: () => void
  /** The `<video>` drawn now: the page's. */
  videoRef: (element: HTMLVideoElement | null) => void
  /**
   * A follow-up of the card « Dernière réponse de Claire » (#861), asked as if said: it goes into
   * the call, and the card shows it until the answer that follows (`after`, the answer it followed).
   */
  ask: (question: string) => void
  /** Whether the room can carry a follow-up: else the card shows none. */
  canAsk: boolean
  asked: { question: string; at: string; after: string | null } | null
  /**
   * What the conversation held when the call started, and when it started: the card shows only
   * this call's answers (a conversation opened by the call may load older ones after).
   */
  before: { ids: ReadonlySet<string>; since: number }
}

const Context = createContext<VideoApi | null>(null)

export const useVideo = (): VideoApi => {
  const value = useContext(Context)
  if (!value) throw new Error('useVideo outside VideoProvider')
  return value
}

export const useVideoMaybe = () => useContext(Context)

/** The rest of the session in seconds, ticking each second while it runs. */
function useLeft(endsAt: number | null): number | null {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (endsAt === null) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [endsAt])
  return endsAt === null ? null : Math.max(0, Math.ceil((endsAt - now) / 1000))
}

/** How long after « Ouvrir les réglages » a return to the front still reads the microphone. */
export const SETTINGS_RETURN_MS = 10 * 60_000

/** How long the thread waits after a kept turn before reading it again, then again. */
export const RELOAD_DELAYS_MS = [400, 2000]

export function VideoProvider({
  deps,
  who,
  children,
}: {
  deps: () => CallDeps
  /** The person signed in: the day's cap is theirs. */
  who: string
  children: ReactNode
}) {
  const a = useAssistant()
  const router = useRouter()
  const path = usePathname() ?? '/'
  const [snapshot, setSnapshot] = useState<Snapshot>(IDLE)
  const [captions, setCaptions] = useState(true)
  const [capped, setCapped] = useState(false)
  const [asked, setAsked] = useState<VideoApi['asked']>(null)
  const [before, setBefore] = useState<VideoApi['before']>(() => ({ ids: new Set(), since: 0 }))
  const messages = useRef(a.messages)
  messages.current = a.messages
  /** At each start, the answers already there are not this call's (#861). */
  const begin = useCallback(() => {
    setBefore({ ids: new Set(messages.current.map((m) => m.id)), since: Date.now() })
    setAsked(null)
  }, [])
  const reload = useRef(a.reload)
  reload.current = a.reload
  const call = useMemo(
    () =>
      new VideoCall(deps(), setSnapshot, () => {
        // `core` keeps the answer as its stream ends: read the thread now, and once more.
        for (const ms of RELOAD_DELAYS_MS) setTimeout(() => void reload.current(), ms)
      }),
    [deps],
  )
  useEffect(() => setCapped(readCapped(who)), [who])
  // A call left behind (the shell unmounted, signed out) ends.
  useEffect(() => () => void call.end(), [call])

  // The call's conversation is the thread's: `core` started one when there was none. Followed
  // once, when `core` names it: afterwards the person may leave it (« Nouvelle », the history).
  const { open, conversationId } = a
  const followed = useRef<string | null>(null)
  useEffect(() => {
    const id = snapshot.conversationId
    if (!id || snapshot.phase === 'idle' || followed.current === id) return
    followed.current = id
    if (id !== conversationId) void open(id)
  }, [snapshot.conversationId, snapshot.phase, conversationId, open])

  // Refused by the day's cap: off for the day, and the chat says so.
  const { setForm, openCompanion } = a
  useEffect(() => {
    if (snapshot.phase !== 'capped') return
    keepCapped(who)
    setCapped(true)
    // From the page, back to the chat, whose invitation says it (D1 v239 `AssistantPlafondVideo`).
    if (path === VIDEO_PAGE) {
      call.reset()
      router.replace(a.base)
    }
  }, [snapshot.phase, path, call, router, a.base, who])

  const onAssistantPages = path === a.base || path.startsWith(`${a.base}/`)
  const start = useCallback(() => {
    if (capped || call.busy) return
    begin()
    void call.start(a.conversationId, a.locale)
    // From the assistant's page, full size; from another page, the bubble follows.
    if (onAssistantPages) router.push(VIDEO_PAGE)
    else setForm('video')
  }, [call, capped, a.conversationId, a.locale, onAssistantPages, router, setForm, begin])

  const toWriting = useCallback(
    (where: 'page' | 'pane') => {
      void call.end().then(() => {
        call.reset()
        void reload.current()
      })
      if (where === 'page') router.push(a.base)
      else openCompanion()
    },
    [call, router, a.base, openCompanion],
  )

  const { setVideo, closeCompanion } = a
  // « Appel vidéo » and the invitation of the chat start the call: registered once, through a
  // ref, so that registering never renders the assistant again (an endless loop otherwise).
  const startNow = useRef(start)
  startNow.current = start
  useEffect(() => {
    setVideo(() => startNow.current())
    return () => setVideo(null)
  }, [setVideo])

  // Stable: a ref rebuilt at each render would detach and attach Runway's video at each caption.
  const videoRef = useCallback(
    (element: HTMLVideoElement | null) => call.setVideoElement(element),
    [call],
  )
  // Back from the phone's settings (#714): only after « Ouvrir les réglages » (a one-shot flag),
  // never on any return to the front (a system prompt, a lock, an app switch), which would ask
  // the phone again unasked. The microphone is asked again, which says whether the phone now
  // gives it to the app; still refused, the same state comes back (on Android, a refusal that is
  // not permanent may show the system's question again: not measured on a phone).
  const toSettings = useRef<number | null>(null)
  const openSettings = useCallback(() => {
    toSettings.current = openPhoneSettings() ? Date.now() : null
  }, [])
  const backFromSettings = useCallback(() => {
    const at = toSettings.current
    toSettings.current = null
    // Past a while, the press is stale (the shell dropped it, the person moved on): nothing asked.
    if (at === null || Date.now() - at > SETTINGS_RETURN_MS) return
    const now = call.snapshot
    if (now.phase !== 'failed' || now.failure !== 'mic-app') return
    call.reset()
    begin()
    void call.start(a.conversationId, a.locale)
  }, [call, a.conversationId, a.locale, begin])
  useBackInFront(backFromSettings)
  const left = useLeft(
    snapshot.phase === 'running' || snapshot.phase === 'closing' ? snapshot.endsAt : null,
  )
  const value = useMemo<VideoApi>(
    () => ({
      snapshot,
      left,
      capped,
      captions,
      toggleCaptions: () => setCaptions((c) => !c),
      toggleMute: () => void call.setMuted(!snapshot.muted),
      start,
      retry: () => {
        call.reset()
        begin()
        void call.start(a.conversationId, a.locale)
      },
      microphoneAllowed: () => {
        call.reset()
        begin()
        void call.microphoneAllowed(a.conversationId, a.locale)
      },
      openSettings,
      end: () => void call.end(),
      toWriting,
      dismiss: () => {
        call.reset()
        closeCompanion()
      },
      expand: () => router.push(VIDEO_PAGE),
      videoRef,
      ask: (question) => {
        const after =
          [...messages.current]
            .reverse()
            .find((m) => m.role === 'assistant' && m.channel === 'video')?.id ?? null
        void call.ask(question).then((sent) => {
          if (sent) setAsked({ question, at: new Date().toISOString(), after })
        })
      },
      canAsk: call.canAsk,
      asked,
      before,
    }),
    [
      asked,
      before,
      begin,
      snapshot,
      left,
      capped,
      captions,
      call,
      start,
      toWriting,
      openSettings,
      a.conversationId,
      a.locale,
      closeCompanion,
      router,
      videoRef,
    ],
  )
  return <Context.Provider value={value}>{children}</Context.Provider>
}
