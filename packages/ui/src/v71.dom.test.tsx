// D0 v71 and v72: what is left on a long work screen (RemainingWork, the tab's count, JumpMark),
// and a short form opened from another in the narrow panel with no scrim (FormPanel). happy-dom
// does no layout: the blocks' places are given to `getBoundingClientRect`. It keeps the focus on
// an element made inert (docs/pitfalls/2026-11-26-happy-dom-inert-focus.md): the spy drops it, as
// a browser does.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, type ReactNode, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FormPanel, RowPanel } from './app/detail'
import { Dialog, SidePanel } from './app/feedback'
import { JumpMark, RemainingWork } from './app/remaining'
import { AppTabs, AppTabsNav } from './app/tabs'
import { EntitySwitcher } from './business/institutional'
import { PhaseBar } from './business/phases'
import { dialogSheetMedia, firstField } from './helpers'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const sheet = readFileSync(join(__dirname, '../design-system/components/bundle.css'), 'utf8')
const kit = readFileSync(join(__dirname, '../styles/kit.css'), 'utf8')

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

describe('RemainingWork (D0 v71)', () => {
  it('under the title: what is left in bold, then each tab that holds some, as a link', () => {
    mount(
      <RemainingWork
        tabs={[
          { label: 'Pièces', href: '#pieces', count: 1 },
          { label: 'Historique', href: '#history', count: 0 },
          { label: 'Contrôles', href: '#checks', count: 5 },
        ]}
      />,
    )
    const line = q('p.iv-todo')
    expect(line.className).toBe('iv-todo')
    expect(line.querySelector('.iv-i.iv-todo__icon[style*="--iv-icon-flag"]')).not.toBe(null)
    expect(line.querySelector('b')?.textContent).toBe('Avant la décision : 6 actions.')
    expect(line.textContent).toBe('Avant la décision : 6 actions. 1 dans Pièces, 5 dans Contrôles')
    expect([...line.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual([
      '#pieces',
      '#checks',
    ])
  })

  it('the count is the screen’s when it gives one: an action outside any tab counts too', () => {
    mount(
      <RemainingWork
        count={7}
        tabs={[
          { label: 'Pièces', href: '#pieces', count: 1 },
          { label: 'Contrôles', href: '#checks', count: 5 },
        ]}
        locale="en"
      />,
    )
    expect(q('.iv-todo').textContent).toBe(
      'Before the decision: 7 actions. 1 in Pièces, 5 in Contrôles',
    )
  })

  it('one action, in the singular; nothing left, the decision can be made', () => {
    mount(<RemainingWork tabs={[{ label: 'Pièces', href: '#pieces', count: 1 }]} />)
    expect(q('.iv-todo b').textContent).toBe('Avant la décision : 1 action.')
    act(() => root?.render(<RemainingWork tabs={[{ label: 'Pièces', href: '#p', count: 0 }]} />))
    const done = q('p.iv-todo')
    expect(done.className).toBe('iv-todo iv-todo--done')
    expect(done.querySelector('.iv-i.iv-todo__icon[style*="--iv-icon-check-circle"]')).not.toBe(
      null,
    )
    expect(done.textContent).toBe('Tout est fait. Vous pouvez prendre la décision.')
    expect(done.querySelector('a')).toBe(null)
  })

  it('a tab counts what is left in the warning’s tint, said « , 5 à faire » in the back office (D0 v90)', () => {
    mount(
      <AppTabsNav
        label="Dossier"
        space="office"
        tabs={[
          { href: '#checks', label: 'Contrôles', count: 5, todo: true },
          { href: '#messages', label: 'Messages', count: 2 },
        ]}
      />,
    )
    const [todo, unread] = [...document.querySelectorAll('.iv-apptab__count')]
    expect(todo?.className).toBe('iv-apptab__count iv-apptab__count--todo')
    expect(todo?.querySelector('.iv-sr')?.textContent).toBe(', 5 à faire')
    expect(unread?.className).toBe('iv-apptab__count')
    expect(unread?.querySelector('.iv-sr')?.textContent).toBe(', 2 non lus')
  })

  it('the same count on AppTabs, the tabs of a panel', () => {
    mount(
      <AppTabs
        label="Dossier"
        space="office"
        value="checks"
        onChange={() => undefined}
        tabs={[
          { id: 'checks', label: 'Contrôles', count: 5, todo: true, panel: null },
          { id: 'messages', label: 'Messages', count: 2, panel: null },
        ]}
      />,
    )
    const [todo, unread] = [...document.querySelectorAll('.iv-apptab__count')]
    expect(todo?.className).toBe('iv-apptab__count iv-apptab__count--todo')
    expect(todo?.querySelector('.iv-sr')?.textContent).toBe(', 5 à faire')
    expect(unread?.className).toBe('iv-apptab__count')
  })

  it('a count of actions: « 1 à faire » in the back office, « 5 actions à faire » for a client (D0 v90)', () => {
    const said = (space: 'client' | 'office', count: number, locale?: 'en') => {
      mount(
        <AppTabsNav
          label="Dossier"
          space={space}
          locale={locale}
          tabs={[{ href: '#checks', label: 'Contrôles', count, todo: true }]}
        />,
      )
      const text = document.querySelector('.iv-apptab__count .iv-sr')?.textContent
      act(() => root?.unmount())
      root = undefined
      return text
    }
    expect(said('office', 1)).toBe(', 1 à faire')
    expect(said('client', 5)).toBe(', 5 actions à faire')
    expect(said('client', 1)).toBe(', 1 action à faire')
    expect(said('office', 3, 'en')).toBe(', 3 to do')
  })

  it('the sheet draws the line, the tab’s count and the mark; a ticked row keeps its fill', () => {
    for (const rule of [
      '.iv-todo{display:flex;',
      '.iv-todo--done .iv-todo__icon{color:var(--status-success)}',
      '.iv-apptab__count--todo{background:var(--status-warning-bg);',
      '.iv-jump{position:sticky;bottom:16px;',
      '.iv-jump__go:focus-visible{outline:var(--focus-width,2px) solid var(--focus-ring-inverse);',
      '.iv-datatable tbody tr:is([aria-selected="true"],:has(>td input[type="checkbox"]:checked))>*{background:var(--state-selected)}',
    ])
      expect(sheet.includes(rule)).toBe(true)
  })
})

/** Five blocks at given tops in a 800 px window; the mark is 52 px high. */
function Work({ tops, left }: { tops: number[]; left: string[] }) {
  return (
    <>
      {tops.map((top, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed drawing
        <section key={index} id={`b${index}`} data-top={top}>
          <h3 tabIndex={-1}>{`Bloc ${index}`}</h3>
        </section>
      ))}
      <JumpMark targets={left.map((id) => ({ id, label: `Bloc ${id.slice(1)}` }))} />
    </>
  )
}

describe('JumpMark (D0 v71)', () => {
  beforeEach(() => {
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800)
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(52)
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      const top = Number(this.getAttribute('data-top') ?? 0)
      const bottom = Number(this.getAttribute('data-bottom') ?? top + 100)
      return { top, bottom, left: 0, right: 0, width: 0, height: bottom - top } as DOMRect
    })
  })

  it('says how many are left further down and names the next one, then « Y aller »', () => {
    mount(<Work tops={[0, 300, 900, 1400, 2000]} left={['b1', 'b2', 'b3']} />)
    const mark = q('div.iv-jump')
    expect(mark.querySelector('p.iv-jump__text b')?.textContent).toBe('Encore 2 à faire plus bas.')
    expect(mark.querySelector('p.iv-jump__text')?.textContent).toBe(
      'Encore 2 à faire plus bas. Le suivant : Bloc 2.',
    )
    const go = mark.querySelector('a.iv-jump__go') as HTMLAnchorElement
    expect(go.getAttribute('href')).toBe('#b2')
    expect(go.textContent).toBe('Y aller')
    // No live region: its text changes while scrolling.
    expect(mark.querySelector('[role], [aria-live]')).toBe(null)
    expect(mark.hasAttribute('aria-live')).toBe(false)
  })

  it('counts the actions a block still holds, as the line and the tabs do', () => {
    mount(
      <>
        <section id="b1" data-top={900}>
          <h3 tabIndex={-1}>{'Bloc 1'}</h3>
        </section>
        <JumpMark targets={[{ id: 'b1', label: 'Bloc 1', count: 2 }]} />
      </>,
    )
    expect(q('.iv-jump__text').textContent).toBe('Encore 2 à faire plus bas. Le suivant : Bloc 1.')
  })

  it('a block just above the mark counts as in view (the window less 52 + 16 px)', () => {
    mount(<Work tops={[0, 731, 733]} left={['b1', 'b2']} />)
    expect(q('.iv-jump__text').textContent).toBe('Encore 1 à faire plus bas. Le suivant : Bloc 2.')
  })

  it('« Y aller » brings the block and puts the focus on its title', () => {
    const into = vi.fn()
    Element.prototype.scrollIntoView = into
    mount(<Work tops={[0, 900]} left={['b1']} />)
    act(() => q('.iv-jump__go').click())
    expect(into).toHaveBeenCalledTimes(1)
    expect(document.activeElement).toBe(q('#b1 h3'))
  })

  it('in a box that scrolls, its bottom edge decides, and its own scroll moves the mark', () => {
    // The box is 420 px high in an 800 px window: a block at 500 is under its edge (420 - 68).
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.id === 'box' ? 2000 : 0
    })
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.id === 'box' ? 420 : 0
    })
    mount(
      <div id="box" style={{ overflowY: 'auto' }} data-top={0} data-bottom={420}>
        <Work tops={[0, 340, 500]} left={['b1', 'b2']} />
      </div>,
    )
    expect(q('.iv-jump__text').textContent).toBe('Encore 1 à faire plus bas. Le suivant : Bloc 2.')
    q('#b2').setAttribute('data-top', '200')
    // A box's scroll does not bubble: the mark hears it in the capture phase.
    act(() => {
      q('#box').dispatchEvent(new Event('scroll'))
    })
    expect(q('.iv-jump')).toBe(null)
  })

  it('« Y aller » focuses the block’s heading, or the block itself when it has none', () => {
    Element.prototype.scrollIntoView = vi.fn()
    mount(
      <>
        <section id="b1" data-top={900}>
          <span tabIndex={-1}>{'Repère'}</span>
          <h3 tabIndex={-1}>{'Bloc 1'}</h3>
        </section>
        <section id="b2" data-top={1400}>
          <p>{'Bloc 2'}</p>
        </section>
        <JumpMark
          targets={[
            { id: 'b1', label: 'Bloc 1' },
            { id: 'b2', label: 'Bloc 2' },
          ]}
        />
      </>,
    )
    act(() => q('.iv-jump__go').click())
    expect(document.activeElement).toBe(q('#b1 h3'))
    q('#b1').setAttribute('data-top', '0')
    act(() => {
      document.dispatchEvent(new Event('scroll'))
    })
    act(() => q('.iv-jump__go').click())
    expect(document.activeElement).toBe(q('#b2'))
    expect(q('#b2').getAttribute('tabindex')).toBe('-1')
  })

  it('goes once the last one is in view, after a scroll', () => {
    mount(<Work tops={[0, 900]} left={['b1']} />)
    expect(q('.iv-jump')).not.toBe(null)
    q('#b1').setAttribute('data-top', '200')
    act(() => {
      document.dispatchEvent(new Event('scroll'))
    })
    expect(q('.iv-jump')).toBe(null)
  })
})

