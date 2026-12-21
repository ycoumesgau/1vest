// The wiring of the D0 v23 components in a DOM (happy-dom): where the focus goes when a question
// changes or the help opens, what Escape and Tab do, the viewer's page and zoom, and when the fee
// bar's total is announced. happy-dom does no layout: the viewer's scroll to a page is measured
// in a browser on the gallery.
import { act, type ReactNode, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BottomSheet, Dialog, HelpPanel, WithHelp } from './app/feedback'
import { RadioCard } from './app/inputs'
import { DocumentViewer } from './app/viewer'
import { ConfirmCard, ConfirmPage, Questionnaire, QuizQuestion } from './business/journey'
import { ConcentrationGauge, FeeBar, RequestThread } from './business/subscription'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.useRealTimers()
})

function mount(node: ReactNode) {
  act(() => root?.unmount())
  document.body.innerHTML = '<button id="before">avant</button><div></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}
const rerender = (node: ReactNode) => act(() => root?.render(node))

/** A matchMedia whose queries match as `set` says, and that tells its listeners. */
function mediaMock(matching: string[]) {
  const listeners = new Set<() => void>()
  let now = matching
  const real = window.matchMedia
  window.matchMedia = ((query: string) => ({
    get matches() {
      return now.includes(query)
    },
    media: query,
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  })) as unknown as typeof window.matchMedia
  return {
    set(next: string[]) {
      now = next
      act(() => {
        for (const listener of [...listeners]) listener()
      })
    },
    restore() {
      window.matchMedia = real
    },
  }
}
const press = (
  key: string,
  target: Element = document.activeElement ?? document.body,
  shift = false,
) =>
  act(() => {
    target.dispatchEvent(
      new KeyboardEvent('keydown', { key, shiftKey: shift, bubbles: true, cancelable: true }),
    )
  })

/** A questionnaire owned as a screen owns it: the answer in state, « Suivant » refused without one. */
function OwnedQuiz({ onStep }: { onStep: (n: number) => void }) {
  const [n, setN] = useState(2)
  const [answer, setAnswer] = useState('')
  return (
    <Questionnaire
      label="Test"
      part="Connaissances"
      position={{ n, total: 12 }}
      onNext={() => {
        if (!answer) return
        onStep(n + 1)
        setN(n + 1)
        setAnswer('')
      }}
    >
      <QuizQuestion key={n} legend={`Question ${n}`}>
        {['Oui', 'Non'].map((label) => (
          <RadioCard
            key={label}
            name={`q${n}`}
            label={label}
            checked={answer === label}
            onChange={() => setAnswer(label)}
          />
        ))}
      </QuizQuestion>
    </Questionnaire>
  )
}

describe('Questionnaire', () => {
  const quiz = (n: number) => (
    <Questionnaire
      label="Test"
      part="Connaissances"
      position={{ n, total: 12 }}
      onNext={() => undefined}
    >
      <QuizQuestion key={n} legend={`Question ${n}`}>
        <RadioCard name={`q${n}`} label="Oui" />
      </QuizQuestion>
    </Questionnaire>
  )

  it('the next question takes the focus on its legend and slides in; the first one does neither', () => {
    mount(quiz(2))
    expect(document.activeElement?.tagName).toBe('BODY')
    expect(document.querySelector('.iv-quiz__q')?.classList.contains('is-entering')).toBe(false)
    rerender(quiz(3))
    // The legend is read with the position (D0 v25), the position hidden from sight.
    expect(document.activeElement?.textContent).toBe('Question 3 sur 12. Question 3')
    expect(document.activeElement?.querySelector('.iv-sr')?.textContent).toBe('Question 3 sur 12. ')
    expect(document.activeElement?.tagName).toBe('LEGEND')
    expect(document.querySelector('.iv-quiz__q')?.classList.contains('is-entering')).toBe(true)
  })

  it('grouped, only the group’s first question carries the position', () => {
    mount(
      <Questionnaire
        label="Test"
        part="Connaissances"
        position={{ n: 4, to: 5, total: 12 }}
        grouped
        onNext={() => undefined}
      >
        <QuizQuestion number={4} legend="Quatre">
          <RadioCard name="q4" label="Oui" />
        </QuizQuestion>
        <QuizQuestion number={5} legend="Cinq">
          <RadioCard name="q5" label="Oui" />
        </QuizQuestion>
      </Questionnaire>,
    )
    const legends = [...document.querySelectorAll('legend')].map((legend) => legend.textContent)
    expect(legends).toEqual(['Questions 4 à 5 sur 12. 4.Quatre', '5.Cinq'])
  })

  describe('the automatic step (D0 v30)', () => {
    beforeEach(() => {
      vi.useFakeTimers()
    })
    afterEach(() => {
      vi.useRealTimers()
    })
    const stepper = (props: { next?: 'next' | 'result'; multiple?: boolean } = {}) => {
      const onNext = vi.fn()
      mount(
        <Questionnaire
          label="Test"
          part="Connaissances"
          position={{ n: 2, total: 12 }}
          onNext={onNext}
          {...props}
        >
          <QuizQuestion legend="Question 2">
            <RadioCard name="q" label="Oui" multiple={props.multiple} />
            <RadioCard name="q" label="Non" multiple={props.multiple} />
          </QuizQuestion>
        </Questionnaire>,
      )
      const [yes, no] = [...document.querySelectorAll('input')] as HTMLInputElement[]
      return { onNext, yes: yes as HTMLInputElement, no: no as HTMLInputElement }
    }
    const pointer = (input: HTMLInputElement) =>
      act(() => {
        input.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
        input.click()
      })
    const foot = () => document.querySelector('.iv-quiz__foot') as HTMLElement
    const later = (ms: number) =>
      act(() => {
        vi.advanceTimersByTime(ms)
      })

    it('a pointer on an answer advances once, after the chosen card stayed 300 ms', () => {
      const { onNext, yes, no } = stepper()
      pointer(yes)
      expect(yes.checked).toBe(true)
      expect(onNext).not.toHaveBeenCalled()
      // The foot takes no action meanwhile, and a second choice does not skip a question.
      expect(foot().hasAttribute('inert')).toBe(true)
      pointer(no)
      later(299)
      expect(onNext).not.toHaveBeenCalled()
      later(1)
      expect(onNext).toHaveBeenCalledTimes(1)
      expect(foot().hasAttribute('inert')).toBe(false)
    })

    it('an arrow key ticks an answer without advancing; Space and Enter advance', () => {
      const { onNext, yes } = stepper()
      // A browser fires a click on the radio an arrow key reaches, with no pointer before it.
      act(() => {
        yes.click()
      })
      later(1000)
      expect(onNext).not.toHaveBeenCalled()
      act(() => {
        yes.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true }))
      })
      later(300)
      expect(onNext).toHaveBeenCalledTimes(1)
      press('Enter', yes)
      later(300)
      expect(onNext).toHaveBeenCalledTimes(2)
    })

    it('a pointer down elsewhere, then an arrow key within a second, does not advance', () => {
      const { onNext, yes, no } = stepper()
      act(() => {
        document
          .querySelector('legend')
          ?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
        yes.click()
      })
      // Down on one answer, the arrow key reaching another: no step either.
      act(() => {
        no.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
        yes.click()
      })
      later(1000)
      expect(onNext).not.toHaveBeenCalled()
    })

    it('the step reads the answer just chosen: a screen that owns it goes on to the next question', () => {
      const onStep = vi.fn()
      mount(<OwnedQuiz onStep={onStep} />)
      pointer(document.querySelector('input') as HTMLInputElement)
      later(300)
      expect(onStep).toHaveBeenCalledWith(3)
      expect(document.querySelector('legend')?.textContent).toBe('Question 3 sur 12. Question 3')
    })

    it('neither the last question nor a question with several answers advances', () => {
      for (const props of [{ next: 'result' as const }, { multiple: true }]) {
        const { onNext, yes } = stepper(props)
        pointer(yes)
        press('Enter', yes)
        later(1000)
        expect(onNext).not.toHaveBeenCalled()
        expect(foot().hasAttribute('inert')).toBe(false)
      }
    })
  })

  it('a render of the same question leaves the focus where it is', () => {
    mount(quiz(2))
    const radio = document.querySelector('input') as HTMLInputElement
    radio.focus()
    rerender(quiz(2))
    expect(document.activeElement).toBe(radio)
  })
})

