// D0 v74: the question about an entry not saved holds in every container of a form (the modal
// SidePanel, FormPanel, Dialog, BottomSheet, SideBySide here; RowPanel in detail.dom.test.tsx), before every
// closing but « Annuler », the drop asked for. happy-dom keeps the focus on an element made inert
// (docs/pitfalls/2026-11-26-happy-dom-inert-focus.md): the spy drops it, as a browser does.
import { act, type ReactNode, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FormPanel } from './app/detail'
import { BottomSheet, Dialog, SidePanel } from './app/feedback'
import { SideBySide } from './business/control'
import { dialogSheetMedia } from './helpers'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
const setAttribute = Element.prototype.setAttribute
let entries: unknown[]
let at: number

beforeEach(() => {
  entries = [null]
  at = 0
  vi.spyOn(window.history, 'state', 'get').mockImplementation(() => entries[at])
  vi.spyOn(window.history, 'length', 'get').mockImplementation(() => entries.length)
  vi.spyOn(window.history, 'pushState').mockImplementation((next: unknown) => {
    entries = [...entries.slice(0, at + 1), next]
    at = entries.length - 1
  })
  vi.spyOn(window.history, 'replaceState').mockImplementation((next: unknown) => {
    entries[at] = next
  })
  vi.spyOn(window.history, 'back').mockImplementation(() => {
    if (at === 0) return
    at -= 1
    window.dispatchEvent(new PopStateEvent('popstate', { state: entries[at] }))
  })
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

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

function mount(node: ReactNode) {
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}
const q = (selector: string) => document.querySelector(selector) as HTMLElement
const button = (label: string) =>
  Array.from(document.querySelectorAll('button')).find(
    (b) => b.getAttribute('aria-label') === label || b.textContent === label,
  ) as HTMLButtonElement
function key(name: string) {
  act(() => {
    ;(document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }),
    )
  })
}

/** The title of the modal on top (the last one drawn). */
const asked = () =>
  [...document.querySelectorAll('[role="dialog"][aria-modal="true"] h2')].at(-1)?.textContent
const question = 'Enregistrer vos modifications ?'

/** A form in the modal SidePanel: one field; `dirty` types in it. */
function Beneficiary({
  onClose,
  dirty = true,
  onDiscard = () => undefined,
}: {
  onClose: () => void
  dirty?: boolean
  onDiscard?: () => void
}) {
  const [open, setOpen] = useState(true)
  const [typed, setTyped] = useState(dirty)
  return (
    <>
      <button type="button" id="opener" onClick={() => setOpen(true)}>
        {'Ajouter'}
      </button>
      <SidePanel
        open={open}
        onClose={() => {
          onClose()
          setOpen(false)
        }}
        title="Ajouter un bénéficiaire"
        submit={{ label: 'Enregistrer', onClick: () => setOpen(false) }}
        unsaved={
          typed
            ? {
                onSave: () => setTyped(false),
                onDiscard: () => {
                  onDiscard()
                  setTyped(false)
                },
              }
            : undefined
        }
      >
        <input id="name" />
      </SidePanel>
    </>
  )
}

/** A SidePanel the test drives from outside: `open` and `unsaved` by props. */
function Driven({ open, dirty, onClose }: { open: boolean; dirty: boolean; onClose: () => void }) {
  return (
    <SidePanel
      open={open}
      onClose={onClose}
      title="Ajouter un bénéficiaire"
      unsaved={dirty ? { onSave: () => undefined, onDiscard: () => undefined } : undefined}
    >
      <input id="name" />
    </SidePanel>
  )
}

/** matchMedia that answers the phone's query by `phone.on`, and tells who listens when it turns. */
function media(phone: { on: boolean; turn?: () => void }) {
  const heard = new Set<() => void>()
  phone.turn = () => {
    phone.on = !phone.on
    for (const listener of heard) listener()
  }
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        get matches() {
          return query === dialogSheetMedia && phone.on
        },
        media: query,
        addEventListener: (_: string, listener: () => void) => heard.add(listener),
        removeEventListener: (_: string, listener: () => void) => heard.delete(listener),
      }) as unknown as MediaQueryList,
  )
}