function Refusal({
  dirty = false,
  onClose = () => undefined,
  fields,
}: {
  dirty?: boolean
  onClose?: () => void
  fields?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState(dirty)
  return (
    <>
      <button type="button" id="piece-zoom">
        {'Agrandir la pièce'}
      </button>
      <button type="button" id="opener" onClick={() => setOpen(true)}>
        {'Refuser la pièce'}
      </button>
      <FormPanel
        id="refusal"
        open={open}
        onClose={() => {
          onClose()
          setOpen(false)
        }}
        title="Refuser la pièce"
        submit={{ label: 'Refuser la pièce', onClick: () => setOpen(false) }}
        unsaved={
          typed ? { onSave: () => setTyped(false), onDiscard: () => setTyped(false) } : undefined
        }
      >
        {fields ?? (
          <fieldset>
            <legend>{'Motif du refus'}</legend>
            <input type="radio" id="first" name="why" />
          </fieldset>
        )}
      </FormPanel>
    </>
  )
}

/** A row's panel holding a button that opens a FormPanel. */
function Row({
  rowClosed,
  rowNext = () => undefined,
}: {
  rowClosed: () => void
  rowNext?: () => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <RowPanel
      id="row"
      row={0}
      open
      onClose={rowClosed}
      title="Ordre 1"
      position="Ordre 1 sur 1"
      previous={{ label: 'Ordre précédent' }}
      next={{ label: 'Ordre suivant', onClick: rowNext }}
      keysLabel="changer d’ordre"
    >
      <button type="button" id="opener" onClick={() => setOpen(true)}>
        {'Refuser la pièce'}
      </button>
      <FormPanel
        id="refusal"
        open={open}
        onClose={() => setOpen(false)}
        title="Refuser la pièce"
        submit={{ label: 'Refuser la pièce', onClick: () => setOpen(false) }}
      >
        <input id="first" />
      </FormPanel>
    </RowPanel>
  )
}

/** A button in the form that opens a Dialog (a confirmation) over the page. */
function OverDialog() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <input id="first" />
      <button type="button" id="confirm" onClick={() => setOpen(true)}>
        {'Voir la règle'}
      </button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="La règle"
        actions={
          <button type="button" onClick={() => setOpen(false)}>
            {'Compris'}
          </button>
        }
      >
        <p id="over">{'Un justificatif de moins de trois mois.'}</p>
      </Dialog>
    </>
  )
}