describe('HelpPanel', () => {
  // As a browser does, an element made inert loses the focus it held (the help in a Dialog or a
  // sheet turns the page inert).
  beforeEach(() => {
    const setAttribute = Element.prototype.setAttribute
    vi.spyOn(Element.prototype, 'setAttribute').mockImplementation(function (
      this: Element,
      name: string,
      value: string,
    ) {
      if (name === 'inert' && this.contains(document.activeElement))
        (document.activeElement as HTMLElement).blur()
      setAttribute.call(this, name, value)
    })
  })
  afterEach(() => vi.restoreAllMocks())
  const topics = [
    { id: 'h1', title: 'Un', children: <p>{'a'}</p> },
    { id: 'h2', title: 'Deux', children: <p>{'b'}</p> },
  ]
  const page = (open: boolean, onClose: () => void, sheet?: boolean) => (
    <WithHelp
      sheet={sheet}
      onClose={onClose}
      help={
        open && (
          <HelpPanel
            title="Aide"
            target="h2"
            topics={topics}
            onClose={onClose}
            onAssistant={() => undefined}
          />
        )
      }
    >
      <input id="field" aria-label="Numéro" />
    </WithHelp>
  )

  it('opens on the heading of the topic asked, closes on Escape, and gives the focus back', () => {
    const onClose = vi.fn()
    mount(page(false, onClose))
    const opener = document.getElementById('before') as HTMLElement
    opener.focus()
    rerender(page(true, onClose))
    expect(document.activeElement?.textContent).toBe('Deux')
    expect(document.querySelector('.iv-withhelp')?.contains(document.getElementById('field'))).toBe(
      true,
    )
    press('Escape')
    expect(onClose).toHaveBeenCalledTimes(1)
    rerender(page(false, onClose))
    expect(document.activeElement).toBe(opener)
    // Closed, the help is no longer the grid's child: the sheet keeps it on one column (D0 v27);
    // the step keeps its wrapper.
    expect(document.querySelector('.iv-withhelp > .iv-help')).toBe(null)
    expect(document.querySelector('.iv-withhelp')?.contains(document.getElementById('field'))).toBe(
      true,
    )
  })

  it('keeps what was typed when it opens beside the step', () => {
    mount(page(false, () => undefined))
    const field = document.getElementById('field') as HTMLInputElement
    field.value = '123'
    rerender(page(true, () => undefined))
    expect(document.getElementById('field')).toBe(field)
    expect(field.value).toBe('123')
  })

  it('from 600 to 1 024 px it opens in a Dialog, below 600 px in a sheet, without being asked to', () => {
    const media = mediaMock(['(max-width: 1023.98px)'])
    try {
      mount(page(true, () => undefined))
      const dialog = document.querySelector('.iv-dialog[role="dialog"]') as HTMLElement
      expect(dialog.getAttribute('aria-modal')).toBe('true')
      expect(dialog.parentElement?.className).toBe('iv-scrim iv-scrim--modal')
      expect(dialog.firstElementChild?.className).toBe('iv-help')
      expect(dialog.getAttribute('aria-labelledby')).toBe(
        dialog.querySelector('.iv-help__title')?.id,
      )
      expect(document.querySelector('.iv-withhelp > .iv-help')).toBe(null)
      const wrapped = () =>
        document.querySelector('.iv-withhelp')?.contains(document.getElementById('field'))
      expect(wrapped()).toBe(true)
      media.set(['(max-width: 1023.98px)', '(max-width: 599.98px)'])
      expect(document.querySelector('.iv-sheet[role="dialog"] .iv-help')).not.toBe(null)
      expect(document.querySelector('.iv-dialog')).toBe(null)
      expect(wrapped()).toBe(true)
      // Widened, the help goes beside the step, and the step keeps its field.
      const field = document.getElementById('field')
      media.set([])
      expect(document.querySelector('.iv-withhelp > .iv-help')).not.toBe(null)
      expect(document.querySelector('[role="dialog"]')).toBe(null)
      expect(document.getElementById('field')).toBe(field)
    } finally {
      media.restore()
    }
  })

  it('crossing 1 024 px open, it keeps the focus, and still gives it back to its link', () => {
    const media = mediaMock([])
    try {
      const onClose = vi.fn()
      mount(page(false, onClose))
      const opener = document.getElementById('before') as HTMLElement
      opener.focus()
      rerender(page(true, onClose))
      const close = document.querySelector('.iv-help .iv-iconbtn') as HTMLElement
      close.focus()
      // The focus goes from the help to the help, never through the link (D0: it keeps the focus).
      const path: string[] = []
      const record = (event: FocusEvent) =>
        path.push(
          (event.target as HTMLElement).id || (event.target as HTMLElement).textContent || '',
        )
      document.addEventListener('focusin', record)
      media.set(['(max-width: 1023.98px)'])
      const dialog = document.querySelector('.iv-dialog[role="dialog"]') as HTMLElement
      expect(dialog.contains(document.activeElement)).toBe(true)
      expect(document.activeElement?.textContent).toBe('Deux')
      media.set([])
      expect(
        document.querySelector('.iv-withhelp > .iv-help')?.contains(document.activeElement),
      ).toBe(true)
      document.removeEventListener('focusin', record)
      expect(path).toEqual(['Deux', 'Deux'])
      media.set(['(max-width: 1023.98px)'])
      rerender(page(false, onClose))
      expect(document.activeElement).toBe(opener)
      // Crossed with the focus in the step, not in the help: closing still returns to the link.
      opener.focus()
      rerender(page(true, onClose))
      media.set([])
      const field = document.getElementById('field') as HTMLElement
      field.focus()
      media.set(['(max-width: 1023.98px)'])
      rerender(page(false, onClose))
      expect(document.activeElement).toBe(opener)
    } finally {
      media.restore()
    }
  })

  it('between a Dialog and a sheet the help is kept, with its focus, and closing returns to the link', () => {
    const M = '(max-width: 1023.98px)'
    const S = '(max-width: 599.98px)'
    const moves: [string[], string[]][] = [
      [[M], [M, S]],
      [[M, S], [M]],
    ]
    for (const [from, to] of moves) {
      const media = mediaMock(from)
      try {
        const onClose = vi.fn()
        mount(page(false, onClose))
        const opener = document.getElementById('before') as HTMLElement
        opener.focus()
        rerender(page(true, onClose))
        const heading = document.activeElement
        expect(heading?.textContent).toBe('Deux')
        const path: EventTarget[] = []
        const record = (event: FocusEvent) => path.push(event.target as EventTarget)
        document.addEventListener('focusin', record)
        media.set(to)
        document.removeEventListener('focusin', record)
        expect(path).toEqual([])
        expect(document.activeElement).toBe(heading)
        rerender(page(false, onClose))
        expect(document.activeElement).toBe(opener)
      } finally {
        media.restore()
      }
    }
  })

  it('mounted with the help open, then moved, closing gives the focus back to what held it', () => {
    const onClose = vi.fn()
    document.body.innerHTML = '<button id="before">avant</button><div></div>'
    const opener = document.getElementById('before') as HTMLElement
    opener.focus()
    root = createRoot(document.body.lastElementChild as HTMLElement)
    const media = mediaMock([])
    try {
      act(() => root?.render(page(true, onClose)))
      expect(document.activeElement?.textContent).toBe('Deux')
      // Moved to a Dialog, a panel mounted anew: the link is still the one WithHelp took.
      media.set(['(max-width: 1023.98px)'])
      rerender(page(false, onClose))
      expect(document.activeElement).toBe(opener)
    } finally {
      media.restore()
    }
  })

  it('in a sheet opened inside a Dialog, Tab moves once, and Escape closes the help only', () => {
    const onHelp = vi.fn()
    const onDialog = vi.fn()
    const dialog = (open: boolean) => (
      <Dialog open onClose={onDialog} title="Dialogue" actions={null}>
        <WithHelp
          sheet
          onClose={onHelp}
          help={
            open && (
              <HelpPanel
                title="Aide"
                target="h2"
                topics={topics}
                onClose={onHelp}
                onAssistant={() => undefined}
              />
            )
          }
        >
          <span>{'Étape'}</span>
        </WithHelp>
      </Dialog>
    )
    // The help opens once the Dialog is there, so the Dialog's keys were listened to first.
    mount(dialog(false))
    rerender(dialog(true))
    const help = document.querySelector('.iv-sheet[role="dialog"]') as HTMLElement
    const heading = help.querySelector('#h2 h4') as HTMLElement
    expect(document.activeElement).toBe(heading)
    press('Tab', heading)
    expect(document.activeElement).toBe(help.querySelector('.iv-help__foot .iv-button'))
    // The focus on the Dialog itself, outside the help: Escape closes the help, not the Dialog.
    const outer = document.querySelector('.iv-dialog') as HTMLElement
    outer.focus()
    press('Escape', outer)
    expect(onHelp).toHaveBeenCalledTimes(1)
    expect(onDialog).toHaveBeenCalledTimes(0)
    // With the focus in the help, its own Escape closes it, once.
    heading.focus()
    press('Escape', heading)
    expect(onHelp).toHaveBeenCalledTimes(2)
    expect(onDialog).toHaveBeenCalledTimes(0)
  })

  it.each([
    ['a sheet', [] as string[], true],
    ['a Dialog, from 600 to 1 024 px', ['(max-width: 1023.98px)'], false],
  ])(
    'in %s, Escape and Tab hold wherever the focus is, a heading or outside',
    (_, query, sheet) => {
      const media = mediaMock(query)
      try {
        const onClose = vi.fn()
        mount(page(true, onClose, sheet))
        const dialog = document.querySelector('[role="dialog"]') as HTMLElement
        const close = dialog.querySelector('.iv-iconbtn') as HTMLElement
        const assistant = dialog.querySelector('.iv-help__foot .iv-button') as HTMLElement
        // The focus is on the asked topic's heading, which Tab does not reach: Tab goes to the next
        // stop in the sheet, Shift + Tab to the one before it.
        const heading = document.activeElement as HTMLElement
        expect(heading.tagName).toBe('H4')
        press('Tab', heading)
        expect(document.activeElement).toBe(assistant)
        heading.focus()
        press('Tab', heading, true)
        expect(document.activeElement).toBe(close)
        // The focus outside the sheet: Tab brings it back, Escape closes.
        const outside = document.getElementById('before') as HTMLElement
        outside.focus()
        press('Tab', outside)
        expect(document.activeElement).toBe(close)
        outside.focus()
        press('Escape', outside)
        expect(onClose).toHaveBeenCalledTimes(1)
      } finally {
        media.restore()
      }
    },
  )

  it('inside a Dialog, its Escape closes the help, not the Dialog', () => {
    const onHelp = vi.fn()
    const onDialog = vi.fn()
    mount(
      <Dialog open onClose={onDialog} title="Dialogue" actions={null}>
        <HelpPanel title="Aide" topics={topics} onClose={onHelp} />
      </Dialog>,
    )
    press('Escape', document.querySelector('.iv-help__title') as HTMLElement)
    expect(onHelp).toHaveBeenCalledTimes(1)
    expect(onDialog).toHaveBeenCalledTimes(0)
  })

  it('in a sheet: a modal dialog named by the help’s title, Tab stays inside', () => {
    mount(page(true, () => undefined, true))
    const dialog = document.querySelector('[role="dialog"]') as HTMLElement
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    const title = document.querySelector('.iv-help__title') as HTMLElement
    expect(dialog.getAttribute('aria-labelledby')).toBe(title.id)
    expect(document.querySelector('.iv-help')?.getAttribute('aria-labelledby')).toBe(title.id)
    const close = dialog.querySelector('.iv-iconbtn') as HTMLElement
    const assistant = dialog.querySelector('.iv-help__foot .iv-button') as HTMLElement
    assistant.focus()
    press('Tab', assistant)
    expect(document.activeElement).toBe(close)
    press('Tab', close, true)
    expect(document.activeElement).toBe(assistant)
  })
})

