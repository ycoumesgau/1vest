'use client'

import {
  createContext,
  type ReactNode,
  type RefObject,
  type TextareaHTMLAttributes,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { cx, Icon, tx, type WithLocale } from '../core'
import {
  type DictationEngine,
  type DictationFailure,
  insertWords,
  type MicRefusal,
} from '../dictation'
import { Button } from './actions'

const Engine = createContext<DictationEngine | undefined>(undefined)
const Refusal = createContext<MicRefusal | undefined>(undefined)

/**
 * The recognition every TextArea under it uses (D0 v81), set once by a screen or an app. The kit
 * chooses none: the engine is Voxtral (product owner, 29 November 2026), reached through a route
 * of the server, never from the kit; the browser's speech service is not used.
 */
export function DictationProvider({
  engine,
  micRefusal,
  children,
}: {
  engine: DictationEngine | undefined
  /** Every field's `micRefusal` under it, unless a field gives its own (D0 v116, #734). */
  micRefusal?: MicRefusal
  children: ReactNode
}) {
  return (
    <Engine.Provider value={engine}>
      <Refusal.Provider value={micRefusal}>{children}</Refusal.Provider>
    </Engine.Provider>
  )
}

// The silence after which a dictation stops by itself (D0 v81).
const silence = 10_000

// How long the last words are awaited after the person's stop, with a send or without (D0 v90,
// v91): past it, the late phrase is dropped and the microphone comes back.
const lastWords = 3000

/**
 * What a composer asks of its field before it sends (D0 v90): the dictation stops, and the field
 * waits for its last words, 3 s at most; it gives the text to send. Nothing to wait for, the text
 * at once; otherwise a promise. Past 3 s, the late phrase is dropped: it never reaches a field the
 * screen has emptied.
 */
export type DictationSettle = () => string | Promise<string>

/**
 * TextArea (D0 v81): a text of several lines (a decision's reason, a comment, a message, a
 * note, the origin of funds), always with dictation; a one-line field never has it. In the
 * field's bottom right corner, left of the resize handle, a ghost microphone of 28 px (36 px on a
 * phone) names itself « Dicter : » and the label. Pressed, it gives way to the moving bars
 * (`.iv-level`) and a round stop button, « Arrêter la dictée », which keeps the focus (pressed
 * from outside the field, the field takes it); the field
 * takes `.iv-input--dictating`. The words go where the caret is, or at the end without one; a
 * selection is replaced, the text already there is never erased, and one may type meanwhile. The
 * dictation stops by its button, by Escape, when the focus leaves the field, or after ten seconds
 * of silence; nothing is sent or saved by itself. A `.iv-sr` status line says the start and the
 * end, never each word. An error says so under the field (`.iv-dictate__error`), the field still
 * usable, and on the status line, since the focus is on the microphone (D0 v84): the microphone
 * refused, none found, the connection cut. Stopped by the person, the recognition may still give
 * its last phrase: until it does, or ends, the status line says « Transcription des derniers
 * mots… » once and the microphone is greyed (`aria-disabled`: it keeps the focus, a press does
 * nothing, D0 v92); « Dictée terminée » comes after, and an error then is
 * said as any other (D0 v90). Past 3 s, the late phrase is dropped and the microphone comes back
 * (D0 v91). A composer stops the dictation before it sends, through `settle`.
 * The recognition is the one given
 * by DictationProvider, or the field's own (`dictation`); without one, or with the field disabled
 * or read-only, the microphone is disabled.
 */
export function TextArea({
  label,
  value: given,
  onChange: told,
  defaultValue = '',
  help,
  error,
  keepHelp,
  optional,
  disabled,
  readOnly,
  rows = 4,
  grow,
  settle,
  dictation,
  micRefusal: givenRefusal,
  className,
  id: givenId,
  locale,
  ...textarea
}: {
  label: ReactNode
  /** The text; without it, the field keeps its own, from `defaultValue`. */
  value?: string
  onChange?: (value: string) => void
  defaultValue?: string
  help?: ReactNode
  error?: ReactNode
  /**
   * « Erreur avec aide » (D0 v94): the help stays under the error when it still helps to correct
   * (« 1 000 caractères au plus », a count), muted; `aria-describedby` names the error, then the
   * help. Without it, an error replaces the help.
   */
  keepHelp?: boolean
  /** « (facultatif) », or `'feminine'` for « (facultative) » (D3 v108 BO-26, « Note »). */
  optional?: boolean | 'feminine'
  disabled?: boolean
  readOnly?: boolean
  rows?: number
  /**
   * A field of a composer (D0 v84): it grows with its text, with no resize handle; the sheet draws
   * it in `.iv-composer`.
   */
  grow?: boolean
  /** Filled by the field: what a composer calls before it sends (D0 v90). */
  settle?: RefObject<DictationSettle | null>
  /** The recognition, over DictationProvider's. */
  dictation?: DictationEngine
  /** In the mobile app, where the refused microphone is given back (D0 v116), over the provider's. */
  micRefusal?: MicRefusal
  className?: string
  id?: string
} & WithLocale &
  Omit<
    TextareaHTMLAttributes<HTMLTextAreaElement>,
    'value' | 'defaultValue' | 'onChange' | 'rows' | 'id' | 'className' | 'disabled' | 'readOnly'
  >) {
  const autoId = useId()
  const id = givenId ?? autoId
  const [own, setOwn] = useState(defaultValue)
  const value = given ?? own
  const onChange = (next: string) => {
    if (given === undefined) setOwn(next)
    told?.(next)
  }
  // The screen's handler of the latest render: a phrase heard later never writes an old state back.
  const tell = useRef(onChange)
  tell.current = onChange
  const ids = {
    label: `${id}-label`,
    word: `${id}-dictate`,
    status: `${id}-status`,
    help: `${id}-help`,
    error: `${id}-error`,
    failure: `${id}-failure`,
  }
  const field = useRef<HTMLTextAreaElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const shared = useContext(Engine)
  const engine = dictation ?? shared
  const sharedRefusal = useContext(Refusal)
  const refusal = givenRefusal ?? sharedRefusal
  const [listening, setListening] = useState(false)
  // Stopped by the person, the last words not yet in (D0 v90): the microphone greyed.
  const [pending, setPending] = useState(false)
  const [status, setStatus] = useState('')
  const [failure, setFailure] = useState<DictationFailure | null>(null)
  // Where the person put the caret, or null: the words then go at the end.
  const caret = useRef<{ start: number; end: number } | null>(null)
  // The caret to put back after dictated words, once the text is drawn.
  const after = useRef<number | null>(null)
  const latest = useRef(value)
  latest.current = value
  const stopping = useRef<(() => void) | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  // A growing field takes the height of its text, at each render (the text may have changed).
  useLayoutEffect(() => {
    const node = field.current
    if (!grow || !node) return
    node.style.height = 'auto'
    node.style.height = `${node.scrollHeight}px`
  })

  useLayoutEffect(() => {
    const at = after.current
    const node = field.current
    if (at === null || !node) return
    after.current = null
    node.setSelectionRange(at, at)
    caret.current = { start: at, end: at }
  })

  // The dictation under way: what it hears once stopped is dropped (a late phrase, a late refusal).
  const run = useRef(0)
  // Stopped by the person, the recognition still finishes: the last phrase it gives before its
  // own end is written (the audio of the last seconds is transcribed after the stop).
  const finishing = useRef(false)
  // A composer waiting for the last words: told the text once the dictation is over.
  const waiting = useRef<((text: string) => void) | null>(null)
  // The answer a composer waits for: one for every call until the wait is over.
  const answer = useRef<Promise<string> | null>(null)
  const drop = () => {
    run.current += 1
    finishing.current = false
    clearTimeout(timer.current)
    setPending(false)
    const told = waiting.current
    waiting.current = null
    answer.current = null
    told?.(latest.current)
  }
  // The recognition's stop, called once per start: cleared before it is called, so that an engine
  // whose stop gives its last phrase and its end at once is not stopped a second time.
  const halt = () => {
    const stop = stopping.current
    stopping.current = null
    stop?.()
  }
  const end = (said: boolean, finish = false) => {
    if (finish) finishing.current = true
    else drop()
    clearTimeout(timer.current)
    // The engine may end or fail inside its stop: that inner call has said how it ended.
    const before = run.current
    halt()
    setListening(false)
    if (run.current !== before) return
    // Still finishing once stopped: the last words are awaited, said once, the microphone greyed by
    // `aria-disabled`, so that it keeps the focus (D0 v90, v92).
    if (finishing.current) {
      setPending(true)
      setStatus(tx('ui.dictate.finishing', locale))
      timer.current = setTimeout(() => {
        drop()
        setStatus(tx('ui.dictate.done', locale))
      }, lastWords)
    } else if (said) setStatus(tx('ui.dictate.done', locale))
  }
  useEffect(
    () => () => {
      run.current += 1
      clearTimeout(timer.current)
      const told = waiting.current
      waiting.current = null
      answer.current = null
      told?.(latest.current)
      const stop = stopping.current
      stopping.current = null
      stop?.()
    },
    [],
  )
  // A field made disabled or read-only while it listens stops listening, and takes no last phrase.
  const closed = disabled || readOnly
  useEffect(() => {
    if (closed && stopping.current) end(true)
    else if (closed && finishing.current) {
      drop()
      setStatus(tx('ui.dictate.done', locale))
    }
  })
  // The person's stops: the button, Escape, the focus leaving, the silence, a send. Once only: a
  // dictation already stopped is not stopped again (two handlers of one Ctrl+Enter).
  const stopByPerson = () => {
    if (stopping.current) end(true, true)
  }
  if (settle)
    settle.current = () => {
      stopByPerson()
      if (!finishing.current) return latest.current
      // Told by drop(): the last words in, an error, the field closed, or 3 s past.
      answer.current ??= new Promise<string>((resolve) => {
        waiting.current = resolve
      })
      return answer.current
    }
  const quiet = () => {
    clearTimeout(timer.current)
    timer.current = setTimeout(stopByPerson, silence)
  }
  const start = () => {
    if (!engine || closed) return
    drop()
    const mine = run.current
    const live = () => run.current === mine
    setFailure(null)
    setListening(true)
    setStatus(tx('ui.dictate.on', locale))
    // Started from outside the field (a mouse press holds the focus back): the field takes it, as
    // D0's preview does, so that Escape and the focus leaving stop the dictation, and another
    // field's dictation stops. The caret stays where the person left it, or none: the end.
    const node = field.current
    if (node && !box.current?.contains(document.activeElement)) {
      const kept = caret.current
      node.focus()
      const at = kept ?? { start: node.value.length, end: node.value.length }
      node.setSelectionRange(at.start, at.end)
      caret.current = kept
    }
    quiet()
    const stop = engine({
      // A voice still heard is no silence (D0 v81): the ten seconds start again, until a stop (the
      // last words then have their 3 s).
      heard: () => {
        if (live() && stopping.current) quiet()
      },
      words: (words) => {
        // An empty phrase (a silence) writes nothing, not even a space.
        if (!live() || !words.trim()) return
        const next = insertWords(latest.current, words, caret.current)
        after.current = next.caret
        latest.current = next.text
        // Two phrases in one event: the second follows the first, before any render.
        caret.current = { start: next.caret, end: next.caret }
        tell.current(next.text)
        // Listening, each phrase starts the silence again; finishing, the 3 s deadline holds.
        if (!finishing.current) quiet()
      },
      end: () => {
        if (live()) end(true)
      },
      failed: (why) => {
        if (!live()) return
        // Also while the last words are awaited (D0 v90): said, the text written kept.
        end(false)
        // Its sentence is worked out at render, from the refusal as it is then (D0 v116).
        setStatus(SAY_FAILURE)
        setFailure(why)
      },
    })
    // A recognition that ended or failed at once is stopped at once, never again later.
    if (live()) stopping.current = stop
    else stop()
  }

  // Back from the phone's settings, the microphone allowed (D0 v116): the refusal's message goes
  // and the kit says the microphone is ready; the dictation never starts by itself.
  const wasRefusal = useRef(refusal)
  useEffect(() => {
    const before = wasRefusal.current
    wasRefusal.current = refusal
    if (before && !refusal && failure === 'refused') {
      setFailure(null)
      setStatus(tx('ui.dictate.allowed', locale))
    }
  })

  const fault = error
  // Under the field: the dictation's error, the field's, then the help (D0 v94).
  const helped = Boolean(help) && (!fault || keepHelp)
  const described =
    [failure && ids.failure, fault && ids.error, helped && ids.help].filter(Boolean).join(' ') ||
    undefined
  return (
    <div
      className={cx(
        'iv-field iv-textarea',
        fault ? 'iv-field--error' : undefined,
        disabled && 'iv-field--disabled',
        readOnly && 'iv-field--readonly',
        className,
      )}
    >
      <label className="iv-field__label" htmlFor={id} id={ids.label}>
        {label}
        {optional && (
          <>
            {' '}
            <small>
              {tx(optional === 'feminine' ? 'ui.field.optional.f' : 'ui.field.optional', locale)}
            </small>
          </>
        )}
      </label>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: Escape and the focus leaving are caught where the textarea and its button meet; the controls are the textarea and the button. */}
      <div
        className={cx('iv-input iv-input--dictate', listening && 'iv-input--dictating')}
        ref={box}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && listening) {
            event.preventDefault()
            stopByPerson()
          }
          // Ctrl or ⌘ with Enter sends a composer (D0 v84): the dictation stops as by the button.
          else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && listening)
            stopByPerson()
        }}
        onBlur={(event) => {
          // The focus leaves the field, the textarea and its button together: the dictation ends.
          if (listening && !box.current?.contains(event.relatedTarget as Node | null))
            stopByPerson()
        }}
      >
        <textarea
          {...textarea}
          ref={field}
          id={id}
          rows={rows}
          value={value}
          disabled={disabled}
          readOnly={readOnly}
          aria-invalid={fault ? true : undefined}
          aria-describedby={described}
          onChange={(event) => {
            caret.current = {
              start: event.target.selectionStart,
              end: event.target.selectionEnd,
            }
            onChange(event.target.value)
          }}
          onSelect={(event) => {
            const node = event.currentTarget
            caret.current = { start: node.selectionStart, end: node.selectionEnd }
          }}
        />
        <span className="iv-dictate__tools">
          {listening && (
            <span className="iv-level" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
              <i />
            </span>
          )}
          <button
            type="button"
            className={cx('iv-iconbtn iv-dictate', listening && 'iv-dictate--stop')}
            aria-label={listening ? tx('ui.dictate.stop', locale) : undefined}
            aria-labelledby={listening ? undefined : ids.word}
            title={tx(listening ? 'ui.dictate.stop' : 'ui.dictate.title', locale)}
            disabled={closed || !engine}
            aria-disabled={pending || undefined}
            // A click never moves the focus (Safari does not focus a button): the textarea keeps it.
            onMouseDown={(event) => event.preventDefault()}
            // Greyed while the last words are awaited: a press does nothing (D0 v92).
            onClick={() => (pending ? undefined : listening ? stopByPerson() : start())}
          >
            {listening ? (
              <span className="iv-dictate__square" aria-hidden="true" />
            ) : (
              <Icon name="mic" />
            )}
          </button>
        </span>
      </div>
      {/* « Dicter : » and the label's text, without « (facultatif) » (D0 v81). */}
      <span id={ids.word} hidden>
        {tx('ui.dictate.for', locale)} {label}
      </span>
      <span className="iv-sr" role="status" id={ids.status}>
        {status === SAY_FAILURE ? (failure ? tx(sentence(failure, refusal), locale) : '') : status}
      </span>
      {failure && (
        <p className="iv-dictate__error" id={ids.failure}>
          <Icon name="error" />
          <span>{tx(sentence(failure, refusal), locale)}</span>
        </p>
      )}
      {/* « Ouvrir les réglages », under the message, aligned on its text (D0 v116). */}
      {failure === 'refused' && refusal && !refusal.canAsk && (
        <p className="iv-dictate__fix">
          <Button variant="secondary" size="sm" icon="settings" onClick={refusal.onOpenSettings}>
            {tx('ui.dictate.settings', locale)}
          </Button>
        </p>
      )}
      {fault && (
        <p className="iv-field__error" id={ids.error}>
          {fault}
        </p>
      )}
      {helped && (
        <p className="iv-field__help" id={ids.help}>
          {help}
        </p>
      )}
    </div>
  )
}

/** The status line's mark for « say the failure's sentence », never a text itself. */
const SAY_FAILURE = '\u0000failure'

/** The sentence of a dictation's failure: a refusal in the mobile app names the phone (D0 v116). */
function sentence(failure: DictationFailure, refusal: MicRefusal | undefined) {
  if (failure !== 'refused' || !refusal) return `ui.dictate.${failure}` as const
  return refusal.canAsk ? 'ui.dictate.refused.ask' : 'ui.dictate.refused.app'
}