/** A matchMedia whose phone query (`dialogSheetMedia`) matches. */
function phone() {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches: query === dialogSheetMedia,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList,
  )
}

describe('FormPanel (D0 v70 to v72)', () => {
  it('narrow, with no scrim and not modal; the focus on its first field; the page stays live', () => {
    mount(<Refusal />)
    act(() => q('#opener').focus())
    act(() => q('#opener').click())
    const panel = q('#refusal')
    expect(panel.className).toBe('iv-sidepanel iv-sidepanel--narrow is-entering')
    expect(panel.parentElement?.className).toBe('iv-rowpanel iv-rowpanel--narrow')
    expect(panel.getAttribute('role')).toBe('dialog')
    expect(panel.getAttribute('aria-modal')).toBe('false')
    expect(panel.getAttribute('aria-labelledby')).toBe('refusal-t')
    expect(document.querySelector('.iv-scrim')).toBe(null)
    expect(document.querySelector('[inert]')).toBe(null)
    expect(document.activeElement).toBe(q('#first'))
    // A click on the piece beside it does not close it.
    act(() => q('#piece-zoom').click())
    expect(q('#refusal')).not.toBe(null)
  })

  it('its foot: « Annuler » then the main action, on the right (D0 v71)', () => {
    mount(<Refusal />)
    act(() => q('#opener').click())
    const actions = q('.iv-sidepanel__foot > .iv-formpanel__actions')
    expect([...actions.children].map((b) => [b.textContent, b.className])).toEqual([
      ['Annuler', 'iv-button iv-button--secondary'],
      ['Refuser la pièce', 'iv-button iv-button--primary'],
    ])
    expect(q('.iv-sidepanel__foot').children.length).toBe(1)
  })

  it('Escape or « Annuler » close it and give the focus back to the button that opened it', () => {
    const closed = vi.fn()
    mount(<Refusal onClose={closed} />)
    act(() => q('#opener').focus())
    act(() => q('#opener').click())
    key('Escape')
    expect(closed).toHaveBeenCalledTimes(1)
    expect(document.activeElement).toBe(q('#opener'))
    act(() => q('#opener').click())
    act(() => button('Annuler').click())
    expect(closed).toHaveBeenCalledTimes(2)
    expect(document.activeElement).toBe(q('#opener'))
  })

  it('with an entry not saved, the question comes first', () => {
    const closed = vi.fn()
    mount(<Refusal dirty onClose={closed} />)
    act(() => q('#opener').focus())
    act(() => q('#opener').click())
    act(() => button('Fermer').click())
    expect(closed).not.toHaveBeenCalled()
    const question = q('[role="alertdialog"], [aria-modal="true"]')
    expect(question.textContent?.includes('Enregistrer vos modifications ?')).toBe(true)
    expect(question.textContent?.includes('Vos modifications ne sont pas enregistrées.')).toBe(true)
    act(() => button('Abandonner').click())
    expect(closed).toHaveBeenCalledTimes(1)
    expect(document.activeElement).toBe(q('#opener'))
  })

  it('Escape from the page beside it closes it too; a focus moved there stays there', () => {
    const closed = vi.fn()
    mount(<Refusal onClose={closed} />)
    act(() => q('#opener').focus())
    act(() => q('#opener').click())
    act(() => q('#piece-zoom').focus())
    key('Escape')
    expect(closed).toHaveBeenCalledTimes(1)
    expect(document.activeElement).toBe(q('#piece-zoom'))
  })

  it('Escape in a Dialog open over the page closes the Dialog alone', () => {
    const closed = vi.fn()
    mount(<Refusal onClose={closed} fields={<OverDialog />} />)
    act(() => q('#opener').click())
    act(() => q('#confirm').click())
    expect(document.activeElement?.closest('[aria-modal="true"]')).not.toBe(null)
    key('Escape')
    expect(q('#over')).toBe(null)
    expect(closed).not.toHaveBeenCalled()
  })

  it('Escape in the question answers the question alone', () => {
    const closed = vi.fn()
    mount(<Refusal dirty onClose={closed} />)
    act(() => q('#opener').click())
    act(() => button('Fermer').click())
    key('Escape')
    expect(closed).not.toHaveBeenCalled()
    expect(q('#refusal')).not.toBe(null)
  })

  it('the first field that takes the focus: not hidden, not disabled; the checked radio', () => {
    mount(
      <Refusal
        fields={
          <>
            <input type="hidden" name="piece" value="recto" />
            <input id="off" disabled />
            <input type="radio" id="old" name="why" />
            <input type="radio" id="blur" name="why" defaultChecked />
          </>
        }
      />,
    )
    act(() => q('#opener').click())
    expect(document.activeElement).toBe(q('#blur'))
    const empty = document.createElement('div')
    empty.innerHTML = '<h2 class="iv-sidepanel__title"></h2><div class="iv-sidepanel__body"></div>'
    expect(firstField(empty)).toBe(empty.firstElementChild)
  })

  it('opened from a row’s panel, Escape closes the form only', () => {
    const rowClosed = vi.fn()
    const rowNext = vi.fn()
    mount(<Row rowClosed={rowClosed} rowNext={rowNext} />)
    act(() => q('#opener').focus())
    act(() => q('#opener').click())
    expect(document.activeElement).toBe(q('#first'))
    // The arrows from the form's head leave the row where it is.
    act(() => button('Fermer').focus())
    key('ArrowDown')
    expect(rowNext).not.toHaveBeenCalled()
    act(() => q('#first').focus())
    key('Escape')
    expect(q('[data-formpanel]:not(.is-leaving)')).toBe(null)
    expect(rowClosed).not.toHaveBeenCalled()
    key('Escape')
    expect(rowClosed).toHaveBeenCalledTimes(1)
  })

  it('a form still leaving leaves the keys to the row', () => {
    // The form's panel animates as it leaves: it stays, inert, until its animation ends.
    const style = window.getComputedStyle
    vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) =>
      element instanceof Element && element.hasAttribute('data-formpanel')
        ? ({ animationName: 'iv-panel-out' } as CSSStyleDeclaration)
        : style(element, pseudo),
    )
    const rowClosed = vi.fn()
    mount(<Row rowClosed={rowClosed} />)
    act(() => q('#opener').focus())
    act(() => q('#opener').click())
    act(() => button('Annuler').click())
    expect(q('[data-formpanel].is-leaving')).not.toBe(null)
    act(() => q('#opener').focus())
    key('Escape')
    expect(rowClosed).toHaveBeenCalledTimes(1)
  })

  it('a menu open on the page keeps its Escape (EntitySwitcher)', () => {
    const closed = vi.fn()
    mount(
      <>
        <EntitySwitcher
          label="Périmètre"
          value="all"
          onChange={() => undefined}
          perimeters={[
            {
              id: 'all',
              icon: 'group',
              name: 'Groupe Arvel',
              sub: 'Tout le groupe',
              group: 'G',
            },
            { id: 'one', icon: 'group', name: 'Arvel SAS', sub: 'Signataire', group: 'G' },
          ]}
        />
        <Refusal onClose={closed} />
      </>,
    )
    act(() => q('#opener').click())
    act(() => q('.iv-entityswitch__btn').click())
    expect(document.activeElement?.getAttribute('role')).toBe('menuitemradio')
    key('Escape')
    expect(document.querySelector('[role="menuitemradio"]')).toBe(null)
    expect(closed).not.toHaveBeenCalled()
    expect(q('#refusal')).not.toBe(null)
  })

  it('a phase’s reason open on the page keeps its Escape (PhaseBar)', () => {
    const closed = vi.fn()
    mount(
      <>
        <PhaseBar
          phases={[
            { name: 'Entité qui souscrit', state: 'done', href: '#entity' },
            { name: 'Dossier de l’entité', state: 'current', href: '#file' },
            { name: 'Engagement', state: 'open', href: '#commitment' },
            { name: 'Signatures', state: 'locked', why: 'Après l’engagement.' },
            { name: 'Acceptation par 1vest', state: 'locked', why: 'Après les signatures.' },
          ]}
          at={1}
        />
        <Refusal onClose={closed} />
      </>,
    )
    act(() => q('#opener').click())
    act(() => q('button.iv-phase').click())
    expect(q('button.iv-phase').getAttribute('aria-expanded')).toBe('true')
    act(() => q('#first').focus())
    key('Escape')
    expect(q('button.iv-phase').getAttribute('aria-expanded')).toBe('false')
    expect(closed).not.toHaveBeenCalled()
  })

  it('a search field that holds text keeps Escape, to empty itself', () => {
    const closed = vi.fn()
    mount(
      <Refusal onClose={closed} fields={<input id="first" type="search" defaultValue="trois" />} />,
    )
    act(() => q('#opener').click())
    expect(document.activeElement).toBe(q('#first'))
    key('Escape')
    expect(closed).not.toHaveBeenCalled()
  })

  it('stacked once its buttons do not fit on one line: the row says so, and fills the foot', () => {
    let wraps = true
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      const row = this.parentElement
      if (!row?.classList.contains('iv-formpanel__actions')) return 0
      // Stacked (column-reverse), the two tops always differ; laid out on one line
      // (wrap-reverse), they differ only when it wraps.
      const apart = wraps || row.classList.contains('iv-formpanel__actions--stacked')
      return apart && this === row.firstElementChild ? 48 : 0
    })
    // The foot's observer, called by hand; its next frame, at once.
    const observed: (() => void)[] = []
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(change: () => void) {
          observed.push(change)
        }
        observe() {}
        disconnect() {}
      },
    )
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((go) => {
      go(0)
      return 1
    })
    mount(<Refusal />)
    act(() => q('#opener').click())
    const row = q('.iv-formpanel__actions')
    expect(row.className).toBe('iv-formpanel__actions iv-formpanel__actions--stacked')
    // A wider foot, or a shorter label: measured again on one line, with no render.
    wraps = false
    for (const change of observed) change()
    expect(row.className).toBe('iv-formpanel__actions')
    wraps = true
    for (const change of observed) change()
    expect(row.className).toBe('iv-formpanel__actions iv-formpanel__actions--stacked')
    vi.unstubAllGlobals()
  })

  it('under 600 px, the rising sheet: modal, with the same foot, question and return', () => {
    phone()
    const closed = vi.fn()
    mount(<Refusal dirty onClose={closed} />)
    act(() => q('#opener').focus())
    act(() => q('#opener').click())
    const sheet = q('.iv-scrim--modal.iv-scrim--side > .iv-sidepanel')
    expect(sheet.getAttribute('aria-modal')).toBe('true')
    expect(document.querySelector('[data-formpanel]')).toBe(null)
    expect(document.activeElement).toBe(q('#first'))
    const foot = q('.iv-sidepanel__foot')
    expect(foot.children.length).toBe(1)
    expect([...q('.iv-formpanel__actions').children].map((b) => b.textContent)).toEqual([
      'Annuler',
      'Refuser la pièce',
    ])
    act(() => button('Fermer').click())
    expect(closed).not.toHaveBeenCalled()
    act(() => button('Abandonner').click())
    expect(closed).toHaveBeenCalledTimes(1)
    act(() => {
      for (const node of document.querySelectorAll<HTMLElement>('.is-leaving'))
        node.dispatchEvent(new Event('animationend', { bubbles: true }))
    })
    expect(document.activeElement).toBe(q('#opener'))
  })

  it('the kit draws its foot: stacked or under 600 px, the whole width, the main action on top', () => {
    const stretch =
      '    flex: none;\n    width: 100%;\n    flex-direction: column-reverse;\n    align-self: stretch;\n    margin-inline-start: 0;\n'
    for (const rule of [
      '.iv-formpanel__actions {\n  display: flex;\n  flex-wrap: wrap-reverse;\n  justify-content: flex-end;\n  gap: 8px;\n  margin-inline-start: auto;\n}',
      `.iv-formpanel__actions--stacked {\n${stretch.replaceAll('    ', '  ')}}`,
      '.iv-formpanel__actions--stacked > .iv-button {\n  width: 100%;\n}',
      `@media (max-width: 599.98px) {\n  .iv-formpanel__actions {\n${stretch}  }\n}`,
      `.iv-compact .iv-formpanel__actions {\n${stretch.replaceAll('    ', '  ')}}`,
    ])
      expect(kit.includes(rule)).toBe(true)
  })
})