describe('DocumentViewer', () => {
  it('next and previous change the page, + and - the zoom, inside their bounds', () => {
    mount(<DocumentViewer title="DIC" meta="PDF" pages={2} onDownload={() => undefined} />)
    const page = () => document.querySelector('.iv-docviewer__page')?.textContent
    const zoom = () => document.querySelector('.iv-docviewer__zoom')?.textContent
    const next = document.querySelector('[aria-label="Page suivante"]') as HTMLElement
    act(() => next.click())
    expect(page()).toBe('Page 2 sur 2')
    expect(next.getAttribute('aria-disabled')).toBe('true')
    act(() => next.click())
    expect(page()).toBe('Page 2 sur 2')
    press('PageDown', document.querySelector('.iv-docviewer__stage') as HTMLElement)
    expect(page()).toBe('Page 2 sur 2')
    const stage = document.querySelector('.iv-docviewer__stage') as HTMLElement
    press('PageUp', stage)
    expect(page()).toBe('Page 1 sur 2')
    press('+', stage)
    expect(zoom()).toBe('125 %')
    expect(stage.style.getPropertyValue('--zoom')).toBe('1.25')
    for (const _ of [1, 2, 3, 4, 5]) press('-', stage)
    expect(zoom()).toBe('50 %')
    // Page up on the first page stays on it.
    press('PageUp', stage)
    expect(page()).toBe('Page 1 sur 2')
  })

  it('leaves the browser’s shortcuts and the fields’ keys alone', () => {
    mount(
      <DocumentViewer
        title="DIC"
        meta="PDF"
        pages={2}
        onDownload={() => undefined}
        foot={
          <>
            <input id="note" aria-label="Note" />
            <textarea id="text" aria-label="Texte" />
            <select id="pick" aria-label="Choix" />
            <div id="rich" contentEditable suppressContentEditableWarning />
          </>
        }
      />,
    )
    const zoom = () => document.querySelector('.iv-docviewer__zoom')?.textContent
    const stage = document.querySelector('.iv-docviewer__stage') as HTMLElement
    for (const modifier of ['ctrlKey', 'metaKey', 'altKey'])
      act(() => {
        stage.dispatchEvent(
          new KeyboardEvent('keydown', { key: '-', [modifier]: true, bubbles: true }),
        )
      })
    expect(zoom()).toBe('100 %')
    for (const id of ['note', 'text', 'pick', 'rich'])
      press('+', document.getElementById(id) as HTMLElement)
    expect(zoom()).toBe('100 %')
  })

  it('writes the zoom in the language’s own way', () => {
    mount(
      <DocumentViewer title="DIC" meta="PDF" pages={2} onDownload={() => undefined} locale="en" />,
    )
    expect(document.querySelector('.iv-docviewer__zoom')?.textContent).toBe('100%')
  })

  it('scrolls to a page passed in: on mount, held to the bounds, and once the document is ready', () => {
    const scrollTo = vi.spyOn(HTMLElement.prototype, 'scrollTo').mockImplementation(() => undefined)
    try {
      const viewer = (page: number, state: 'ready' | 'loading' = 'ready') => (
        <DocumentViewer
          title="DIC"
          meta="PDF"
          pages={3}
          page={page}
          state={state}
          onDownload={() => undefined}
        />
      )
      mount(viewer(3))
      expect(scrollTo).toHaveBeenCalledTimes(1)
      rerender(viewer(1))
      expect(scrollTo).toHaveBeenCalledTimes(2)
      rerender(viewer(9))
      expect(scrollTo).toHaveBeenCalledTimes(3)
      expect(document.querySelector('.iv-docviewer__page')?.textContent).toBe('Page 3 sur 3')
      act(() => root?.unmount())
      scrollTo.mockClear()
      mount(viewer(2, 'loading'))
      expect(scrollTo).toHaveBeenCalledTimes(0)
      rerender(viewer(2))
      expect(scrollTo).toHaveBeenCalledTimes(1)
    } finally {
      scrollTo.mockRestore()
    }
  })

  it('tells the consumer a page only when it changes', () => {
    const onPage = vi.fn()
    mount(
      <DocumentViewer
        title="DIC"
        meta="PDF"
        pages={3}
        page={3}
        onPage={onPage}
        onDownload={() => undefined}
      />,
    )
    // happy-dom does no layout: every page is at the top, so a scroll reads the last page.
    const stage = document.querySelector('.iv-docviewer__stage') as HTMLElement
    act(() => {
      stage.dispatchEvent(new Event('scroll'))
    })
    expect(onPage).toHaveBeenCalledTimes(0)
  })

  it('follows a page and a zoom held by the consumer, and tells it each change', () => {
    const onPage = vi.fn()
    const onZoom = vi.fn()
    const viewer = (page: number) => (
      <DocumentViewer
        title="DIC"
        meta="PDF"
        pages={3}
        page={page}
        onPage={onPage}
        zoom={150}
        onZoom={onZoom}
        onDownload={() => undefined}
      />
    )
    mount(viewer(3))
    const page = () => document.querySelector('.iv-docviewer__page')?.textContent
    expect(page()).toBe('Page 3 sur 3')
    expect(document.querySelector('.iv-docviewer__zoom')?.textContent).toBe('150 %')
    const stage = document.querySelector('.iv-docviewer__stage') as HTMLElement
    press('PageUp', stage)
    expect(onPage).toHaveBeenLastCalledWith(2)
    press('+', stage)
    expect(onZoom).toHaveBeenLastCalledWith(200)
    rerender(viewer(1))
    expect(page()).toBe('Page 1 sur 3')
    // A page out of the document is held to its bounds.
    rerender(viewer(9))
    expect(page()).toBe('Page 3 sur 3')
  })

  it('does not change page or zoom while it loads', () => {
    mount(
      <DocumentViewer
        title="DIC"
        meta="PDF"
        pages={2}
        state="loading"
        onDownload={() => undefined}
      />,
    )
    press('+', document.querySelector('.iv-docviewer__stage') as HTMLElement)
    expect(document.querySelector('.iv-docviewer__zoom')?.textContent).toBe('100 %')
  })
})

