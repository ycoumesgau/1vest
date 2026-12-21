import { ReadableStream } from 'node:stream/web'
import { llm, voice } from '@livekit/agents'
import { type Brain, PAUSE, type Turn } from './brain/brain.js'
import { FAMILIES, type Family, type Mood } from './mood.js'
import { texts } from './texts.generated.js'
import { type Locale, say, type TextKey } from './texts.js'

/**
 * A stand-in for the session's model, which the pipeline requires to exist but never calls:
 * The assistant's answers come from `Assistant.llmNode`, that is from the brain. Any call to it is a bug.
 */
export class BrainSlot extends llm.LLM {
  label() {
    return 'assistant-brain'
  }
  chat(): llm.LLMStream {
    throw new Error('The brain answers through Assistant.llmNode; the model slot is never called.')
  }
}

/**
 * The user's words since her last answer, as the speech to text wrote them: a question said in
 * pieces (a pause taken for its end, her reply cut before a word) is asked whole. A line said
 * aside (`aside`: a wait or a step line) is not an answer.
 */
export function lastUserText(
  items: readonly llm.ChatItem[],
  aside: (text: string) => boolean = () => false,
): string {
  const words: string[] = []
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i]
    if (item?.type !== 'message') continue
    const said = item.role === 'assistant' ? item.textContent?.trim() : undefined
    if (said && !aside(said)) break
    if (item.role === 'user' && item.textContent?.trim()) words.unshift(item.textContent.trim())
  }
  return words.join(' ')
}

/** A speech LiveKit plays: the part of an answer `speak` queued. */
export type Spoken = { interrupt(): void; waitForPlayout(): Promise<void> }

/** How long she stays silent, waiting for the brain's first word, before she says she is looking. */
export const WAIT_MS = 3000

/** The lines that say she is looking, by the family of what the user just said, in their order. */
export const WAIT_LINES: Record<Family, TextKey[]> = Object.fromEntries(
  FAMILIES.map((family) => [
    family,
    (Object.keys(texts.fr) as TextKey[]).filter((key) =>
      key.startsWith(`video_assistant.wait.${family}.`),
    ),
  ]),
) as Record<Family, TextKey[]>

const WAITED = Symbol('waited')
/** A reply stream holds nothing ahead: it is read only when the voice asks. */
const NO_QUEUE = { highWaterMark: 0 }

/** `promise`'s value, or `WAITED` once `deadline` (a `performance.now()` time) has passed. */
async function within<T>(promise: Promise<T>, deadline: number): Promise<T | typeof WAITED> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<typeof WAITED>((resolve) => {
    timer = setTimeout(() => resolve(WAITED), Math.max(0, deadline - performance.now()))
  })
  try {
    return await Promise.race([promise, late])
  } finally {
    clearTimeout(timer)
  }
}

/** Words that say yes to the warning's question (« Voulez-vous que nous nous arrêtions là ? »). */
const YES = new Set(
  (
    "oui ouais ok okay d'accord volontiers bon stop arrête arrêter arrêtons arrêtez terminé " +
    'fini revoir yes yeah yep sure bye goodbye done'
  ).split(' '),
)

/**
 * Words that may stand beside a yes without changing it (« oui, merci beaucoup », « on peut
 * arrêter là »). Anything else, a question, a negation (« non », « pas », « not »), « mais » or a
 * fund's name, means the user is not simply saying yes, and the session goes on.
 */
const BESIDE = new Set(
  (
    "merci beaucoup on nous vous je veux bien très parfait peut peux pouvons pouvez c'est " +
    "là ici ça au allez y thanks thank you very much let's we can here fine all right good " +
    "great perfect please that's it is"
  ).split(' '),
)

/**
 * Whether the user's words accept the offer to stop, made by the warning line: an answer made
 * only of a yes and the words that may stand beside it, with no question.
 */