describe('RowPanel as a row’s form, narrow included (D0 v71)', () => {
  it('`submit`: the keys, then FormActions; « Annuler » drops the entry and closes, unasked', () => {
    const closed = vi.fn()
    const dropped = vi.fn()
    mount(
      <RowPanel
        id="form"
        row="s2"
        open
        size="narrow"
        onClose={closed}
        title="SCI Les Tilleuls"
        position="2 sur 2"
        previous={{ label: 'Souscripteur précédent' }}
        next={{ label: 'Souscripteur suivant' }}
        keysLabel="changer de souscripteur"
        unsaved={{ onSave: () => undefined, onDiscard: dropped }}
        submit={{ label: 'Enregistrer', onClick: () => undefined }}
      >
        <input aria-label="Résidence fiscale" />
      </RowPanel>,
    )
    const foot = q('.iv-sidepanel__foot')
    expect([...foot.children].map((child) => child.className)).toEqual([
      'iv-keys',
      'iv-formpanel__actions',
    ])
    expect([...q('.iv-formpanel__actions').children].map((b) => b.textContent)).toEqual([
      'Annuler',
      'Enregistrer',
    ])
    act(() => button('Annuler').click())
    expect(dropped).toHaveBeenCalledTimes(1)
    expect(closed).toHaveBeenCalledTimes(1)
    expect(document.querySelector('[aria-modal="true"]')).toBe(null)
  })
})