describe('Dialog', () => {
  it('wide, below 600 px, becomes a full-screen sheet with its actions at the foot', () => {
    const media = mediaMock(['(max-width: 599.98px)'])
    try {
      const dialog = (wide: boolean) => (
        <Dialog
          open
          wide={wide}
          onClose={() => undefined}
          title="Ajouter une personne"
          actions={<button type="button">{'Ajouter'}</button>}
        >
          <input aria-label="Nom" />
        </Dialog>
      )
      mount(dialog(true))
      const sheet = document.querySelector('[role="dialog"]') as HTMLElement
      // Opened in its phone form at once: the focus is in it, not on a dialog drawn first.
      expect(sheet.contains(document.activeElement)).toBe(true)
      expect(sheet.className).toBe('iv-sheet iv-sheet--full')
      expect(sheet.parentElement?.className).toBe('iv-scrim iv-scrim--sheet iv-scrim--modal')
      expect(sheet.querySelector('.iv-sheet__head h2')?.textContent).toBe('Ajouter une personne')
      expect(sheet.querySelector('.iv-sheet__body input')).not.toBe(null)
      expect(sheet.querySelector('.iv-sheet__foot button')?.textContent).toBe('Ajouter')
      // The phone turned: the same elements, what was typed and the focus stay.
      const field = sheet.querySelector('input') as HTMLInputElement
      field.value = 'Hugues'
      field.focus()
      media.set([])
      expect(sheet.className).toBe('iv-dialog iv-dialog--wide')
      expect(document.querySelector('.iv-dialog__body input')).toBe(field)
      expect(field.value).toBe('Hugues')
      expect(document.activeElement).toBe(field)
      media.set(['(max-width: 599.98px)'])
      expect(document.querySelector('.iv-sheet__body input')).toBe(field)
      // A narrow Dialog stays a dialog.
      rerender(dialog(false))
      expect(document.querySelector('[role="dialog"]')?.className).toBe('iv-dialog')
    } finally {
      media.restore()
    }
  })

  it('a wide dialog has a head with its title and « Fermer », then its body', () => {
    mount(
      <Dialog
        open
        wide
        onClose={() => undefined}
        title="Ajouter"
        actions={<button type="button">{'OK'}</button>}
      >
        {'corps'}
      </Dialog>,
    )
    const dialog = document.querySelector('[role="dialog"]') as HTMLElement
    expect(dialog.className).toBe('iv-dialog iv-dialog--wide')
    // In this order: the head, the body, the actions.
    expect(Array.from(dialog.children, (child) => child.className)).toEqual([
      'iv-dialog__head',
      'iv-dialog__body',
      'iv-dialog__actions',
    ])
    expect(dialog.querySelector('.iv-dialog__head > h2')?.textContent).toBe('Ajouter')
    expect(dialog.querySelector('.iv-dialog__head > .iv-iconbtn')?.getAttribute('aria-label')).toBe(
      'Fermer',
    )
    expect(dialog.querySelector('.iv-dialog__body')?.textContent).toBe('corps')
    // The body of a wide dialog is content, not the dialog's description.
    expect(dialog.hasAttribute('aria-describedby')).toBe(false)
  })

  it('covers the window from a layer at the end of its .iv-app, out of a container, and holds the page while open (D0 v29)', () => {
    const page = (open: boolean) => (
      <div className="iv-app" data-theme="dark">
        <p id="page">{'Page'}</p>
        <p id="before-inert" inert>
          {'Déjà inerte'}
        </p>
        <section style={{ contain: 'layout' }}>
          <Dialog open={open} onClose={() => undefined} title="Dialogue" actions={null}>
            <input id="first" aria-label="Nom" />
          </Dialog>
        </section>
      </div>
    )
    // As a browser does, an element made inert loses the focus it held.
    const setAttribute = Element.prototype.setAttribute
    const blurring = vi.spyOn(Element.prototype, 'setAttribute').mockImplementation(function (
      this: Element,
      name: string,
      value: string,
    ) {
      if (name === 'inert' && this.contains(document.activeElement))
        (document.activeElement as HTMLElement).blur()
      setAttribute.call(this, name, value)
    })
    mount(page(false))
    const opener = document.querySelector('#page') as HTMLElement
    opener.tabIndex = -1
    opener.focus()
    rerender(page(true))
    const app = document.querySelector('.iv-app') as HTMLElement
    const scrim = document.querySelector('.iv-scrim') as HTMLElement
    expect(scrim.className).toBe('iv-scrim iv-scrim--modal')
    expect(scrim.parentElement?.parentElement).toBe(app)
    expect(app.lastElementChild).toBe(scrim.parentElement)
    expect(document.querySelector('section')?.contains(scrim)).toBe(false)
    expect(document.documentElement.classList.contains('iv-scroll-lock')).toBe(true)
    expect(document.getElementById('page')?.hasAttribute('inert')).toBe(true)
    expect(document.querySelector('section')?.hasAttribute('inert')).toBe(true)
    expect(scrim.parentElement?.hasAttribute('inert')).toBe(false)
    expect(document.activeElement?.id).toBe('first')
    rerender(page(false))
    expect(document.documentElement.classList.contains('iv-scroll-lock')).toBe(false)
    expect(document.getElementById('page')?.hasAttribute('inert')).toBe(false)
    expect(document.querySelector('section')?.hasAttribute('inert')).toBe(false)
    // What the page had made inert itself stays so.
    expect(document.getElementById('before-inert')?.hasAttribute('inert')).toBe(true)
    // The control that opened it was taken before the page turned inert, and gets the focus back.
    expect(document.activeElement).toBe(opener)
    blurring.mockRestore()
  })

  it('a BottomSheet takes the same layer and scrim; a persistent one holds nothing', () => {
    const page = (persistent: boolean) => (
      <div className="iv-app">
        <p id="page">{'Page'}</p>
        <BottomSheet
          open
          size="full"
          persistent={persistent}
          onClose={() => undefined}
          title="Filtrer"
        >
          <span>{'Contenu'}</span>
        </BottomSheet>
      </div>
    )
    mount(page(false))
    const scrim = document.querySelector('[data-iv-modals] > .iv-scrim') as HTMLElement
    expect(scrim.className).toBe('iv-scrim iv-scrim--sheet iv-scrim--modal')
    expect(scrim.firstElementChild?.className).toBe('iv-sheet iv-sheet--full')
    expect(document.documentElement.classList.contains('iv-scroll-lock')).toBe(true)
    rerender(page(true))
    expect(document.querySelector('.iv-scrim')).toBe(null)
    expect(document.querySelector('.iv-sheet--persistent')?.closest('[data-iv-modals]')).toBe(null)
    expect(document.documentElement.classList.contains('iv-scroll-lock')).toBe(false)
    expect(document.getElementById('page')?.hasAttribute('inert')).toBe(false)
  })

  it('a modal inside another: the page stays held until the last one closes', () => {
    const page = (help: boolean, dialog = true) => (
      <div className="iv-app">
        <p id="page">{'Page'}</p>
        <Dialog open={dialog} onClose={() => undefined} title="Dialogue" actions={null}>
          <WithHelp
            sheet
            onClose={() => undefined}
            help={help && <HelpPanel title="Aide" topics={[]} onClose={() => undefined} />}
          >
            <span>{'Étape'}</span>
          </WithHelp>
        </Dialog>
      </div>
    )
    mount(page(false))
    rerender(page(true))
    const layer = document.querySelector('[data-iv-modals]') as HTMLElement
    // Both scrims in the one layer of their .iv-app.
    expect(layer.querySelectorAll(':scope > .iv-scrim--modal').length).toBe(2)
    rerender(page(false))
    expect(document.documentElement.classList.contains('iv-scroll-lock')).toBe(true)
    expect(document.getElementById('page')?.hasAttribute('inert')).toBe(true)
    rerender(page(false, false))
    expect(document.documentElement.classList.contains('iv-scroll-lock')).toBe(false)
    expect(document.getElementById('page')?.hasAttribute('inert')).toBe(false)
  })

  it('opens on its first stop, never on a hidden input', () => {
    mount(
      <Dialog open onClose={() => undefined} title="Dialogue" actions={null}>
        <input type="hidden" name="id" />
        <input id="first" aria-label="Nom" />
      </Dialog>,
    )
    expect(document.activeElement?.id).toBe('first')
  })
})

