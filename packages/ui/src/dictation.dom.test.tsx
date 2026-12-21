// D0 v81: TextArea, a text of several lines with dictation. The recognition is a fake engine: the
// test says the words, the end and the refusal itself; the screen gives the real one (Voxtral).
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DictationProvider, type DictationSettle, TextArea } from './app/textarea'
import { type DictationEngine, type DictationEvents, insertWords } from './dictation'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
let host: HTMLElement

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
})

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  host.remove()
  document.body.innerHTML = ''
  vi.useRealTimers()
})

/** A recognition the test drives: `on` once started, how many times it was stopped. */
function fakeEngine() {
  const state: { on?: DictationEvents; starts: number; stops: number } = { starts: 0, stops: 0 }
  const engine: DictationEngine = (on) => {
    state.on = on
    state.starts += 1
    return () => {
      state.stops += 1
    }
  }
  return { engine, state }
}

function render(node: React.ReactNode) {
  root = createRoot(host)
  act(() => root?.render(node))
}

const field = () => host.querySelector('textarea') as HTMLTextAreaElement
const mic = () => host.querySelector('button.iv-dictate') as HTMLButtonElement
const status = () => host.querySelector('[role="status"]')?.textContent
const box = () => host.querySelector('.iv-input') as HTMLElement
const say = (state: ReturnType<typeof fakeEngine>['state'], words: string) =>
  act(() => state.on?.words(words))

/** A field the screen owns, which shows what it was told. */
function Owned({ engine, initial = '' }: { engine: DictationEngine; initial?: string }) {
  const [text, setText] = useState(initial)
  return <TextArea label="Motif" value={text} onChange={setText} dictation={engine} />
}

/** A field the screen makes disabled, or read-only, by a button. */
function Switch({
  engine,
  by = 'disabled',
}: {
  engine: DictationEngine
  by?: 'disabled' | 'readOnly'
}) {
  const [off, setOff] = useState(false)
  return (
    <>
      <TextArea label="Motif" {...{ [by]: off }} dictation={engine} />
      <button type="button" className="off" onClick={() => setOff(true)}>
        {'Couper'}
      </button>
    </>
  )
}

/** A screen that holds the field's text and closes the field by a button: what it was told. */
function Closing({ engine, told }: { engine: DictationEngine; told: (text: string) => void }) {
  const [open, setOpen] = useState(true)
  return (
    <>
      {open && <TextArea label="Motif" onChange={told} dictation={engine} />}
      <button type="button" className="close" onClick={() => setOpen(false)}>
        {'Fermer'}
      </button>
    </>
  )
}

/** A screen whose form holds the field's text and a box, written back whole on each change. */
function Form({ engine }: { engine: DictationEngine }) {
  const [form, setForm] = useState({ reason: '', ticked: false })
  return (
    <>
      <TextArea
        label="Motif"
        value={form.reason}
        onChange={(reason) => setForm({ ...form, reason })}
        dictation={engine}
      />
      <input
        type="checkbox"
        checked={form.ticked}
        onChange={(event) => setForm({ ...form, ticked: event.target.checked })}
      />
    </>
  )
}

function select(start: number, end: number) {
  act(() => {
    field().focus()
    field().setSelectionRange(start, end)
    document.dispatchEvent(new Event('selectionchange'))
  })
}