/** SideBySide with a reason field: `dirty` once typed. */
function Compare({ onClose, dirty = true }: { onClose: () => void; dirty?: boolean }) {
  const [at, setAt] = useState(0)
  return (
    <SideBySide
      open
      onClose={onClose}
      title={`Correspondance ${at + 1}`}
      position={`Correspondance ${at + 1} sur 2`}
      previous={{
        label: 'Correspondance précédente',
        onClick: at > 0 ? () => setAt(0) : undefined,
      }}
      next={{ label: 'Correspondance suivante', onClick: at < 1 ? () => setAt(1) : undefined }}
      keysLabel="correspondance précédente ou suivante"
      person={{ doc: <span /> }}
      entry={{ fields: [{ label: 'Nom', value: 'ROUVIER' }] }}
      rows={[
        { label: 'Nom', person: 'Étienne Rouvière', entry: 'Etienne ROUVIER', match: 'close' },
      ]}
      decide={<input id="why" aria-label="Motif de la décision" />}
      unsaved={dirty ? { onSave: () => undefined, onDiscard: () => undefined } : undefined}
    />
  )
}

describe('the question before closing a form, in every container (D0 v74)', () => {
  it('SidePanel: « Fermer » and Escape ask first; « Abandonner » closes', () => {
    const closed = vi.fn()
    mount(<Beneficiary onClose={closed} />)
    act(() => button('Fermer').click())
    expect(asked()).toBe(question)
    expect(document.body.textContent?.includes('Vos modifications ne sont pas enregistrées.')).toBe(
      true,
    )
    key('Escape')
    expect(asked()).toBe('Ajouter un bénéficiaire')
    key('Escape')
    expect(asked()).toBe(question)
    act(() => button('Abandonner').click())
    expect(closed).toHaveBeenCalledTimes(1)
  })

  it('SidePanel: a click on the scrim asks too', () => {
    const closed = vi.fn()
    mount(<Beneficiary onClose={closed} />)
    act(() => {
      q('.iv-scrim--side').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    })
    expect(closed).not.toHaveBeenCalled()
    expect(asked()).toBe(question)
  })

  it('SidePanel under 600 px: dragging the sheet down asks too', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: query === dialogSheetMedia,
          media: query,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
        }) as unknown as MediaQueryList,
    )
    const closed = vi.fn()
    mount(<Beneficiary onClose={closed} />)
    const head = q('.iv-sidepanel__head')
    const pointer = (type: string, y: number) =>
      act(() => {
        head.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            pointerId: 1,
            isPrimary: true,
            button: 0,
            clientY: y,
          }),
        )
      })
    pointer('pointerdown', 100)
    pointer('pointermove', 300)
    pointer('pointerup', 300)
    expect(closed).not.toHaveBeenCalled()
    expect(asked()).toBe(question)
  })

  it('SidePanel: « Annuler », the drop asked for, closes at once, the entry dropped', () => {
    const closed = vi.fn()
    const dropped = vi.fn()
    mount(<Beneficiary onClose={closed} onDiscard={dropped} />)
    act(() => button('Annuler').click())
    expect(closed).toHaveBeenCalledTimes(1)
    expect(dropped).toHaveBeenCalledTimes(1)
    expect(asked()).toBe(undefined)
  })

  it('SidePanel with no entry: « Fermer » closes at once', () => {
    const closed = vi.fn()
    mount(<Beneficiary onClose={closed} dirty={false} />)
    act(() => button('Fermer').click())
    expect(closed).toHaveBeenCalledTimes(1)
  })

  it('SidePanel: the browser’s « Retour » asks too, and a panel kept open keeps its entry', () => {
    const closed = vi.fn()
    mount(<Beneficiary onClose={closed} />)
    const depth = entries.length
    act(() => window.history.back())
    expect(asked()).toBe(question)
    // Its entry is back, so that the next « Retour » closes it again, not the page.
    expect(entries.length).toBe(depth)
    expect(at).toBe(depth - 1)
    key('Escape')
    expect(closed).not.toHaveBeenCalled()
    act(() => window.history.back())
    expect(asked()).toBe(question)
    act(() => button('Abandonner').click())
    expect(closed).toHaveBeenCalledTimes(1)
    // Closed after « Abandonner », its entry is off: the page is where it was before the panel.
    expect(at).toBe(depth - 2)
  })

  it('FormPanel: « Annuler » drops and closes at once; « Fermer » asks', () => {
    const closed = vi.fn()
    const dropped = vi.fn()
    const harness = (
      <FormPanel
        id="refusal"
        open
        onClose={closed}
        title="Refuser la pièce"
        submit={{ label: 'Refuser la pièce', onClick: () => undefined }}
        unsaved={{ onSave: () => undefined, onDiscard: dropped }}
      >
        <input id="first" />
      </FormPanel>
    )
    mount(harness)
    act(() => button('Fermer').click())
    expect(asked()).toBe(question)
    key('Escape')
    act(() => button('Annuler').click())
    expect(dropped).toHaveBeenCalledTimes(1)
    expect(closed).toHaveBeenCalledTimes(1)
  })

  it('SidePanel: its foot button (« Retour », « Fermer ») asks too', () => {
    const closed = vi.fn()
    mount(
      <SidePanel
        open
        onClose={closed}
        title="Ajouter une note"
        back="Retour"
        unsaved={{ onSave: () => undefined, onDiscard: () => undefined }}
      >
        <input id="note" />
      </SidePanel>,
    )
    act(() => button('Retour').click())
    expect(closed).not.toHaveBeenCalled()
    expect(asked()).toBe(question)
    act(() => button('Abandonner').click())
    expect(closed).toHaveBeenCalledTimes(1)
  })

  const address = (closed: () => void) => (
    <Dialog
      open
      wide
      onClose={closed}
      title="Modifier l’adresse"
      unsaved={{ onSave: () => undefined, onDiscard: () => undefined }}
      actions={null}
    >
      <input id="street" />
    </Dialog>
  )

  it('Dialog: Escape asks first; « Abandonner » closes', () => {
    const closed = vi.fn()
    mount(address(closed))
    act(() => q('#street').focus())
    key('Escape')
    expect(closed).not.toHaveBeenCalled()
    expect(asked()).toBe(question)
    act(() => button('Abandonner').click())
    expect(closed).toHaveBeenCalledTimes(1)
  })

  it('Dialog: « Fermer » asks first', () => {
    const closed = vi.fn()
    mount(address(closed))
    act(() => button('Fermer').click())
    expect(closed).not.toHaveBeenCalled()
    expect(asked()).toBe(question)
  })

  it('Dialog: a click on the scrim asks first', () => {
    const closed = vi.fn()
    mount(address(closed))
    act(() => {
      q('.iv-scrim--modal').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    })
    expect(closed).not.toHaveBeenCalled()
    expect(asked()).toBe(question)
  })

  const reason = (closed: () => void) => (
    <BottomSheet
      open
      onClose={closed}
      title="Motif"
      unsaved={{ onSave: () => undefined, onDiscard: () => undefined }}
    >
      <input id="why" />
    </BottomSheet>
  )

  it('BottomSheet: the scrim asks first; « Abandonner » closes', () => {
    const closed = vi.fn()
    mount(reason(closed))
    act(() => {
      q('.iv-scrim--sheet').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    })
    expect(closed).not.toHaveBeenCalled()
    expect(asked()).toBe(question)
    act(() => button('Abandonner').click())
    expect(closed).toHaveBeenCalledTimes(1)
  })

  it('BottomSheet: Escape and « Fermer » ask first', () => {
    const closed = vi.fn()
    mount(reason(closed))
    act(() => q('#why').focus())
    key('Escape')
    expect(closed).not.toHaveBeenCalled()
    expect(asked()).toBe(question)
    key('Escape')
    expect(asked()).toBe('Motif')
    act(() => button('Fermer').click())
    expect(closed).not.toHaveBeenCalled()
    expect(asked()).toBe(question)
  })

  it('the entry saved while it is asked (an autosave): « Abandonner » goes on and closes', () => {
    const closed = vi.fn()
    mount(<Driven open dirty onClose={closed} />)
    act(() => button('Fermer').click())
    expect(asked()).toBe(question)
    act(() => root?.render(<Driven open dirty={false} onClose={closed} />))
    expect(asked()).toBe(question)
    act(() => button('Abandonner').click())
    expect(closed).toHaveBeenCalledTimes(1)
  })

  it('the form closed by the screen while it is asked: the question goes with it', () => {
    const closed = vi.fn()
    mount(<Driven open dirty onClose={closed} />)
    act(() => button('Fermer').click())
    expect(asked()).toBe(question)
    act(() => root?.render(<Driven open={false} dirty onClose={closed} />))
    expect(asked()).toBe(undefined)
    expect(closed).not.toHaveBeenCalled()
  })

  it('SidePanel with no entry: Escape and the scrim close at once', () => {
    const closed = vi.fn()
    mount(<Beneficiary onClose={closed} dirty={false} />)
    key('Escape')
    expect(closed).toHaveBeenCalledTimes(1)
    mount(<Beneficiary onClose={closed} dirty={false} />)
    act(() => {
      q('.iv-scrim--side').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    })
    expect(closed).toHaveBeenCalledTimes(2)
  })

  it('FormPanel: the window crossing 600 px drops the desk question; it never comes back alone', () => {
    const phone = { on: false } as { on: boolean; turn: () => void }
    media(phone)
    mount(
      <FormPanel
        id="refusal"
        open
        onClose={() => undefined}
        title="Refuser la pièce"
        submit={{ label: 'Refuser la pièce', onClick: () => undefined }}
        unsaved={{ onSave: () => undefined, onDiscard: () => undefined }}
      >
        <input id="first" />
      </FormPanel>,
    )
    act(() => button('Fermer').click())
    expect(asked()).toBe(question)
    act(() => phone.turn())
    expect(asked()).toBe('Refuser la pièce')
    act(() => phone.turn())
    expect(asked()).toBe(undefined)
  })

  it('SideBySide: « Fermer la comparaison », Escape and the scrim ask first', () => {
    const closed = vi.fn()
    mount(<Compare onClose={closed} />)
    act(() => button('Fermer la comparaison').click())
    expect(asked()).toBe(question)
    key('Escape')
    expect(asked()).toBe('Correspondance 1')
    key('Escape')
    expect(asked()).toBe(question)
    key('Escape')
    act(() => {
      q('.iv-scrim--viewer').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    })
    expect(asked()).toBe(question)
    expect(closed).not.toHaveBeenCalled()
    act(() => button('Abandonner').click())
    expect(closed).toHaveBeenCalledTimes(1)
  })

  it('SideBySide: another match (the chevron, or → from the bar) asks first', () => {
    const closed = vi.fn()
    mount(<Compare onClose={closed} />)
    act(() => button('Correspondance suivante').click())
    expect(asked()).toBe(question)
    act(() => button('Abandonner').click())
    expect(asked()).toBe('Correspondance 2')
    mount(<Compare onClose={closed} />)
    act(() => q('.iv-sidepanel__title').focus())
    key('ArrowRight')
    expect(asked()).toBe(question)
    expect(closed).not.toHaveBeenCalled()
  })

  it('SideBySide: the browser’s « Retour » asks, and a comparison kept open keeps its entry', () => {
    const closed = vi.fn()
    mount(<Compare onClose={closed} />)
    act(() => window.history.back())
    expect(asked()).toBe(question)
    // Its entry is back on top, so that the next « Retour » asks again, not leaves the page.
    expect((entries[at] as { ivModal?: number } | null)?.ivModal).toBeTypeOf('number')
    key('Escape')
    act(() => window.history.back())
    expect(asked()).toBe(question)
    expect(closed).not.toHaveBeenCalled()
  })

  it('SideBySide with no reason typed: « Fermer la comparaison » closes at once', () => {
    const closed = vi.fn()
    mount(<Compare onClose={closed} dirty={false} />)
    act(() => button('Fermer la comparaison').click())
    expect(closed).toHaveBeenCalledTimes(1)
  })
})