describe('FeeBar', () => {
  const live = () => document.querySelector('.iv-feebar__say')?.textContent
  const opened = 'Total à régler : 20 800,00 €, dont 800,00 € de frais d’entrée.'

  it('holds the total the page opened with, which a status does not announce, and keeps it', () => {
    vi.useFakeTimers()
    mount(<FeeBar amount={20_000} rate={4} />)
    expect(live()).toBe(opened)
    act(() => vi.advanceTimersByTime(1000))
    expect(live()).toBe(opened)
  })

  it('says the new total once typing has stopped for 500 ms, not at each digit', () => {
    vi.useFakeTimers()
    mount(<FeeBar amount={20_000} rate={4} />)
    rerender(<FeeBar amount={2_500} rate={4} />)
    act(() => vi.advanceTimersByTime(300))
    rerender(<FeeBar amount={25_000} rate={4} />)
    act(() => vi.advanceTimersByTime(499))
    expect(live()).toBe(opened)
    act(() => vi.advanceTimersByTime(1))
    expect(live()).toBe('Total à régler : 26 000,00 €, dont 1 000,00 € de frais d’entrée.')
  })

  it('chooses its sentence by the rate: « sans frais » at 0 %, the fee at 4 % even when it is 0,00 €', () => {
    vi.useFakeTimers()
    mount(<FeeBar rate={0} />)
    expect(live()).toBe('')
    rerender(<FeeBar amount={100_000} rate={0} />)
    act(() => vi.advanceTimersByTime(500))
    expect(live()).toBe('Total à régler : 100 000,00 €, sans frais d’entrée.')
    rerender(<FeeBar amount={0.1} rate={4} />)
    act(() => vi.advanceTimersByTime(500))
    expect(live()).toBe('Total à régler : 0,10 €, dont 0,00 € de frais d’entrée.')
  })

  it('empties at once on an amount in error or emptied, and speaks again once it is valid', () => {
    vi.useFakeTimers()
    mount(<FeeBar amount={20_000} rate={4} />)
    rerender(<FeeBar amount={5_000} rate={4} invalid />)
    expect(live()).toBe('')
    rerender(<FeeBar amount={20_000} rate={4} />)
    act(() => vi.advanceTimersByTime(500))
    expect(live()).toBe(opened)
    rerender(<FeeBar rate={4} />)
    expect(live()).toBe('')
  })

  it('says a total still pending in the language the page turned to', () => {
    vi.useFakeTimers()
    mount(<FeeBar amount={20_000} rate={4} />)
    rerender(<FeeBar amount={25_000} rate={4} />)
    act(() => vi.advanceTimersByTime(200))
    rerender(<FeeBar amount={25_000} rate={4} locale="en" />)
    act(() => vi.advanceTimersByTime(500))
    expect(live()).toBe('Total to pay: €26,000.00, including an entry fee of €1,000.00.')
  })

  it('shows the new figures at once when motion is reduced', () => {
    document.documentElement.classList.add('iv-reduce')
    try {
      mount(<FeeBar amount={20_000} rate={4} />)
      rerender(<FeeBar amount={50_000} rate={4} />)
      expect(document.querySelector('.iv-feebar__total dd')?.textContent).toBe('52 000,00 €')
    } finally {
      document.documentElement.classList.remove('iv-reduce')
    }
  })

  it('rolls the figures to their value otherwise', () => {
    vi.useFakeTimers()
    mount(<FeeBar amount={20_000} rate={4} />)
    rerender(<FeeBar amount={50_000} rate={4} />)
    const total = () => document.querySelector('.iv-feebar__total dd')?.textContent
    expect(total()).toBe('20 800,00 €')
    act(() => vi.advanceTimersByTime(400))
    expect(total()).toBe('52 000,00 €')
  })
})