describe('insertWords (D0 v81)', () => {
  it('writes at the end without a caret, with a space when the text before has none', () => {
    expect(insertWords('Pièce reçue', 'à vérifier', null)).toEqual({
      text: 'Pièce reçue à vérifier',
      caret: 22,
    })
    expect(insertWords('', 'Pièce reçue', null)).toEqual({ text: 'Pièce reçue', caret: 11 })
    expect(insertWords('Pièce reçue ', 'à vérifier', null)).toEqual({
      text: 'Pièce reçue à vérifier',
      caret: 22,
    })
  })

  it('writes at the caret and keeps the text after it; a selection is replaced', () => {
    expect(insertWords('Pièce reçue hier', 'ce matin', { start: 11, end: 11 })).toEqual({
      text: 'Pièce reçue ce matin hier',
      caret: 20,
    })
    // D0 v84: a space after the words in the middle of a text, never two words glued.
    expect(insertWords('Pièce reçue hier', 'ce matin', { start: 12, end: 12 })).toEqual({
      text: 'Pièce reçue ce matin hier',
      caret: 20,
    })
    expect(insertWords('Pièce reçue', 'Bien', { start: 0, end: 0 })).toEqual({
      text: 'Bien Pièce reçue',
      caret: 4,
    })
    // No space before a punctuation that closes.
    for (const mark of ['.', ',', ';', ':', '!', '?', ')', '»'])
      expect(insertWords(`Reçue${mark}`, 'hier', { start: 5, end: 5 }).text).toBe(
        `Reçue hier${mark}`,
      )
    expect(insertWords('Pièce reçue hier', 'ce matin', { start: 12, end: 16 })).toEqual({
      text: 'Pièce reçue ce matin',
      caret: 20,
    })
  })
})