function Address() {
  const [city, setCity] = useState('')
  return (
    <SidePanel
      open
      onClose={() => undefined}
      title="Adresse"
      start={(panel) => panel.querySelector<HTMLElement>('#street')}
      submit={{ label: 'Enregistrer', onClick: () => undefined }}
    >
      <input id="street" />
      <input id="city" value={city} onChange={(event) => setCity(event.target.value)} />
    </SidePanel>
  )
}

describe('SidePanel holding a form (D0 v70 and v71)', () => {
  it('`start` as an inline function takes the focus once, as it opens', () => {
    mount(<Address />)
    expect(document.activeElement).toBe(q('#street'))
    const city = q('#city') as HTMLInputElement
    act(() => city.focus())
    act(() => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      set?.call(city, 'Lyon')
      city.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(city.value).toBe('Lyon')
    expect(document.activeElement).toBe(city)
  })

  it('`submit` makes its foot a form’s: « Annuler » then the main action; `sub` under the title', () => {
    const closed = vi.fn()
    mount(
      <SidePanel
        open
        onClose={closed}
        title="Ajouter un bénéficiaire"
        sub="SCI Les Tilleuls"
        submit={{ label: 'Enregistrer', onClick: () => undefined }}
      >
        <input id="name" />
      </SidePanel>,
    )
    expect(q('.iv-sidepanel__titles > .iv-sidepanel__sub').textContent).toBe('SCI Les Tilleuls')
    const foot = q('.iv-sidepanel__foot')
    expect(foot.children.length).toBe(1)
    expect([...q('.iv-formpanel__actions').children].map((b) => b.textContent)).toEqual([
      'Annuler',
      'Enregistrer',
    ])
    act(() => button('Annuler').click())
    expect(closed).toHaveBeenCalledTimes(1)
  })
})
