'use client'

import type { Locale } from '@1vest/i18n'
import type { CompanionForm } from '@1vest/ui'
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
import type { Audience } from '../core'
import { maxOf, pdfRequest, pinKey, pinNoticeOf, savePdf, type ViewUi } from './pins'
import { answerHash, type ReportReason } from './report'
import { applyChunk, building, type Part, readChunks } from './stream'

/**
 * The conversation in progress with Claire (#436), shared by the assistant's page and the
 * companion that follows the person to the portal's other pages (D0 v52 AssistantCompanion; D1
 * INV-20 « l'assistante suit », D2 « PAR-70 · L'assistante suit le conseiller », D3 BO-47-suit and
 * BO-47-reduit). It lives in the shell, which the portal's pages share, so a navigation keeps it;
 * the conversation's id and the companion's form are also kept for the tab (`sessionStorage`),
 * so a reload finds the conversation again from `core`'s history.
 */

/** A conversation as `core` lists it. */
export type Conversation = {
  id: string
  channel: 'chat' | 'video'
  title: string | null
  createdAt: string
  lastAt: string
}

/** A message of the conversation: a question, or one of Claire's answers. */
export type Message = {
  id: string
  role: 'user' | 'assistant'
  parts: Part[]
  createdAt?: string
  channel?: 'chat' | 'video'
  /** The answer being written. */
  streaming?: boolean
  /** An answer whose stream was cut: what came stays readable, but it is not finished. */
  cut?: boolean
  /** « Réponse signalée » (#1106): the person reported this answer. */
  reported?: boolean
}

/**
 * Where a turn stands: `answering` while a question waits for or reads its answer, here or, after
 * a reload or in another tab, in `core` (its `answering`); `failed` when
 * it could not be prepared (the drawn error, « Réessayer »); `capped` past the day's cap
 * (DemoLimits); `unavailable` when `core` has no model (503).
 */
export type Status = 'idle' | 'answering' | 'failed' | 'capped' | 'unavailable'

export type Companion = {
  form: CompanionForm
  /** Closed by the person: shown again at the next question. */
  closed: boolean
  /** « Nouvelle réponse » in the reduced form, until it is opened. */
  fresh: boolean
  /** Opened from a video call (« Passer à l'écrit »): shown even before a first question. */
  held?: boolean
}

export type Copilot = 'middle_office' | 'compliance' | 'sales'

export type AssistantState = {
  audience: Audience
  /** The assistant's page: `/assistante`, `/copilote` in the back office. */
  base: string
  locale: Locale
  /** The person's first name, for the greeting. */
  firstName: string
  /** The back office's copilot, named by the person's role (D0 v103): « Copilote middle office ». */
  copilot?: Copilot
  conversationId: string | null
  messages: Message[]
  status: Status
  /**
   * The turn under way is one this page follows, not one it reads (a reload, another tab): its
   * words are not streamed here, the waiting bubble says « Je termine ma réponse… » (D0 v124).
   */
  resumed: boolean
  input: string
  setInput: (value: string) => void
  /** Sends the field's text, or `text` (a suggestion). */
  send: (text?: string) => Promise<void>
  retry: () => Promise<void>
  /** A new conversation: the welcome state, nothing written until the first question. */
  startNew: () => void
  open: (id: string) => Promise<void>
  /**
   * Reads the conversation in progress again from `core`, without leaving it: the video call's
   * turns, kept by `core` as the worker speaks them, join the thread (#395).
   */
  reload: () => Promise<boolean>
  remove: (id: string) => Promise<boolean>
  conversations: Conversation[] | null
  refresh: () => Promise<void>
  dismissCap: () => void
  companion: Companion
  setForm: (form: CompanionForm) => void
  closeCompanion: () => void
  /** The companion opened on its chat, even closed before or with no question yet. */
  openCompanion: () => void
  /** « Exporter en PDF » (D0 v104): the document, saved by the browser; false when refused. */
  exportView: (toolCallId: string) => Promise<boolean>
  /**
   * « Signaler cette réponse » (#1106): true once `core` holds the report; the answer is then
   * marked « Réponse signalée ».
   */
  reportAnswer: (messageId: string, reason: ReportReason, details: string) => Promise<boolean>
  /**
   * The views of the conversation in progress, by their call, and their charts by `pinKey`
   * (D0 v108, v144): pinned, a pin or a PDF in flight, the one message of their foot. Emptied
   * when the conversation changes.
   */
  views: Record<string, ViewUi>
  /**
   * « Épingler à l'accueil » (#447), or one chart's « Épingler » by its place (D0 v144): true
   * once core holds the pin. Never in the back office.
   */
  pinView: (toolCallId: string, component?: number) => Promise<boolean>
  /** « Retirer »: true once core no longer holds the pin. */
  unpinView: (toolCallId: string, component?: number) => Promise<boolean>
  /** The home's maximum once it holds that many pins, as core counted them; else undefined. */
  homeFull?: number
  /** The video call's opener (#374 plugs it); nothing until then. */
  video: (() => void) | null
  setVideo: (open: (() => void) | null) => void
}