describe('TextArea (D0 v81)', () => {
  it('an error replaces the help; with `keepHelp` the help stays after it, both described (D0 v94)', () => {
    const { engine } = fakeEngine()
    const under = () =>
      [...(host.querySelector('.iv-textarea') as HTMLElement).children]
        .filter((n) => n.tagName === 'P')
        .map((n) => n.className)
    render(
      <TextArea
        label="Motif"
        help="1 000 caractères au plus"
        error="Trop long"
        dictation={engine}
      />,
    )
    expect(under()).toEqual(['iv-field__error'])
    expect(field().getAttribute('aria-describedby')).toBe(`${field().id}-error`)
    render(
      <TextArea
        label="Motif"
        help="1 000 caractères au plus"
        error="Trop long"
        keepHelp
        dictation={engine}
      />,
    )
    expect(under()).toEqual(['iv-field__error', 'iv-field__help'])
    expect(field().getAttribute('aria-describedby')).toBe(`${field().id}-error ${field().id}-help`)
    expect(field().getAttribute('aria-invalid')).toBe('true')
    render(<TextArea label="Motif" help="1 000 caractères au plus" keepHelp dictation={engine} />)
    expect(under()).toEqual(['iv-field__help'])
    expect(field().getAttribute('aria-describedby')).toBe(`${field().id}-help`)
  })

  it('a ghost microphone named « Dicter : » and the label, never « (facultatif) »', () => {
    const { engine } = fakeEngine()
    render(<TextArea label="Motif du refus" optional dictation={engine} />)
    const label = host.querySelector('label') as HTMLLabelElement
    expect(label.htmlFor).toBe(field().id)
    expect(label.textContent).toBe('Motif du refus (facultatif)')
    expect(mic().getAttribute('aria-labelledby')).toBe(`${field().id}-dictate`)
    expect(document.getElementById(`${field().id}-dictate`)?.textContent).toBe(
      'Dicter : Motif du refus',
    )
    expect(mic().classList.contains('iv-iconbtn')).toBe(true)
    expect(mic().disabled).toBe(false)
    expect(mic().parentElement?.classList.contains('iv-dictate__tools')).toBe(true)
    expect(box().classList.contains('iv-input--dictate')).toBe(true)
    expect(field().getAttribute('rows')).toBe('4')
    expect(host.querySelector('.iv-level')).toBe(null)
  })

  it('pressed: the bars, a stop button that keeps the focus, the field dictating, the start said', () => {
    const { engine, state } = fakeEngine()
    render(<TextArea label="Motif" dictation={engine} />)
    act(() => {
      mic().focus()
      mic().click()
    })
    expect(state.starts).toBe(1)
    expect(box().classList.contains('iv-input--dictating')).toBe(true)
    expect(host.querySelectorAll('.iv-level i').length).toBe(5)
    expect(mic().getAttribute('aria-label')).toBe('Arrêter la dictée')
    expect(mic().hasAttribute('aria-labelledby')).toBe(false)
    expect(mic().classList.contains('iv-dictate--stop')).toBe(true)
    expect(document.activeElement).toBe(mic())
    expect(status()).toBe('Dictée en cours. Le texte s’écrit à l’endroit du curseur.')
    act(() => mic().click())
    expect(state.stops).toBe(1)
    expect(box().classList.contains('iv-input--dictating')).toBe(false)
    // The last words awaited (D0 v90, v92): said once, the microphone greyed, the focus kept on it.
    expect(status()).toBe('Transcription des derniers mots…')
    expect(mic().getAttribute('aria-disabled')).toBe('true')
    expect([mic().disabled, document.activeElement === mic()]).toEqual([false, true])
    act(() => state.on?.end())
    expect(status()).toBe('Dictée terminée. Relisez le texte avant d’enregistrer.')
    expect(mic().hasAttribute('aria-disabled')).toBe(false)
  })

  it('the words go at the end without a caret, the text there kept, the caret after them', () => {
    const { engine, state } = fakeEngine()
    render(<Owned engine={engine} initial="Pièce reçue" />)
    act(() => mic().click())
    say(state, 'à vérifier')
    expect(field().value).toBe('Pièce reçue à vérifier')
    expect(field().selectionStart).toBe(22)
    say(state, 'demain')
    expect(field().value).toBe('Pièce reçue à vérifier demain')
  })

  it('the words go at the caret; a selection is replaced', () => {
    const { engine, state } = fakeEngine()
    render(<Owned engine={engine} initial="Pièce reçue hier" />)
    select(12, 16)
    act(() => mic().click())
    say(state, 'ce matin')
    expect(field().value).toBe('Pièce reçue ce matin')
    select(5, 5)
    say(state, 'bien')
    expect(field().value).toBe('Pièce bien reçue ce matin')
  })

  it('phrases in a row follow each other at the caret, the caret after the last', () => {
    const { engine, state } = fakeEngine()
    render(<Owned engine={engine} initial="Pièce reçue" />)
    select(5, 5)
    act(() => mic().click())
    say(state, 'bien')
    expect(field().value).toBe('Pièce bien reçue')
    expect([field().selectionStart, field().selectionEnd]).toEqual([10, 10])
    say(state, 'vite')
    expect(field().value).toBe('Pièce bien vite reçue')
    expect(field().selectionStart).toBe(15)
  })

  it('two phrases in one event: the second follows the first, nothing erased', () => {
    const { engine, state } = fakeEngine()
    render(<Owned engine={engine} initial="Pièce reçue hier" />)
    select(12, 16)
    act(() => mic().click())
    act(() => {
      state.on?.words('ce matin')
      state.on?.words('à dix heures')
    })
    expect(field().value).toBe('Pièce reçue ce matin à dix heures')
    expect(field().selectionStart).toBe(33)
  })

  it('a field that keeps its own text takes the words too, and tells the screen', () => {
    const { engine, state } = fakeEngine()
    const told = vi.fn()
    render(<TextArea label="Note" defaultValue="Rappel" onChange={told} dictation={engine} />)
    act(() => mic().click())
    say(state, 'le client')
    expect(field().value).toBe('Rappel le client')
    expect(told).toHaveBeenLastCalledWith('Rappel le client')
  })

  it('Escape stops it, and is held back; outside a dictation it is left alone', () => {
    const { engine, state } = fakeEngine()
    render(<TextArea label="Motif" dictation={engine} />)
    act(() => mic().click())
    const first = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    act(() => {
      field().dispatchEvent(first)
    })
    expect(first.defaultPrevented).toBe(true)
    expect(state.stops).toBe(1)
    expect(box().classList.contains('iv-input--dictating')).toBe(false)
    const again = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    act(() => {
      field().dispatchEvent(again)
    })
    expect(again.defaultPrevented).toBe(false)
  })

  it('the focus going from the field to its button keeps it; leaving the field stops it', () => {
    const { engine, state } = fakeEngine()
    render(
      <>
        <TextArea label="Motif" dictation={engine} />
        <button type="button">Ailleurs</button>
      </>,
    )
    act(() => field().focus())
    act(() => mic().click())
    act(() => mic().focus())
    expect(state.stops).toBe(0)
    act(() => field().focus())
    expect(state.stops).toBe(0)
    act(() => (host.querySelector('button:not(.iv-dictate)') as HTMLButtonElement).focus())
    expect(state.stops).toBe(1)
    expect(box().classList.contains('iv-input--dictating')).toBe(false)
  })

  it('ten seconds of silence stop it; each phrase starts the ten seconds again', () => {
    vi.useFakeTimers()
    const { engine, state } = fakeEngine()
    render(<Owned engine={engine} />)
    act(() => mic().click())
    act(() => vi.advanceTimersByTime(9_000))
    say(state, 'Bonjour')
    act(() => vi.advanceTimersByTime(9_000))
    expect(state.stops).toBe(0)
    act(() => vi.advanceTimersByTime(1_000))
    expect(state.stops).toBe(1)
    expect(box().classList.contains('iv-input--dictating')).toBe(false)
    expect(status()).toBe('Transcription des derniers mots…')
    act(() => state.on?.end())
    expect(status()).toBe('Dictée terminée. Relisez le texte avant d’enregistrer.')
  })

  it('a voice still heard is no silence: twenty seconds of speech are not cut', () => {
    vi.useFakeTimers()
    const { engine, state } = fakeEngine()
    render(<Owned engine={engine} />)
    act(() => mic().click())
    for (let second = 0; second < 20; second += 1) {
      act(() => vi.advanceTimersByTime(1_000))
      act(() => state.on?.heard())
    }
    expect(state.stops).toBe(0)
    expect(box().classList.contains('iv-input--dictating')).toBe(true)
    act(() => vi.advanceTimersByTime(10_000))
    expect(state.stops).toBe(1)
  })

  it('a voice heard once the person stopped keeps the 3 s deadline', () => {
    vi.useFakeTimers()
    const { engine, state } = fakeEngine()
    render(<Owned engine={engine} />)
    act(() => mic().click())
    act(() => mic().click())
    expect(status()).toBe('Transcription des derniers mots…')
    act(() => vi.advanceTimersByTime(2_000))
    act(() => state.on?.heard())
    act(() => vi.advanceTimersByTime(1_000))
    expect(status()).not.toBe('Transcription des derniers mots…')
  })

  it('a recognition that ends by itself ends the dictation; nothing is sent', () => {
    const { engine, state } = fakeEngine()
    const submit = vi.fn((event: SubmitEvent) => event.preventDefault())
    render(
      <form onSubmit={(event) => submit(event.nativeEvent as SubmitEvent)}>
        <TextArea label="Motif" dictation={engine} />
      </form>,
    )
    act(() => mic().click())
    act(() => state.on?.end())
    expect(box().classList.contains('iv-input--dictating')).toBe(false)
    expect(submit).not.toHaveBeenCalled()
    expect(mic().type).toBe('button')
  })

  it('a refused microphone says so under the field, the field still usable', () => {
    const { engine, state } = fakeEngine()
    render(<TextArea label="Motif" help="Visible par le client." dictation={engine} />)
    act(() => mic().click())
    act(() => state.on?.failed('refused'))
    const error = host.querySelector('p.iv-dictate__error')
    expect(error?.querySelector('.iv-i') !== null).toBe(true)
    expect(field().getAttribute('aria-describedby')).toBe(`${error?.id} ${field().id}-help`)
    expect(box().classList.contains('iv-input--dictating')).toBe(false)
    // The focus is on the microphone: the status line says it too.
    expect(status()).toBe(error?.textContent)
    expect(field().disabled).toBe(false)
    expect(mic().disabled).toBe(false)
    act(() => mic().click())
    expect(host.querySelector('.iv-dictate__error')).toBe(null)
  })

  it('no microphone, or the connection cut: said under the field and on the status line (D0 v84)', () => {
    const { engine, state } = fakeEngine()
    render(<Owned engine={engine} initial="Déjà écrit" />)
    act(() => mic().click())
    act(() => state.on?.failed('missing'))
    expect(host.querySelector('.iv-dictate__error')?.textContent).toBe(
      'Aucun micro trouvé. Branchez-en un, ou tapez le texte.',
    )
    expect(status()).toBe('Aucun micro trouvé. Branchez-en un, ou tapez le texte.')
    act(() => mic().click())
    say(state, 'puis')
    act(() => state.on?.failed('cut'))
    const cut =
      'La dictée s’est arrêtée : la connexion est coupée. Le texte déjà écrit est gardé. Réessayez, ou tapez la suite.'
    expect(host.querySelector('.iv-dictate__error')?.textContent).toBe(cut)
    expect(status()).toBe(cut)
    expect(field().value).toBe('Déjà écrit puis')
    expect(box().classList.contains('iv-input--dictating')).toBe(false)
  })

  it('stopped by the person, the last phrase is still written until the recognition ends', () => {
    const { engine, state } = fakeEngine()
    const told = vi.fn()
    render(<TextArea label="Motif" defaultValue="Vu" onChange={told} dictation={engine} />)
    act(() => mic().click())
    const late = state.on
    act(() => mic().click())
    expect(state.stops).toBe(1)
    expect(box().classList.contains('iv-input--dictating')).toBe(false)
    // The audio of the last seconds, transcribed after the stop.
    act(() => late?.words('le client'))
    expect(field().value).toBe('Vu le client')
    expect(status()).toBe('Transcription des derniers mots…')
    // A cut while the last words are awaited is said, the text written kept (D0 v90).
    act(() => late?.failed('cut'))
    expect(host.querySelector('.iv-dictate__error')?.textContent).toBe(status())
    expect(mic().hasAttribute('aria-disabled')).toBe(false)
    act(() => late?.words('trop tard'))
    act(() => late?.end())
    expect(field().value).toBe('Vu le client')
    expect(told).toHaveBeenCalledTimes(1)
    expect(state.stops).toBe(1)
  })

  it('the last words awaited 3 s at most: past them, dropped, the microphone back (D0 v91)', () => {
    vi.useFakeTimers()
    const { engine, state } = fakeEngine()
    render(<TextArea label="Motif" defaultValue="Vu" dictation={engine} />)
    act(() => mic().click())
    const late = state.on
    act(() => mic().click())
    act(() => vi.advanceTimersByTime(2_000))
    // A late phrase within the 3 s is written, and does not start the wait again.
    act(() => late?.words('le client'))
    expect(field().value).toBe('Vu le client')
    expect(mic().getAttribute('aria-disabled')).toBe('true')
    act(() => vi.advanceTimersByTime(999))
    expect(status()).toBe('Transcription des derniers mots…')
    act(() => vi.advanceTimersByTime(1))
    expect(status()).toBe('Dictée terminée. Relisez le texte avant d’enregistrer.')
    expect(mic().hasAttribute('aria-disabled')).toBe(false)
    act(() => late?.words('trop tard'))
    act(() => late?.failed('cut'))
    expect(field().value).toBe('Vu le client')
    expect(host.querySelector('.iv-dictate__error')).toBe(null)
    expect(state.stops).toBe(1)
  })

  it('Escape, the focus leaving and the silence are the person’s stops too: the last phrase is written', () => {
    vi.useFakeTimers()
    const stops: Record<string, () => void> = {
      escape: () => {
        field().dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
        )
      },
      blur: () => (host.querySelector('button:not(.iv-dictate)') as HTMLButtonElement).focus(),
      silence: () => vi.advanceTimersByTime(10_000),
      send: () => {
        field().dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }),
        )
      },
    }
    for (const [how, stop] of Object.entries(stops)) {
      const { engine, state } = fakeEngine()
      render(
        <>
          <TextArea label="Motif" defaultValue="Vu" dictation={engine} />
          <button type="button">Ailleurs</button>
        </>,
      )
      act(() => field().focus())
      act(() => mic().click())
      const late = state.on
      act(stop)
      expect([how, state.stops]).toEqual([how, 1])
      act(() => late?.words('le client'))
      expect([how, field().value]).toEqual([how, 'Vu le client'])
      act(() => late?.end())
      act(() => root?.unmount())
    }
  })

  it('an engine whose stop gives its last phrase and ends at once is stopped once', () => {
    let stops = 0
    const engine: DictationEngine = (on) => () => {
      stops += 1
      on.words('fin')
      on.end()
    }
    render(<TextArea label="Motif" defaultValue="Vu" dictation={engine} />)
    act(() => mic().click())
    act(() => mic().click())
    expect(stops).toBe(1)
    expect(field().value).toBe('Vu fin')
  })

  it('an engine that fails inside its stop: the failure is said, never « Dictée terminée » over it', () => {
    const engine: DictationEngine = (on) => () => on.failed('cut')
    render(<TextArea label="Motif" defaultValue="Vu" dictation={engine} />)
    act(() => mic().click())
    act(() => mic().click())
    expect(host.querySelector('.iv-dictate__error')?.textContent).toBe(status())
    expect(status()?.startsWith('La dictée s’est arrêtée')).toBe(true)
    expect(mic().hasAttribute('aria-disabled')).toBe(false)
  })

  it('settle, called twice while the last words are awaited: one answer for both, with them', async () => {
    const { engine, state } = fakeEngine()
    const settle: { current: DictationSettle | null } = { current: null }
    render(<TextArea label="Motif" defaultValue="Vu" dictation={engine} settle={settle} />)
    act(() => mic().click())
    const answers: (string | Promise<string> | undefined)[] = []
    act(() => {
      answers.push(settle.current?.(), settle.current?.())
    })
    expect(state.stops).toBe(1)
    act(() => state.on?.words('le client'))
    act(() => state.on?.end())
    expect(await Promise.all(answers)).toEqual(['Vu le client', 'Vu le client'])
  })

  it('unmounted while a composer waits: it is answered with the text written', async () => {
    const { engine, state } = fakeEngine()
    const settle: { current: DictationSettle | null } = { current: null }
    render(<TextArea label="Motif" defaultValue="Vu" dictation={engine} settle={settle} />)
    act(() => mic().click())
    act(() => state.on?.words('le client'))
    let answer: string | Promise<string> | undefined
    act(() => {
      answer = settle.current?.()
    })
    act(() => root?.unmount())
    root = undefined
    expect(await answer).toBe('Vu le client')
  })

  it('an empty phrase, a silence, writes nothing: not even a space', () => {
    const { engine, state } = fakeEngine()
    render(<TextArea label="Motif" defaultValue="Pièce reçue hier" dictation={engine} />)
    act(() => mic().click())
    select(12, 12)
    say(state, '')
    say(state, '  ')
    expect(field().value).toBe('Pièce reçue hier')
  })

  it('after the recognition’s end, or a new start, what the old one says is dropped', () => {
    vi.useFakeTimers()
    const { engine, state } = fakeEngine()
    const told = vi.fn()
    render(<TextArea label="Motif" defaultValue="Vu" onChange={told} dictation={engine} />)
    act(() => mic().click())
    const first = state.on
    act(() => mic().click())
    act(() => first?.end())
    act(() => first?.words('trop tard'))
    act(() => mic().click())
    const second = state.on
    act(() => mic().click())
    // While the last words are awaited, the greyed microphone starts nothing (D0 v90).
    act(() => mic().click())
    expect(state.starts).toBe(2)
    // Past the 3 s, a new start drops the old one's last phrase, its end and its error.
    act(() => vi.advanceTimersByTime(3_000))
    act(() => mic().click())
    expect(state.starts).toBe(3)
    act(() => second?.words('trop tard'))
    act(() => second?.failed('refused'))
    act(() => second?.end())
    expect(field().value).toBe('Vu')
    expect(told).not.toHaveBeenCalled()
    expect(host.querySelector('.iv-dictate__error')).toBe(null)
    expect(box().classList.contains('iv-input--dictating')).toBe(true)
    // The new dictation's own error is said.
    act(() => state.on?.failed('refused'))
    expect(host.querySelector('.iv-dictate__error') !== null).toBe(true)
  })

  it('a field closed after the person’s stop takes no last phrase', () => {
    const { engine, state } = fakeEngine()
    render(<Switch engine={engine} by="readOnly" />)
    act(() => mic().click())
    act(() => mic().click())
    expect(status()).toBe('Transcription des derniers mots…')
    act(() => (host.querySelector('button.off') as HTMLButtonElement).click())
    // No last words awaited any more: the dictation is over (D0 v90).
    expect(status()).toBe('Dictée terminée. Relisez le texte avant d’enregistrer.')
    act(() => state.on?.words('trop tard'))
    expect(field().value).toBe('')
    expect(state.stops).toBe(1)
  })

  it('a field made disabled, or read-only, while it listens stops listening', () => {
    for (const by of ['disabled', 'readOnly'] as const) {
      const { engine, state } = fakeEngine()
      render(<Switch engine={engine} by={by} />)
      act(() => mic().click())
      act(() => (host.querySelector('button.off') as HTMLButtonElement).click())
      expect(state.stops).toBe(1)
      expect(box().classList.contains('iv-input--dictating')).toBe(false)
      act(() => root?.unmount())
      root = undefined
    }
  })

  it('a press on the microphone leaves the focus in the field (Safari focuses no button)', () => {
    const { engine } = fakeEngine()
    render(<TextArea label="Motif" dictation={engine} />)
    act(() => field().focus())
    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    act(() => {
      mic().dispatchEvent(press)
    })
    expect(press.defaultPrevented).toBe(true)
    act(() => mic().click())
    expect(document.activeElement === field()).toBe(true)
  })

  it('started with the focus outside: the field takes it, Escape stops, the words at the end', () => {
    const { engine, state } = fakeEngine()
    render(<Owned engine={engine} initial="Vu" />)
    expect(document.activeElement === document.body).toBe(true)
    // A field never focused may hold its caret at the start (Chrome): the words still go at the end.
    field().setSelectionRange(0, 0)
    act(() => mic().click())
    expect(document.activeElement === field()).toBe(true)
    expect(field().selectionStart).toBe(2)
    say(state, 'le client')
    expect(field().value).toBe('Vu le client')
    act(() => {
      field().dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      )
    })
    expect(state.stops).toBe(1)
  })

  it('a second field’s microphone stops the first: one dictation at a time', () => {
    const one = fakeEngine()
    const two = fakeEngine()
    render(
      <>
        <TextArea label="Un" dictation={one.engine} />
        <TextArea label="Deux" dictation={two.engine} />
      </>,
    )
    const [a, b] = [...host.querySelectorAll('button.iv-dictate')] as HTMLButtonElement[]
    const [first, second] = [...host.querySelectorAll('textarea')]
    act(() => first?.focus())
    act(() => a?.click())
    act(() => b?.click())
    expect([one.state.stops, two.state.starts]).toEqual([1, 1])
    const dictating = [...host.querySelectorAll('.iv-input--dictating textarea')]
    expect(dictating.length === 1 && dictating[0] === second).toBe(true)
  })

  it('a refusal said at once: stopped once, never again later, the refusal kept', () => {
    let stops = 0
    const refusing: DictationEngine = (on) => {
      on.failed('refused')
      return () => {
        stops += 1
      }
    }
    render(<Switch engine={refusing} />)
    act(() => mic().click())
    expect(stops).toBe(1)
    expect(status()).toBe(host.querySelector('.iv-dictate__error')?.textContent)
    act(() => (host.querySelector('button.off') as HTMLButtonElement).click())
    expect(stops).toBe(1)
    expect(status()).toBe(host.querySelector('.iv-dictate__error')?.textContent)
  })

  it('a phrase tells the screen’s latest handler: what changed meanwhile is kept', () => {
    const { engine, state } = fakeEngine()
    render(<Form engine={engine} />)
    act(() => mic().click())
    act(() => (host.querySelector('input[type="checkbox"]') as HTMLInputElement).click())
    say(state, 'Bonjour')
    expect(field().value).toBe('Bonjour')
    expect((host.querySelector('input[type="checkbox"]') as HTMLInputElement).checked).toBe(true)
  })

  it('a disabled or read-only field, or no recognition, disables the microphone', () => {
    const { engine } = fakeEngine()
    render(
      <>
        <TextArea label="Un" disabled dictation={engine} />
        <TextArea label="Deux" readOnly dictation={engine} />
      </>,
    )
    const mics = [...host.querySelectorAll('button.iv-dictate')] as HTMLButtonElement[]
    expect(mics.map((button) => button.disabled)).toEqual([true, true])
    act(() => root?.unmount())
    root = undefined
    // The kit chooses no recognition, even where the browser has one: the screen gives Voxtral's.
    ;(window as unknown as Record<string, unknown>).webkitSpeechRecognition = class {}
    render(<TextArea label="Trois" />)
    expect(mic().disabled).toBe(true)
    delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition
  })

  it('DictationProvider gives the recognition once; a field’s own wins', () => {
    const shared = fakeEngine()
    const own = fakeEngine()
    render(
      <DictationProvider engine={shared.engine}>
        <TextArea label="Un" />
        <TextArea label="Deux" dictation={own.engine} />
      </DictationProvider>,
    )
    const mics = [...host.querySelectorAll('button.iv-dictate')] as HTMLButtonElement[]
    act(() => mics[0]?.click())
    expect([shared.state.starts, own.state.starts]).toEqual([1, 0])
    act(() => mics[0]?.click())
    act(() => mics[1]?.click())
    expect([shared.state.starts, own.state.starts]).toEqual([1, 1])
  })

  it('an error replaces the help, and marks the field', () => {
    render(<TextArea label="Motif" help="Aide" error="Écrivez le motif." />)
    expect(field().getAttribute('aria-invalid')).toBe('true')
    expect(field().getAttribute('aria-describedby')).toBe(`${field().id}-error`)
    expect(host.querySelector('.iv-field__help')).toBe(null)
    expect(host.querySelector('.iv-field')?.classList.contains('iv-field--error')).toBe(true)
  })

  it('unmounted while dictating: the recognition stops, and what it says after reaches no one', () => {
    const { engine, state } = fakeEngine()
    const told = vi.fn()
    render(<Closing engine={engine} told={told} />)
    act(() => mic().click())
    act(() => (host.querySelector('button.close') as HTMLButtonElement).click())
    expect(state.stops).toBe(1)
    act(() => state.on?.words('trop tard'))
    act(() => state.on?.failed('refused'))
    act(() => state.on?.end())
    expect(told).not.toHaveBeenCalled()
    expect(state.stops).toBe(1)
  })

  it('in English, the words of the microphone and the status', () => {
    const { engine } = fakeEngine()
    render(<TextArea label="Reason" dictation={engine} locale="en" />)
    expect(document.getElementById(`${field().id}-dictate`)?.textContent).toBe('Dictate: Reason')
    act(() => mic().click())
    expect(mic().getAttribute('aria-label')).toBe('Stop dictation')
  })
})