export function acceptsToStop(text: string): boolean {
  if (text.includes('?')) return false
  const words = text
    .toLowerCase()
    .replaceAll('’', "'")
    .split(/[^\p{L}']+/u)
    .filter(Boolean)
  return words.some((word) => YES.has(word)) && words.every((w) => YES.has(w) || BESIDE.has(w))
}

/**
 * The assistant in the room: she hears (speech to text), asks the brain, and speaks (text to speech,
 * then Runway's video). No instructions and no tools here: they live with the brain, in `core`.
 */
export class Assistant extends voice.Agent {
  readonly #brain: Brain
  readonly #locale: Locale
  readonly #history: Turn[]
  /**
   * Set once the user has heard the warning's offer to stop: the next words answer it. A yes ends
   * the session; anything else is a turn like any other, and the offer lapses.
   */
  offeredToStop = false
  /**
   * Set when the greeting is queued. Before it, the user's words get no answer: she says she is an
   * AI in her first message (brand guide 7.1), and the greeting waits for the avatar's video.
   */
  greeted = false
  onStopAccepted: () => void = () => {}

  constructor(brain: Brain, locale: Locale, history: Turn[]) {
    super({ instructions: '' })
    this.#brain = brain
    this.#locale = locale
    this.#history = history
  }

  /**
   * Says a later part of an answer, as a speech of its own, its words streaming in as they come:
   * `runSession` gives LiveKit's `say`. Unset, the later parts are dropped.
   */
  speak: (text: ReadableStream<string>) => Spoken | undefined = () => undefined

  /** Counts the turns: a later part of an answer is said only while its turn is the last one. */
  #turn = 0
  /** Set by the closing line: nothing more of an answer is said after it. */
  #hushed = false
  /**
   * The brain's answer still streaming: a new turn stops it (`#stop`), then waits for its end, so
   * `core` holds the turns in order and has freed the conversation (one turn at a time there).
   */
  #pending: Promise<void> = Promise.resolve()
  /** Stops the brain's answer of the last turn: `core` keeps it as far as it went. */
  #stop: AbortController | undefined
  /** The later parts queued or playing, stopped when the user moves on or the session closes. */
  readonly #parts = new Set<Spoken>()

  /**
   * How long she stays silent before saying she is looking (`video_assistant.wait.*`), once a
   * turn: 1.5 s (the owner, 7 December 2026) sounded mechanical in the second test, the same
   * lines whatever was just said; he kept the lines, a little later, varied and fitted to what was
   * said (8 December): 3 s.
   */
  waitMs = WAIT_MS
  /**
   * The family of the user's words (`mood.ts`), asked as the turn starts: `runSession` gives
   * Mistral's. Unset, or late at the wait, the line is of the family `other`.
   */
  mood: Mood = async () => 'other'
  /** Picks among a family's lines not said yet (`Math.random` unless a test fixes it). */
  random: () => number = Math.random
  /** The wait lines said in this session: none is said again while its family has another. */
  readonly #said = new Set<TextKey>()
  /** The lines said aside in this session, which are not answers (`lastUserText`). */
  readonly #asides = new Set<string>()
  /** Each family's last line, not said again first when the family starts over. */
  readonly #lastWait = new Map<Family, TextKey>()

  /** A wait line of the family not said yet in the session; once all are, any but the last. */
  #waitLine(family: Family) {
    const lines = WAIT_LINES[family]
    let fresh = lines.filter((key) => !this.#said.has(key))
    if (!fresh.length) {
      for (const key of lines) this.#said.delete(key)
      fresh = lines.filter((key) => key !== this.#lastWait.get(family))
    }
    const key =
      fresh[Math.min(fresh.length - 1, Math.floor(this.random() * fresh.length))] ??
      'video_assistant.wait.other.1'
    this.#said.add(key)
    this.#lastWait.set(family, key)
    return say(key, this.#locale)
  }

  /** Stops the later parts already queued: LiveKit's own interruption stops at the warning. */
  #silenceParts() {
    for (const part of this.#parts) {
      try {
        part.interrupt()
      } catch {
        // Already said, or the session closed: nothing left to stop.
      }
    }
    this.#parts.clear()
  }

  /** No later part of any answer is said from now on (the closing line, the session's end). */
  hush() {
    this.#hushed = true
    this.#silenceParts()
    this.#stop?.abort()
  }

  override async llmNode(chatCtx: llm.ChatContext): Promise<ReadableStream<string>> {
    if (!this.greeted) return ReadableStream.from([])
    // A line said aside, or its start when the user talked over it, is not an answer.
    const text = lastUserText(chatCtx.items, (said) =>
      [...this.#asides].some((line) => line.startsWith(said)),
    )
    const history = this.#history
    const answersOffer = this.offeredToStop
    this.offeredToStop = false
    if (answersOffer && acceptsToStop(text)) {
      // The session's own control, not the brain's: the closing line follows.
      history.push({ role: 'user', text })
      this.onStopAccepted()
      return ReadableStream.from([])
    }
    // A new turn: the earlier answer stops, and its parts still queued are not said.
    const turn = ++this.#turn
    this.#silenceParts()
    this.#stop?.abort()
    const stop = new AbortController()
    this.#stop = stop
    const before = this.#pending
    let done = () => {}
    this.#pending = new Promise<void>((resolve) => {
      done = resolve
    })
    // The wait line is due this long after the turn, whatever it waits on (the brain, or the
    // answer before it, which a new question waits for).
    const deadline = performance.now() + this.waitMs
    let family: Family = 'other'
    const live = () => turn === this.#turn && !this.#hushed
    let cancelled = false
    let running = false
    let reply: ReadableStreamDefaultController<string> | undefined
    let open = true
    const voiced = () => !cancelled && live()
    const emit = (part: string) => {
      if (open && voiced()) reply?.enqueue(part)
    }
    const endReply = () => {
      if (!open) return
      open = false
      if (!cancelled) reply?.close()
    }
    /** A later part: opened at its first word, so no voice stream waits for its text. */
    const openPart = () => {
      let words: ReadableStreamDefaultController<string> | undefined
      const spoken = this.speak(
        new ReadableStream<string>({
          start: (controller) => {
            words = controller
          },
        }),
      )
      if (spoken) this.#parts.add(spoken)
      let closed = false
      return {
        push: (part: string) => {
          if (!closed) words?.enqueue(part)
        },
        end: () => {
          if (closed) return
          closed = true
          words?.close()
          if (spoken) void spoken.waitForPlayout().finally(() => this.#parts.delete(spoken))
        },
      }
    }
    const run = async () => {
      // What kind of words these are, asked as the turn runs, known by the wait (never awaited).
      void this.mood(text.slice(0, 2000), stop.signal).then(
        (found) => {
          family = found
        },
        () => {},
      )
      let said = ''
      let asked = false
      let part: ReturnType<typeof openPart> | undefined
      try {
        let waited = false
        /** A line said aside (waiting, a step), never in the answer kept; what follows is its own. */
        const sayAside = (line: string) => {
          this.#asides.add(line.trim())
          if (open) {
            emit(line)
            endReply()
          } else if (voiced()) {
            part?.end()
            part = openPart()
            part.push(line)
            part.end()
            part = undefined
          }
        }
        const sayWait = () => {
          waited = true
          sayAside(this.#waitLine(family))
        }
        let lastStep = ''
        if ((await within(before, deadline)) === WAITED) {
          sayWait()
          await before
        }
        // Interrupted, or the user moved on, while the answer before it ended: not asked.
        if (!voiced()) return
        const answer = this.#brain
          .reply({ locale: this.#locale, text, history: [...history], signal: stop.signal })
          [Symbol.asyncIterator]()
        history.push({ role: 'user', text })
        asked = true
        for (;;) {
          const pending = answer.next()
          let next = !waited && !said.trim() ? await within(pending, deadline) : await pending
          if (next === WAITED) {
            sayWait()
            next = await pending
          }
          if (next.done) break
          if (typeof next.value === 'object') {
            // A step before her first word: said once, and no wait line after it.
            waited = true
            if (next.value.step !== lastStep && !said.trim()) sayAside(next.value.step)
            lastStep = next.value.step
            continue
          }
          if (next.value === PAUSE) {
            if (open) {
              if (said.trim()) endReply()
            } else {
              part?.end()
              part = undefined
            }
            continue
          }
          said += next.value
          if (open) emit(next.value)
          else if (voiced()) {
            part ??= openPart()
            part.push(next.value)
          }
          // Interrupted in this turn: the answer is read to its end, unsaid, so `core` keeps it
          // whole. Moved on: the next turn stopped the brain, which ends here.
        }
      } catch {
        // The brain failed after words were said: what was said stands.
      } finally {
        part?.end()
        endReply()
        if (asked) history.push({ role: 'assistant', text: said })
        done()
      }
    }
    return new ReadableStream<string>(
      {
        start: (controller) => {
          reply = controller
        },
        // The turn runs from the first read (no queue: `start` does not pull); a reply LiveKit
        // cancels unread asks nothing.
        pull: () => {
          if (running) return
          running = true
          void run()
        },
        cancel: () => {
          cancelled = true
          open = false
          if (!running) {
            running = true
            done()
          }
        },
      },
      NO_QUEUE,
    )
  }
}