describe('ConcentrationGauge', () => {
  it('unticks the box when the amount it answered changes, not when the page opens', () => {
    const onAccept = vi.fn()
    const gauge = (amount: number) => (
      <ConcentrationGauge
        amount={amount}
        base={{ amount: 300_000, date: '20/11/2026' }}
        accepted
        onAccept={onAccept}
      />
    )
    mount(gauge(50_000))
    expect(onAccept).toHaveBeenCalledTimes(0)
    rerender(gauge(50_000))
    expect(onAccept).toHaveBeenCalledTimes(0)
    rerender(gauge(60_000))
    expect(onAccept).toHaveBeenCalledWith(false)
  })
})

describe('RequestThread', () => {
  it('gives a message the avatar letters it is given, its name’s otherwise (D1 « 1V »)', () => {
    const thread = (initials?: string) => (
      <RequestThread
        id="t"
        title="Raison de l’annulation"
        meta="Donnée par nos équipes"
        messages={[
          {
            id: 'm',
            who: '1vest, service investisseurs',
            time: '30/09/2025',
            body: 'Annulée.',
            initials,
          },
        ]}
      />
    )
    mount(thread('1V'))
    expect(document.querySelector('.iv-msg .iv-avatar')?.textContent).toBe('1V')
    rerender(thread())
    expect(document.querySelector('.iv-msg .iv-avatar')?.textContent).toBe('1S')
  })
})