const Context = createContext<AssistantState | null>(null)

/** The conversation in progress; throws outside the shell, where no conversation is held. */
export function useAssistant(): AssistantState {
  const value = useContext(Context)
  if (!value) throw new Error('useAssistant outside AssistantProvider')
  return value
}

/** The same, or null outside the shell (a component that may be drawn elsewhere). */
export const useAssistantMaybe = () => useContext(Context)

export const ASSISTANT_BASE: Record<Audience, string> = {
  investor: '/assistante',
  partner: '/assistante',
  backoffice: '/copilote',
}

const KEY = 'iv-assistant'

type Kept = { conversationId: string | null; companion: Companion }

function readKept(key: string): Kept | null {
  try {
    const raw = window.sessionStorage.getItem(key)
    if (!raw) return null
    const v = JSON.parse(raw) as Kept
    return typeof v === 'object' && v ? v : null
  } catch {
    return null
  }
}

function keep(key: string, value: Kept) {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(value))
  } catch {
    // A private window keeps nothing: the conversation stays in `core`'s history.
  }
}

async function getJson<T>(url: string, init?: RequestInit): Promise<{ status: number; body: T }> {
  const answer = await fetch(url, { cache: 'no-store', ...init })
  const body = (await answer.json().catch(() => ({}))) as T
  return { status: answer.status, body }
}

const json = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
})

let local = 0
const localId = (kind: string) => `local-${kind}-${Date.now()}-${++local}`

/** How often the page reads a conversation again while `core` answers it elsewhere. */
export const FOLLOW_EVERY_MS = 2_500
/** How long it follows such a turn at most: above `core`'s bound on a turn's lock (150 s). */
export const FOLLOW_FOR_MS = 160_000

/** A turn `core` answers that this page did not ask: its bound, its next read, its question. */
type Followed = {
  id: string
  until: number
  timer: number | null
  question?: { id: string; text: string } | null
}

/** The words of a question, when the thread's last message is one. */
function questionOf(m: Message | undefined): { id: string; text: string } | null {
  if (m?.role !== 'user') return null
  const words = (m.parts ?? []).find(
    (p): p is { type: 'text'; text: string } =>
      p.type === 'text' && typeof (p as { text?: unknown }).text === 'string',
  )
  return words ? { id: m.id, text: words.text } : null
}