describe('ConfirmCard', () => {
  it('leaves the stacking of its pairs to the sheet, and is no container while edited (D0 v28)', () => {
    const card = (editing?: boolean) => (
      <ConfirmCard
        id="c"
        title="Identité"
        status={{ tone: 'success', label: 'À jour' }}
        items={[{ label: 'Nom', value: 'Montclar' }]}
        editing={editing}
        form={<input aria-label="Nom" />}
      />
    )
    mount(
      <ConfirmPage
        pairs
        summary={{ title: 'Résumé', text: 'Trois blocs.' }}
        onConfirm={() => undefined}
      >
        {card()}
      </ConfirmPage>,
    )
    expect(document.querySelector('.iv-confirm .iv-kv')?.className).toBe('iv-kv')
    expect(document.querySelector('.iv-confirm')?.className).toBe('iv-box iv-confirm')
    rerender(card(true))
    expect(document.querySelector('.iv-confirm')?.className).toBe(
      'iv-box iv-confirm iv-confirm--open',
    )
  })

  it('names its edit button as the screen does, « Modifier » otherwise (D1 `InfosAJour`)', () => {
    const card = (editLabel?: string) => (
      <ConfirmCard
        id="c"
        title="Vos informations"
        status={{ tone: 'success', label: 'À jour' }}
        items={[{ label: 'Nom', value: 'Montclar' }]}
        onConfirm={() => undefined}
        onEdit={() => undefined}
        editLabel={editLabel}
      />
    )
    mount(card('Modifier une information'))
    const labels = () =>
      [...document.querySelectorAll('.iv-confirm button')].map((b) => b.textContent)
    expect(labels().includes('Modifier une information')).toBe(true)
    rerender(card())
    expect(labels().includes('Modifier')).toBe(true)
  })
})