export function AssistantProvider({
  audience,
  locale,
  name,
  copilot,
  context,
  keepAs = KEY,
  children,
}: {
  audience: Audience
  locale: Locale
  copilot?: Copilot
  /** The person's display name (« Camille Vasseur », « Sarah B. »). */
  name: string
  /**
   * Where a conversation of its own is held (BO-46: the copilot inside a file's review): what
   * `core` keeps as the conversation's context beside the screen (`{ file }`), its tools'
   * default subject.
   */
  context?: Record<string, string>
  /** The tab's memory of its conversation: the shell's own, or the panel's (`iv-copilot:…`). */
  keepAs?: string
  children: ReactNode
}) {
  const base = ASSISTANT_BASE[audience]
  const api = `${base}/conversations`
  const viewsApi = `${base}/vues`
  /** The views whose PDF or pin is asked: a second click waits for the first. */
  const exporting = useRef(new Set<string>())
  const pinning = useRef(new Set<string>())
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [views, setViews] = useState<Record<string, ViewUi>>({})
  // The home's pins as core counted them, and its maximum: a chart's « Épingler » says the home
  // full before any click (D0 v144, D1 suite v25).
  const [held, setHeld] = useState<{ count: number; max: number } | null>(null)
  // The back office pins nothing (D3 `BO-47-vue`).
  const pins = audience !== 'backoffice'
  const [messages, setMessages] = useState<Message[]>([])
  const [status, setStatus] = useState<Status>('idle')
  const [resumed, setResumed] = useState(false)
  const [input, setInput] = useState('')
  const [conversations, setConversations] = useState<Conversation[] | null>(null)
  const [companion, setCompanion] = useState<Companion>({
    form: 'chat',
    closed: false,
    fresh: false,
  })
  const [video, setVideoState] = useState<(() => void) | null>(null)
  // Stable, so that the video call's provider can depend on them without re-registering at each render.
  const setForm = useCallback(
    (form: CompanionForm) =>
      setCompanion((c) => ({ ...c, form, fresh: form === 'mini' && c.fresh })),
    [],
  )
  const closeCompanion = useCallback(
    () => setCompanion((c) => ({ ...c, closed: true, form: 'chat', held: false })),
    [],
  )
  const openCompanion = useCallback(
    () => setCompanion((c) => ({ ...c, closed: false, form: 'chat', fresh: false, held: true })),
    [],
  )
  const setVideo = useCallback((opener: (() => void) | null) => setVideoState(() => opener), [])
  const last = useRef<string | null>(null)
  const ready = useRef(false)
  const busy = useRef(false)
  /** Bumped when the person leaves the conversation (« Nouvelle », another one, its delete). */
  const gen = useRef(0)
  /** The turn in flight, aborted when the person leaves its conversation. */
  const turn = useRef<AbortController | null>(null)
  /** The question that failed and stays in the thread, for « Réessayer ». */
  const failedId = useRef<string | null>(null)
  /** A question was asked in this tab: the reload's restore no longer applies. */
  const askedHere = useRef(false)
  const current = useRef<string | null>(null)
  current.current = conversationId
  /** A turn `core` answers that this page did not ask (a reload, another tab): followed. */
  const following = useRef<Followed | null>(null)
  /** The page is still there: a read that comes back after it left does nothing. */
  const mounted = useRef(true)

  const refresh = useCallback(async () => {
    const answer = await getJson<Conversation[]>(api).catch(() => null)
    if (answer?.status === 200 && Array.isArray(answer.body)) setConversations(answer.body)
  }, [api])

  /** The followed turn's next read, in a few seconds. */
  const loadRef = useRef<(id: string, still: () => boolean) => Promise<boolean>>(async () => false)
  const again = useCallback((followed: Followed, id: string, still: () => boolean) => {
    if (followed.timer !== null) window.clearTimeout(followed.timer)
    followed.timer = window.setTimeout(() => {
      followed.timer = null
      if (still() && following.current === followed) void loadRef.current(id, still)
    }, FOLLOW_EVERY_MS)
  }, [])

  const load = useCallback(
    async (id: string, still: () => boolean = () => true): Promise<boolean> => {
      const answer = await getJson<{ messages?: Message[]; answering?: boolean }>(
        `${api}/${id}`,
      ).catch(() => null)
      if (!still() || !mounted.current) return false
      if (answer?.status !== 200 || !Array.isArray(answer.body.messages)) {
        // A read that fails while a turn is followed (the network, a server's restart) is tried
        // again until the turn's bound, then is the drawn error, the question kept for
        // « Réessayer »: never a wait with no end.
        const f = following.current
        if (!f || f.id !== id) return false
        if (Date.now() <= f.until) {
          again(f, id, still)
          return true
        }
        following.current = null
        setResumed(false)
        last.current = f.question?.text ?? null
        failedId.current = f.question?.id ?? null
        setStatus((s) => (s === 'capped' ? s : 'failed'))
        return true
      }
      setConversationId(id)
      current.current = id
      setMessages(
        answer.body.messages.map((m) => ({
          id: m.id,
          role: m.role === 'user' ? 'user' : 'assistant',
          parts: Array.isArray(m.parts) ? m.parts : [],
          createdAt: m.createdAt,
          channel: m.channel,
          ...(m.reported === true && { reported: true }),
        })),
      )
      // A turn under way elsewhere (#144): « L'assistante prépare sa réponse »
      // until its answer is kept, read again every few seconds; no question meanwhile.
      const elsewhere = answer.body.answering === true
      const f = following.current
      if (elsewhere && !(f && f.id === id && Date.now() > f.until)) {
        if (!f || f.id !== id)
          following.current = { id, until: Date.now() + FOLLOW_FOR_MS, timer: null }
        const followed = following.current as Followed
        followed.question = questionOf(answer.body.messages.at(-1))
        setResumed(true)
        setStatus((s) => (s === 'capped' ? s : 'answering'))
        again(followed, id, still)
        return true
      }
      following.current = null
      setResumed(false)
      if (f?.id === id) {
        // The answer followed is kept: the list says the conversation's new hour. A turn that
        // ended with no answer kept is the drawn error, and « Réessayer » asks the same words.
        void refresh()
        const question = questionOf(answer.body.messages.at(-1))
        if (question) {
          last.current = question.text
          failedId.current = question.id
          setStatus((s) => (s === 'capped' ? s : 'failed'))
          return true
        }
      }
      setStatus((s) => (s === 'capped' ? s : 'idle'))
      return true
    },
    [api, refresh, again],
  )
  loadRef.current = load

  // The tab's conversation, after a reload.
  useEffect(() => {
    const kept = readKept(keepAs)
    if (kept?.conversationId) {
      void load(kept.conversationId, () => !askedHere.current).then((found) => {
        if (found) setCompanion(kept.companion)
        ready.current = true
      })
    } else ready.current = true
  }, [load, keepAs])

  useEffect(() => {
    if (ready.current) keep(keepAs, { conversationId, companion })
  }, [conversationId, companion, keepAs])

  const stopFollowing = useCallback(() => {
    const f = following.current
    if (f?.timer != null) window.clearTimeout(f.timer)
    following.current = null
    setResumed(false)
  }, [])
  // A page left mid-follow reads nothing more, even a read already on its way.
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      stopFollowing()
    }
  }, [stopFollowing])

  /** Leaves the conversation in progress: its turn is aborted and its results are dropped. */
  const leave = useCallback(() => {
    gen.current += 1
    stopFollowing()
    turn.current?.abort()
    turn.current = null
    busy.current = false
    failedId.current = null
    // The left turn says nothing more: no « prépare sa réponse », no answer still being written.
    setStatus((s) => (s === 'capped' ? s : 'idle'))
    setMessages((m) => m.map((x) => (x.streaming ? { ...x, streaming: false, cut: true } : x)))
  }, [stopFollowing])

  const ask = useCallback(
    async (text: string) => {
      // One question at a time: the field keeps the words until the answer under way is kept.
      if (busy.current || following.current) return
      const question = text.trim()
      if (!question) return
      busy.current = true
      askedHere.current = true
      failedId.current = null
      const g = gen.current
      const live = () => gen.current === g
      const controller = new AbortController()
      turn.current = controller
      last.current = question
      setStatus('answering')
      setCompanion((c) => ({ ...c, closed: false }))
      const asked: Message = {
        id: localId('q'),
        role: 'user',
        parts: [{ type: 'text', text: question }],
        createdAt: new Date().toISOString(),
        channel: 'chat',
      }
      setMessages((m) => [...m, asked])
      setInput('')
      try {
        let id = current.current
        if (!id) {
          const opened = await getJson<{ id?: string }>(api, {
            ...json({
              context: { ...context, screen: window.location.pathname.slice(0, 200) },
            }),
            signal: controller.signal,
          })
          if (!live()) return
          if (opened.status !== 201 || !opened.body.id) throw new Error('open')
          id = opened.body.id
          setConversationId(id)
        }
        const answer = await fetch(`${api}/${id}/turns`, {
          ...json({ text: question, locale }),
          signal: controller.signal,
        })
        if (!live()) return
        if (!answer.ok || !answer.body) {
          const body = (await answer.json().catch(() => ({}))) as {
            error?: string
            status?: string
          }
          if (!live()) return
          // Refused before `core` kept it: the question goes back to the field.
          if (answer.status === 429 && body.error === 'daily_cap') {
            setMessages((m) => m.filter((x) => x.id !== asked.id))
            setInput(question)
            setStatus('capped')
            return
          }
          // Another turn is being answered in this conversation (another tab, a reload): the
          // question goes back to the field, and the page follows that answer until it is kept.
          if (answer.status === 409 && (body as { status?: string }).status === 'answering') {
            setMessages((m) => m.filter((x) => x.id !== asked.id))
            setInput(question)
            busy.current = false
            turn.current = null
            // Unread, the conversation is left as it was: the question waits in the field.
            if (!(await load(id, live)) && live()) setStatus((s) => (s === 'capped' ? s : 'idle'))
            return
          }
          if (answer.status === 400 || answer.status === 404 || answer.status === 429) {
            setMessages((m) => m.filter((x) => x.id !== asked.id))
            setInput(question)
          } else failedId.current = asked.id
          setStatus(answer.status === 503 ? 'unavailable' : 'failed')
          return
        }
        const answerId = localId('a')
        const ids = new Map<string, number>()
        let state = building()
        setMessages((m) => [
          ...m,
          {
            id: answerId,
            role: 'assistant',
            parts: [],
            streaming: true,
            createdAt: new Date().toISOString(),
            channel: 'chat',
          },
        ])
        await readChunks(answer.body, (chunk) => {
          if (!live()) return
          state = applyChunk(state, chunk, ids)
          const parts = state.parts
          setMessages((m) => m.map((x) => (x.id === answerId ? { ...x, parts } : x)))
        })
        if (!live()) return
        // A stream that ends without `finish` was cut: an error, like `core`'s own.
        const cut = Boolean(state.error) || !state.finished
        setMessages((m) =>
          m.map((x) => (x.id === answerId ? { ...x, streaming: false, ...(cut && { cut }) } : x)),
        )
        if (cut) {
          // What was written stays readable; the error says the rest did not come.
          failedId.current = asked.id
          setStatus('failed')
        } else setStatus('idle')
        setCompanion((c) => (c.form === 'mini' ? { ...c, fresh: true } : c))
        void refresh()
      } catch {
        if (!live()) return
        failedId.current = asked.id
        setStatus('failed')
      } finally {
        if (live()) {
          busy.current = false
          turn.current = null
        }
      }
    },
    [api, locale, refresh, context, load],
  )

  const send = useCallback(
    async (text?: string) => {
      if (status === 'capped') return
      await ask(text ?? input)
    },
    [ask, input, status],
  )

  const retry = useCallback(async () => {
    if (!last.current) return
    // The failed question, and what came of its answer, leave the thread: the same words are
    // asked again. A question already given back to the field is not in it.
    const failed = failedId.current
    if (failed) {
      setMessages((m) => {
        const at = m.findIndex((x) => x.id === failed)
        return at < 0 ? m : m.slice(0, at)
      })
    }
    await ask(last.current)
  }, [ask])

  const startNew = useCallback(() => {
    leave()
    setConversationId(null)
    setMessages([])
    setStatus((s) => (s === 'capped' ? s : 'idle'))
    setInput('')
    setCompanion({ form: 'chat', closed: false, fresh: false })
    last.current = null
  }, [leave])

  const open = useCallback(
    async (id: string) => {
      if (id === current.current) return
      leave()
      const g = gen.current
      await load(id, () => gen.current === g)
    },
    [load, leave],
  )

  const reload = useCallback(async () => {
    const id = current.current
    if (!id || busy.current) return false
    // A turn followed already reads the conversation again until its answer is kept.
    if (following.current?.id === id) return true
    const g = gen.current
    return load(id, () => gen.current === g && current.current === id)
  }, [load])

  const remove = useCallback(
    async (id: string) => {
      const answer = await fetch(`${api}/${id}`, { method: 'DELETE' }).catch(() => null)
      if (!answer?.ok) return false
      setConversations((list) => list?.filter((c) => c.id !== id) ?? null)
      if (id === current.current) startNew()
      return true
    },
    [api, startNew],
  )

  const patch = useCallback((toolCallId: string, ui: Partial<ViewUi>) => {
    setViews((all) => ({ ...all, [toolCallId]: { ...all[toolCallId], ...ui } }))
  }, [])

  // A view's pin and messages belong to its conversation: a new one starts with none, then core's
  // pins say which of its views are already on the home (#491).
  useEffect(() => {
    setViews({})
    if (!conversationId || !pins) return
    let still = true
    void getJson<{
      items?: {
        id: string
        conversationId: string | null
        toolCallId: string | null
        component?: number | null
      }[]
      max?: number
    }>(`${viewsApi}/pins?locale=${locale}&fill=false`)
      .catch(() => null)
      .then((answer) => {
        if (!still || answer?.status !== 200 || !Array.isArray(answer.body.items)) return
        const { max } = answer.body
        if (typeof max === 'number') setHeld({ count: answer.body.items.length, max })
        const held: Record<string, ViewUi> = {}
        for (const pin of answer.body.items) {
          if (pin.conversationId === conversationId && pin.toolCallId) {
            held[pinKey(pin.toolCallId, pin.component ?? undefined)] = { pinId: pin.id }
          }
        }
        // What the person did meanwhile wins over the list.
        setViews((all) => {
          const next = { ...held }
          for (const [id, ui] of Object.entries(all)) next[id] = { ...next[id], ...ui }
          return next
        })
      })
    return () => {
      still = false
    }
  }, [conversationId, pins, viewsApi, locale])

  const pinView = useCallback(
    async (toolCallId: string, component?: number) => {
      const key = pinKey(toolCallId, component)
      if (!pins || !conversationId || pinning.current.has(key)) return false
      pinning.current.add(key)
      patch(key, { pinning: true })
      const asked = conversationId
      const answer = await fetch(
        `${viewsApi}/pins`,
        json({ conversationId, toolCallId, ...(component !== undefined && { component }), locale }),
      ).catch(() => null)
      const body = await answer?.json().catch(() => null)
      pinning.current.delete(key)
      if (current.current !== asked) return false
      const id = (body as { id?: unknown } | null)?.id
      if (answer?.ok && typeof id === 'string') {
        patch(key, { pinning: false, pinId: id, notice: undefined })
        if (answer.status === 201) setHeld((h) => h && { ...h, count: h.count + 1 })
        return true
      }
      // Core's maximum, as its 409 gives it (#510); without it the sentence would have no number,
      // and the view says only that it could not be pinned.
      const max = maxOf(body)
      const said = pinNoticeOf(answer?.status ?? null, body)
      const notice = said === 'max_pins' && max === undefined ? 'pin_failed' : said
      // A refusal outlives the one message: the view stays unpinnable after an export.
      patch(key, {
        pinning: false,
        notice,
        ...(max !== undefined && { max }),
        ...(notice === 'pin_refused' && { refused: true }),
      })
      return false
    },
    [pins, conversationId, viewsApi, locale, patch],
  )

  const unpinView = useCallback(
    async (toolCallId: string, component?: number) => {
      const key = pinKey(toolCallId, component)
      const pinId = views[key]?.pinId
      if (!pinId || pinning.current.has(key)) return false
      pinning.current.add(key)
      const asked = conversationId
      const answer = await fetch(`${viewsApi}/pins/${pinId}`, { method: 'DELETE' }).catch(
        () => null,
      )
      pinning.current.delete(key)
      if (current.current !== asked) return false
      // The screen never shows a state core has not recorded (D0 v108 « Retrait échoué »); a 404
      // is a pin already gone, taken off from the home or another tab.
      if (!answer?.ok && answer?.status !== 404) {
        patch(key, { notice: 'unpin_failed' })
        return false
      }
      patch(key, { pinId: undefined, notice: undefined })
      if (answer?.ok) setHeld((h) => h && { ...h, count: Math.max(0, h.count - 1) })
      return true
    },
    [views, conversationId, viewsApi, patch],
  )

  const exportView = useCallback(
    async (toolCallId: string) => {
      if (!conversationId || exporting.current.has(toolCallId)) return false
      exporting.current.add(toolCallId)
      patch(toolCallId, { exporting: true, notice: undefined })
      const asked = conversationId
      const answer = await pdfRequest(
        `${viewsApi}/pdf`,
        json({ conversationId, toolCallId, locale }),
      )
      // The person may leave the view: the download still starts (D0 v108).
      const saved = await savePdf(answer, locale)
      exporting.current.delete(toolCallId)
      if (current.current === asked) {
        patch(toolCallId, { exporting: false, notice: saved ? undefined : 'export_failed' })
      }
      return saved
    },
    [conversationId, viewsApi, locale, patch],
  )

  const reportAnswer = useCallback(
    async (messageId: string, reason: ReportReason, details: string) => {
      const m = messages.find((x) => x.id === messageId)
      if (!conversationId || !m || m.role !== 'assistant') return false
      const asked = conversationId
      const hash = await answerHash(m.parts).catch(() => null)
      if (!hash) return false
      const answer = await fetch(
        `${api}/${conversationId}/reports`,
        json({ answerHash: hash, reason, ...(details.trim() && { details: details.trim() }) }),
      ).catch(() => null)
      if (!answer?.ok) return false
      if (current.current === asked) {
        setMessages((list) => list.map((x) => (x.id === messageId ? { ...x, reported: true } : x)))
      }
      return true
    },
    [messages, conversationId, api],
  )

  const value = useMemo<AssistantState>(
    () => ({
      audience,
      base,
      locale,
      firstName: name.split(/\s+/)[0] ?? name,
      copilot,
      conversationId,
      messages,
      status,
      resumed,
      input,
      setInput,
      send,
      retry,
      startNew,
      open,
      reload,
      remove,
      conversations,
      refresh,
      dismissCap: () => setStatus((s) => (s === 'capped' ? 'idle' : s)),
      companion,
      setForm,
      closeCompanion,
      openCompanion,
      exportView,
      reportAnswer,
      views,
      pinView,
      unpinView,
      homeFull: held && held.count >= held.max ? held.max : undefined,
      video,
      setVideo,
    }),
    [
      audience,
      base,
      locale,
      name,
      copilot,
      conversationId,
      messages,
      status,
      resumed,
      input,
      send,
      retry,
      startNew,
      open,
      reload,
      remove,
      conversations,
      refresh,
      companion,
      exportView,
      reportAnswer,
      views,
      pinView,
      unpinView,
      held,
      video,
      setForm,
      closeCompanion,
      openCompanion,
      setVideo,
    ],
  )
  return <Context.Provider value={value}>{children}</Context.Provider>
}
