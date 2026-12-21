// D0 v58 and v60: a row's detail over its table (RowPanel) and a match compared full screen
// (SideBySide), in a DOM (happy-dom): the keys, where the focus goes, the question about an
// unsaved entry. happy-dom keeps the focus on an element made inert
// (docs/pitfalls/2026-11-26-happy-dom-inert-focus.md): a browser drops it, as the spy does.
import { act, useRef, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RowPanel } from './app/detail'
import { SearchField, SegmentedControl } from './app/inputs'
import { PieceViewer } from './app/viewer'
import { ScreeningHit, SideBySide } from './business/control'
import { freeKey, type RowGuard, throughGuard } from './helpers'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
const setAttribute = Element.prototype.setAttribute

// A history as a browser keeps it: its entries, the current one, and a popstate after a move
// back (a modal closed by the page takes its entry back; « Retour » in the browser).
let entries: unknown[]
let at: number
function goBack() {
  if (at === 0) return
  at -= 1
  window.dispatchEvent(new PopStateEvent('popstate', { state: entries[at] }))
}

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
  vi.spyOn(window.history, 'back').mockImplementation(goBack)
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

function mount(node: React.ReactNode) {
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}
const q = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector(selector) as T
function key(name: string, on?: Element | null, with_: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', {
    key: name,
    bubbles: true,
    cancelable: true,
    ...with_,
  })
  act(() => {
    ;(on ?? document.activeElement ?? document.body).dispatchEvent(event)
  })
}
const button = (label: string) =>
  Array.from(document.querySelectorAll('button')).find(
    (b) => b.getAttribute('aria-label') === label || b.textContent === label,
  ) as HTMLButtonElement

const saved = vi.fn((): unknown => undefined)
const rows = ['Agathe Périssol', 'Lucien Bardoux', 'Fabien Roussillon']

/**
 * A table of three rows, its open row's link naming the panel; `dirty` types in the panel. A
 * click on a row goes through the panel's question; the foot's action closes it.
 */
function Payments({
  dirty = false,
  names = rows,
  narrow,
}: {
  dirty?: boolean
  names?: string[]
  narrow?: boolean
}) {
  const [open, setOpen] = useState<number | undefined>(0)
  const [typed, setTyped] = useState(dirty)
  const [term, setTerm] = useState('rend')
  const guard: RowGuard = useRef(null)
  const go = (index: number) => (names[index] ? () => setOpen(index) : undefined)
  return (
    <>
      <div className="iv-datatable-wrap">
        <table>
          <tbody>
            {names.map((name, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: two rows may share a name; the rows never move
              <tr key={`${name}-${index}`} aria-current={index === open ? 'true' : undefined}>
                <td>
                  <a
                    href={`#${index}`}
                    id={`row-${index}`}
                    aria-expanded={index === open ? true : undefined}
                    aria-controls={index === open ? 'panel' : undefined}
                    onClick={(event) => {
                      event.preventDefault()
                      throughGuard(guard, () => setOpen(index))
                    }}
                  >
                    {name}
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p id="outside" tabIndex={-1}>
        {'Ailleurs'}
      </p>
      <button type="button" id="shut" onClick={() => setOpen(undefined)}>
        {'Fermer depuis l’écran'}
      </button>
      <RowPanel
        id="panel"
        row={open ?? -1}
        guard={guard}
        size={narrow ? 'narrow' : 'wide'}
        open={open !== undefined}
        onClose={() => setOpen(undefined)}
        title={open === undefined ? '' : names[open]}
        sub="Souscription SOUS-2026-00037"
        position={`Ordre ${(open ?? 0) + 1} sur ${names.length}`}
        previous={{ label: 'Ordre précédent', onClick: go((open ?? 0) - 1) }}
        next={{ label: 'Ordre suivant', onClick: go((open ?? 0) + 1) }}
        keysLabel="changer d’ordre"
        unsaved={typed ? { onSave: saved, onDiscard: () => setTyped(false) } : undefined}
        actions={
          <button type="button" onClick={() => setOpen(undefined)}>
            {'Garder le virement'}
          </button>
        }
      >
        <section className="iv-sidepanel__sec">
          <textarea id="reason" />
          <input
            id="search"
            aria-label="Chercher"
            onKeyDown={(event) => event.key === 'Escape' && event.preventDefault()}
          />
          <SearchField id="find" label="Rechercher un terme" value={term} onChange={setTerm} />
        </section>
      </RowPanel>
    </>
  )
}

/** #513: a RowPanel with no row, closed by its own state. */
function Adding({ closed }: { closed: () => void }) {
  const [open, setOpen] = useState(true)
  return (
    <RowPanel
      id="add-panel"
      row="new"
      open={open}
      onClose={() => {
        closed()
        setOpen(false)
      }}
      title="Ajouter une participation"
      sub="Saisie à la main, d’après un document publié"
      actions={
        <button type="submit" className="iv-button iv-button--primary">
          {'Ajouter la participation'}
        </button>
      }
    >
      <section className="iv-sidepanel__sec">
        <input aria-label="Société ou opération" />
      </section>
    </RowPanel>
  )
}

describe('RowPanel (D0 v58)', () => {
  it('beside the table, not modal: no scrim, the page stays live, the title takes the focus', () => {
    mount(<Payments />)
    const panel = q('#panel')
    expect(panel.getAttribute('role')).toBe('dialog')
    expect(panel.getAttribute('aria-modal')).toBe('false')
    expect(panel.className).toBe('iv-sidepanel iv-sidepanel--wide is-entering')
    expect(panel.parentElement?.className).toBe('iv-rowpanel iv-rowpanel--wide')
    expect(document.querySelector('.iv-scrim')).toBe(null)
    expect(document.querySelector('[inert]')).toBe(null)
    expect(document.activeElement).toBe(q('#panel-t'))
    // The title says the position.
    expect(q('#panel-t').getAttribute('aria-describedby')).toBe('panel-p')
    expect(q('#panel-p').textContent).toBe('Ordre 1 sur 3')
    // The first row: no previous one.
    expect(button('Ordre précédent').getAttribute('aria-disabled')).toBe('true')
    expect(button('Ordre suivant').hasAttribute('aria-disabled')).toBe(false)
    // D0 v63: the arrows change the row from the table (or the panel's head), not from its body.
    expect(q('.iv-keys').textContent).toBe(
      'Flèche vers le hautFlèche vers le basdepuis le tableau, changer d’ordreÉchapfermer',
    )
    // D0 v82: an arrow is an icon in its key, named for screen readers; Échap stays a word.
    const keys = [...document.querySelectorAll('.iv-keys kbd')]
    expect(keys.map((key) => key.className)).toEqual(['iv-kbd--icon', 'iv-kbd--icon', ''])
    expect(keys.map((key) => key.querySelector('.iv-i') !== null)).toEqual([true, true, false])
    expect(keys[0]?.querySelector('.iv-sr')?.textContent).toBe('Flèche vers le haut')
    expect(q('.iv-sidepanel__foot').lastElementChild?.textContent).toBe('Garder le virement')
    // The keys hold the left: the actions' row is as before #513.
    const row = q('.iv-sidepanel__foot > .iv-hstack') as HTMLElement
    expect(row.style.marginInlineStart).toBe('')
  })

  it('narrow (D0 v70): the short form in 372 px, the same panel', () => {
    mount(<Payments narrow />)
    expect(q('#panel').className).toBe('iv-sidepanel iv-sidepanel--narrow is-entering')
    expect(q('#panel').parentElement?.className).toBe('iv-rowpanel iv-rowpanel--narrow')
    expect(q('#panel').getAttribute('aria-modal')).toBe('false')
  })

  it('↓ and ↑ from the table or the panel go to the neighbour, and the title follows', () => {
    mount(<Payments />)
    key('ArrowDown', q('#row-0'))
    expect(q('#panel-t').textContent).toBe('Lucien Bardoux')
    expect(document.activeElement).toBe(q('#panel-t'))
    expect(q('#panel-p').textContent).toBe('Ordre 2 sur 3')
    key('ArrowDown')
    expect(q('#panel-t').textContent).toBe('Fabien Roussillon')
    // The last row: ↓ goes nowhere, « Ordre suivant » is at its end.
    key('ArrowDown')
    expect(q('#panel-t').textContent).toBe('Fabien Roussillon')
    expect(button('Ordre suivant').getAttribute('aria-disabled')).toBe('true')
    act(() => button('Ordre précédent').click())
    expect(q('#panel-t').textContent).toBe('Lucien Bardoux')
    key('ArrowUp', q('#row-1'))
    expect(q('#panel-t').textContent).toBe('Agathe Périssol')
  })

  it('in the panel’s body the arrows scroll it; from its head they change the row (D0 v63)', () => {
    mount(<Payments />)
    act(() => q('.iv-sidepanel__body').focus())
    key('ArrowDown')
    expect(q('#panel-t').textContent).toBe('Agathe Périssol')
    act(() => button('Ordre suivant').focus())
    key('ArrowDown')
    expect(q('#panel-t').textContent).toBe('Lucien Bardoux')
  })

  it('in a field the arrows stay the field’s; outside the table and the panel, nothing', () => {
    mount(<Payments />)
    act(() => q('#reason').focus())
    key('ArrowDown')
    expect(q('#panel-t').textContent).toBe('Agathe Périssol')
    act(() => q('#outside').focus())
    key('ArrowDown')
    expect(q('#panel-t').textContent).toBe('Agathe Périssol')
    key('Escape')
    expect(q('#panel')).not.toBe(null)
  })

  it('Escape closes and gives the focus back to the open row’s link; « Fermer » too', () => {
    mount(<Payments />)
    key('ArrowDown')
    key('Escape')
    expect(document.activeElement).toBe(q('#row-1'))
    act(() => q('#row-2').click())
    expect(q('#panel-t').textContent).toBe('Fabien Roussillon')
    act(() => button('Fermer').click())
    expect(document.activeElement).toBe(q('#row-2'))
  })

  it('closing with an unsaved entry asks too, never in silence; then the row has the focus (D0 v62)', () => {
    mount(<Payments dirty />)
    expect(button('Fermer').getAttribute('aria-keyshortcuts')).toBe('Escape')
    act(() => q('#reason').focus())
    key('Escape')
    expect(q('[role="dialog"][aria-modal="true"] h2').textContent).toBe(
      'Enregistrer vos modifications ?',
    )
    expect(q('#panel')).not.toBe(null)
    // Escape in the question leaves the panel as it was.
    key('Escape')
    expect(document.querySelector('[aria-modal="true"]')).toBe(null)
    expect(q('#panel-t').textContent).toBe('Agathe Périssol')
    act(() => button('Fermer').click())
    act(() => button('Abandonner').click())
    expect(document.querySelector('#panel')).toBe(null)
    expect(document.activeElement).toBe(q('#row-0'))
  })

  it('an unsaved entry: moving asks first, « Abandonner » then moves, Escape stays', () => {
    mount(<Payments dirty />)
    key('ArrowDown')
    const ask = q('[role="dialog"][aria-modal="true"]')
    expect(ask.querySelector('h2')?.textContent).toBe('Enregistrer vos modifications ?')
    expect(ask.textContent?.includes('Vos modifications ne sont pas enregistrées.')).toBe(true)
    expect(q('#panel-t').textContent).toBe('Agathe Périssol')
    // The question is the only one to answer the keys.
    key('ArrowDown')
    expect(q('#panel-t').textContent).toBe('Agathe Périssol')
    key('Escape')
    expect(q('#panel-t').textContent).toBe('Agathe Périssol')
    expect(q('#panel')).not.toBe(null)
    act(() => button('Ordre suivant').click())
    act(() => button('Abandonner').click())
    expect(q('#panel-t').textContent).toBe('Lucien Bardoux')
    // Discarded, nothing waits: the next move asks nothing.
    key('ArrowDown', q('#row-1'))
    expect(q('#panel-t').textContent).toBe('Fabien Roussillon')
  })
  it('« Enregistrer » saves then moves; a save that refuses keeps the row', () => {
    mount(<Payments dirty />)
    saved.mockReturnValueOnce(false)
    key('ArrowDown', q('#row-0'))
    act(() => button('Enregistrer').click())
    expect(saved).toHaveBeenCalledTimes(1)
    expect(q('#panel-t').textContent).toBe('Agathe Périssol')
    key('ArrowDown', q('#row-0'))
    act(() => button('Enregistrer').click())
    expect(saved).toHaveBeenCalledTimes(2)
    expect(q('#panel-t').textContent).toBe('Lucien Bardoux')
  })

  it('an asynchronous save: refused, the row stays; done, the move goes on', async () => {
    mount(<Payments dirty />)
    saved.mockReturnValueOnce(Promise.resolve(false))
    key('ArrowDown', q('#row-0'))
    await act(async () => button('Enregistrer').click())
    expect(q('#panel-t').textContent).toBe('Agathe Périssol')
    expect(document.querySelector('[aria-modal="true"]')).toBe(null)
    saved.mockReturnValueOnce(Promise.resolve(true))
    key('ArrowDown', q('#row-0'))
    await act(async () => button('Enregistrer').click())
    expect(q('#panel-t').textContent).toBe('Lucien Bardoux')
  })

  it('a click on another row asks first too, through the guard', () => {
    mount(<Payments dirty />)
    act(() => q('#row-2').click())
    expect(q('[role="dialog"][aria-modal="true"] h2').textContent).toBe(
      'Enregistrer vos modifications ?',
    )
    expect(q('#panel-t').textContent).toBe('Agathe Périssol')
    act(() => button('Abandonner').click())
    expect(q('#panel-t').textContent).toBe('Fabien Roussillon')
  })

  it('two rows with one name: the title still takes the focus, the text goes back to its top', () => {
    mount(<Payments names={['Agathe Périssol', 'Agathe Périssol', 'Fabien Roussillon']} />)
    const body = q('.iv-sidepanel__body')
    act(() => button('Ordre suivant').focus())
    body.scrollTop = 120
    key('ArrowDown')
    expect(q('#panel-p').textContent).toBe('Ordre 2 sur 3')
    expect(document.activeElement).toBe(q('#panel-t'))
    expect(body.scrollTop).toBe(0)
  })

  it('closed by the screen (an action of the foot), the focus goes back to the row', () => {
    mount(<Payments />)
    act(() => button('Garder le virement').focus())
    act(() => button('Garder le virement').click())
    expect(document.querySelector('#panel')).toBe(null)
    expect(document.activeElement).toBe(q('#row-0'))
  })

  it('a key an inner control used stays its own: a search field’s Escape does not close', () => {
    mount(<Payments />)
    act(() => q('#search').focus())
    key('Escape')
    expect(q('#panel')).not.toBe(null)
    // The kit's SearchField, with text: Escape empties it first (the browser's own).
    act(() => q('#find').focus())
    key('Escape')
    expect(q('#panel')).not.toBe(null)
  })

  it('Ctrl, ⌘ or Alt with an arrow or Escape stays the browser’s', () => {
    mount(<Payments />)
    key('ArrowDown', q('#row-0'), { metaKey: true })
    key('ArrowDown', q('#row-0'), { ctrlKey: true })
    key('Escape', q('#row-0'), { altKey: true })
    expect(q('#panel-t').textContent).toBe('Agathe Périssol')
  })

  it('closed by the screen while the focus is elsewhere, the focus stays there', () => {
    mount(<Payments />)
    act(() => q('#outside').focus())
    act(() => q('#shut').click())
    expect(document.querySelector('#panel')).toBe(null)
    expect(document.activeElement).toBe(q('#outside'))
  })

  it('closed with an entry left, the panel lets go of the guard: a row click opens it again', () => {
    mount(<Payments dirty />)
    act(() => button('Garder le virement').click())
    expect(document.querySelector('#panel')).toBe(null)
    act(() => q('#row-1').click())
    expect(q('#panel-t').textContent).toBe('Lucien Bardoux')
  })

  it('a save that fails keeps the row; a save under way takes no second answer', async () => {
    mount(<Payments dirty />)
    saved.mockReturnValueOnce(Promise.reject(new Error('Réseau')))
    key('ArrowDown', q('#row-0'))
    await act(async () => button('Enregistrer').click())
    expect(q('#panel-t').textContent).toBe('Agathe Périssol')
    // Under way: a second click saves nothing more, « Abandonner » does nothing.
    let done: (ok: boolean) => void = () => undefined
    saved.mockReturnValueOnce(
      new Promise<boolean>((resolve) => {
        done = resolve
      }),
    )
    saved.mockClear()
    key('ArrowDown', q('#row-0'))
    act(() => button('Enregistrer').click())
    act(() => button('Enregistrer').click())
    act(() => button('Abandonner').click())
    expect(saved).toHaveBeenCalledTimes(1)
    expect(button('Enregistrer').getAttribute('aria-busy')).toBe('true')
    // Escape closes the question and leaves the panel as it was, even once the save ends.
    key('Escape')
    expect(document.querySelector('[aria-modal="true"]')).toBe(null)
    await act(async () => done(true))
    expect(q('#panel-t').textContent).toBe('Agathe Périssol')
  })

  it('with no row (#513): the title, « Fermer », the actions; no keys, no arrows; Escape closes', () => {
    const closed = vi.fn()
    mount(
      <>
        <a href="#ajouter" id="add" aria-controls="add-panel" aria-expanded="true">
          {'Ajouter une participation'}
        </a>
        <div className="iv-datatable-wrap">
          <table>
            <tbody>
              <tr>
                <td>
                  <a href="#0" id="line">
                    {'Vorudrim'}
                  </a>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <Adding closed={closed} />
      </>,
    )
    const panel = q('#add-panel')
    expect(panel.getAttribute('aria-modal')).toBe('false')
    expect(document.activeElement).toBe(q('#add-panel-t'))
    // No position: the title names no description, the head holds « Fermer » alone.
    expect(q('#add-panel-t').hasAttribute('aria-describedby')).toBe(false)
    expect(q('#add-panel-p')).toBe(null)
    const nav = q('.iv-sidepanel__nav')
    expect([...nav.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'))).toEqual([
      'Fermer',
    ])
    // The foot: the actions only, no keys.
    expect(q('.iv-keys')).toBe(null)
    expect(q('.iv-sidepanel__foot').textContent).toBe('Ajouter la participation')
    // On the right, as a form's foot (D3 v151): no keys hold the left.
    const row = q('.iv-sidepanel__foot > .iv-hstack') as HTMLElement
    expect(row.style.marginInlineStart).toBe('auto')
    // ↑ and ↓ do nothing, from the panel's head or a table on the page.
    const down = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })
    act(() => {
      q('#add-panel-t').dispatchEvent(down)
    })
    expect(down.defaultPrevented).toBe(false)
    key('ArrowUp', q('#line'))
    expect(closed).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(q('#add-panel-t'))
    // Escape in the panel closes it, and the focus goes back to the link that opened it.
    key('Escape', q('input[aria-label="Société ou opération"]'))
    expect(closed).toHaveBeenCalledTimes(1)
    expect(document.activeElement).toBe(q('#add'))
  })

  it('a row’s form (D2): the keys, then « Annuler » and « Enregistrer » on the right', () => {
    mount(
      <RowPanel
        id="form"
        row="s2"
        open
        onClose={() => undefined}
        title="SCI Les Tilleuls"
        position="2 sur 2"
        previous={{ label: 'Souscripteur précédent', onClick: () => undefined }}
        next={{ label: 'Souscripteur suivant' }}
        keysLabel="changer de souscripteur"
        actions={
          <>
            <button type="button" className="iv-button iv-button--secondary">
              {'Annuler'}
            </button>
            <button type="button" className="iv-button iv-button--primary">
              {'Enregistrer'}
            </button>
          </>
        }
      >
        <section className="iv-sidepanel__sec">
          <input aria-label="Résidence fiscale" />
        </section>
      </RowPanel>,
    )
    // No `size`: the usual 560 px, no width class on the frame or the panel.
    expect(q('#form').className).toBe('iv-sidepanel is-entering')
    expect(q('#form').parentElement?.className).toBe('iv-rowpanel')
    const foot = q('.iv-sidepanel__foot')
    expect(Array.from(foot.children).map((child) => child.className)).toEqual([
      'iv-keys',
      'iv-hstack',
    ])
    expect(
      Array.from(foot.querySelectorAll('.iv-hstack > button')).map((b) => b.textContent),
    ).toEqual(['Annuler', 'Enregistrer'])
    expect(q('#form-p').textContent).toBe('2 sur 2')
    expect(button('Souscripteur suivant').getAttribute('aria-disabled')).toBe('true')
  })
})

const hitRows = [
  { label: 'Nom', person: 'Étienne Rouvière', entry: 'Etienne ROUVIER', match: 'close' as const },
]

function Compare() {
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState(0)
  return (
    <>
      <ScreeningHit
        id="hit"
        title="Correspondance possible"
        status={{ tone: 'warning', label: 'À traiter' }}
        meta="Liste de démonstration"
        rows={hitRows}
        onCompare={() => setOpen(true)}
      />
      <SideBySide
        open={open}
        onClose={() => setOpen(false)}
        title={`Correspondance ${at + 1}`}
        position={`Correspondance ${at + 1} sur 2`}
        previous={{
          label: 'Correspondance précédente',
          onClick: at > 0 ? () => setAt(0) : undefined,
        }}
        next={{ label: 'Correspondance suivante', onClick: at < 1 ? () => setAt(1) : undefined }}
        keysLabel="correspondance précédente ou suivante"
        person={{ note: 'Pièce déposée', doc: <span id="doc" /> }}
        entry={{
          fields: [
            { label: 'Nom', value: 'ROUVIER' },
            { label: 'Motif', value: 'Fictif', wide: true },
          ],
        }}
        rows={hitRows}
        decide={<input id="why" aria-label="Motif" />}
      />
    </>
  )
}

describe('freeKey: who owns a key heard on the document', () => {
  const at = (html: string) => {
    document.body.innerHTML = html
    return document.body.firstElementChild
  }
  const cases: [string, string, KeyboardEventInit, boolean][] = [
    ['a key on the stage', '<div tabindex="0"></div>', { key: 'r' }, true],
    ['Shift with +', '<div tabindex="0"></div>', { key: '+', shiftKey: true }, true],
    ['Ctrl with +', '<div tabindex="0"></div>', { key: '+', ctrlKey: true }, false],
    ['⌘ with R', '<div tabindex="0"></div>', { key: 'r', metaKey: true }, false],
    ['Alt with ←', '<div tabindex="0"></div>', { key: 'ArrowLeft', altKey: true }, false],
    ['R in a field', '<input>', { key: 'r' }, false],
    ['→ in a field', '<input>', { key: 'ArrowRight' }, false],
    ['→ on a choice', '<div role="radio" tabindex="0"></div>', { key: 'ArrowRight' }, false],
    ['→ on a button', '<button type="button"></button>', { key: 'ArrowRight' }, true],
    ['Escape in a field', '<textarea></textarea>', { key: 'Escape' }, true],
    ['Escape in an empty search', '<input type="search">', { key: 'Escape' }, true],
    [
      'Escape in a search with text',
      '<input type="search" value="rend">',
      { key: 'Escape' },
      false,
    ],
  ]
  it.each(cases)('%s', (_name, html, init, free) => {
    const target = at(html)
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
    let seen: boolean | undefined
    document.addEventListener('keydown', (e) => (seen = freeKey(e)), { once: true })
    target?.dispatchEvent(event)
    expect(seen).toBe(free)
  })
  it('a key already used by an inner control', () => {
    const target = at('<div tabindex="0"></div>')
    target?.addEventListener('keydown', (e) => e.preventDefault())
    let seen: boolean | undefined
    document.addEventListener('keydown', (e) => (seen = freeKey(e)), { once: true })
    target?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    )
    expect(seen).toBe(false)
  })
})

describe('SideBySide (D0 v58, v60)', () => {
  it('« Comparer en grand » opens it full screen, modal, the title focused', () => {
    mount(<Compare />)
    const open = button('Comparer en grand')
    expect(open.className).toBe('iv-button iv-button--secondary iv-button--sm')
    expect(open.parentElement?.className).toBe('iv-hit__head')
    act(() => open.focus())
    act(() => open.click())
    const dialog = q('.iv-sidebyside')
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(dialog.parentElement?.className).toBe('iv-scrim iv-scrim--modal iv-scrim--viewer')
    expect(document.activeElement?.className).toBe('iv-sidepanel__title')
    expect(Array.from(dialog.children).map((child) => child.className)).toEqual([
      'iv-sidebyside__bar',
      'iv-sidebyside__body',
      'iv-sidebyside__foot',
    ])
    expect(Array.from(q('.iv-sidebyside__body').children).map((child) => child.className)).toEqual([
      'iv-sidebyside__sides',
      'iv-hit__grid',
      'iv-keys',
    ])
    expect(q('.iv-sidebyside__entry .is-wide dt').textContent).toBe('Motif')
    // Its body scrolls alone: it takes the focus (axe, at 390 px).
    expect(q('.iv-sidebyside__body').getAttribute('tabindex')).toBe('0')
    expect(document.querySelectorAll('.iv-sidebyside__side h3')[0]?.textContent).toBe(
      'Personne contrôlée',
    )
    expect(button('Correspondance précédente').getAttribute('aria-disabled')).toBe('true')
    expect(q('.iv-keys').textContent).toBe(
      'Flèche vers la gaucheFlèche vers la droitedepuis l’en-tête, correspondance précédente ou suivanteÉchapfermer',
    )
  })

  it('→ and ← change the match from the bar; Escape closes, the focus back on the button', () => {
    mount(<Compare />)
    const open = button('Comparer en grand')
    act(() => open.focus())
    act(() => open.click())
    key('ArrowRight')
    expect(q('.iv-sidepanel__nav > span').textContent).toBe('Correspondance 2 sur 2')
    act(() => q('#why').focus())
    key('ArrowLeft')
    expect(q('.iv-sidepanel__nav > span').textContent).toBe('Correspondance 2 sur 2')
    act(() => q('.iv-sidepanel__title').focus())
    key('ArrowLeft')
    expect(q('.iv-sidepanel__nav > span').textContent).toBe('Correspondance 1 sur 2')
    key('Escape')
    expect(document.querySelector('.iv-sidebyside')).toBe(null)
    expect(document.activeElement).toBe(button('Comparer en grand'))
    act(() => button('Comparer en grand').click())
    act(() => button('Fermer la comparaison').click())
    expect(document.querySelector('.iv-sidebyside')).toBe(null)
  })

  it('in the body the arrows scroll; from the head they change the match (D0 v63)', () => {
    mount(<Compare />)
    act(() => button('Comparer en grand').click())
    key('ArrowRight', q('.iv-sidebyside__body'))
    expect(q('.iv-sidepanel__nav > span').textContent).toBe('Correspondance 1 sur 2')
    key('ArrowRight', button('Correspondance suivante'))
    expect(q('.iv-sidepanel__nav > span').textContent).toBe('Correspondance 2 sur 2')
    key('ArrowLeft', q('.iv-sidebyside__body'))
    expect(q('.iv-sidepanel__nav > span').textContent).toBe('Correspondance 2 sur 2')
    key('ArrowLeft', q('.iv-sidepanel__title'))
    expect(q('.iv-sidepanel__nav > span').textContent).toBe('Correspondance 1 sur 2')
  })

  it('Alt with ← is the browser’s « Retour », not the previous match', () => {
    mount(<Compare />)
    act(() => button('Comparer en grand').click())
    key('ArrowRight', q('.iv-sidepanel__title'))
    key('ArrowLeft', q('.iv-sidepanel__title'), { altKey: true })
    expect(q('.iv-sidepanel__nav > span').textContent).toBe('Correspondance 2 sur 2')
  })

  it('another match is said aloud, not the first; « Retour » in the browser closes', () => {
    mount(<Compare />)
    act(() => button('Comparer en grand').click())
    const live = () => q('.iv-sidebyside__bar [aria-live="polite"]').textContent
    expect(live()).toBe('')
    key('ArrowRight', q('.iv-sidepanel__title'))
    expect(live()).toBe('Correspondance 2, Correspondance 2 sur 2')
    act(() => goBack())
    expect(document.querySelector('.iv-sidebyside')).toBe(null)
  })
})

function Pieces({
  two: both = true,
  state,
  retry,
  size,
}: {
  /** 'first': only the first piece has two sides. */
  two?: boolean | 'first'
  state?: 'loading' | 'ready' | 'failed'
  retry?: () => void
  size?: { width: number; height: number }
}) {
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState(0)
  const [side, setSide] = useState<'front' | 'back'>('front')
  const two = both === 'first' ? at === 0 : both
  return (
    <>
      <button type="button" id="see" onClick={() => setOpen(true)}>
        {'Voir'}
      </button>
      <PieceViewer
        open={open}
        onClose={() => setOpen(false)}
        name={`piece-${at + 1}.jpg`}
        sub="Déposée le 08/11/2026."
        n={at + 1}
        total={2}
        onPrevious={at > 0 ? () => setAt(0) : undefined}
        onNext={at < 1 ? () => setAt(1) : undefined}
        side={two ? side : undefined}
        onSide={two ? setSide : undefined}
        state={state}
        onRetry={retry ?? (() => undefined)}
        size={size}
      >
        <span id="piece">{side}</span>
        <input id="note" aria-label="Note" />
        <div id="level" role="slider" tabIndex={0} aria-label="Niveau" aria-valuenow={1} />
      </PieceViewer>
    </>
  )
}

/** A piece that fails, then loads again on « Réessayer ». */
function Retry() {
  const [state, setState] = useState<'failed' | 'loading'>('failed')
  return <Pieces state={state} retry={() => setState('loading')} />
}

describe('PieceViewer (D0 v58, v62 to v64)', () => {
  const open = () => {
    act(() => q('#see').focus())
    act(() => q('#see').click())
  }
  const stage = () => q('.iv-docviewer__stage--piece')
  const zoom = () => q('.iv-docviewer__piece').style.getPropertyValue('--piece-zoom')

  it('full screen in the viewer’s scrim: the title, the tools in three groups, the stage, the keys', () => {
    mount(<Pieces />)
    open()
    const viewer = q('.iv-docviewer--full')
    expect(viewer.getAttribute('aria-modal')).toBe('true')
    expect(viewer.parentElement?.className).toBe('iv-scrim iv-scrim--modal iv-scrim--viewer')
    expect(q('.iv-docviewer__title small').textContent).toBe('Déposée le 08/11/2026. Pièce 1 sur 2')
    expect(document.querySelectorAll('.iv-docviewer__tools > .iv-docviewer__group').length).toBe(3)
    expect(q('[role="radiogroup"]').getAttribute('aria-label')).toBe('Face affichée')
    expect(button('Pièce précédente').getAttribute('aria-disabled')).toBe('true')
    expect(button('Quitter le plein écran').getAttribute('aria-keyshortcuts')).toBe('Escape')
    expect(stage().getAttribute('aria-label')).toBe('Pièce affichée, recto, zoom 100\u00a0%')
    expect(q('.iv-keys').textContent).toBe(
      'Rrecto ou verso+−zoomFlèche vers la gaucheFlèche vers la droitepièce précédente ou suivante, à 100\u00a0%0100\u00a0%Échapquitter',
    )
  })

  it('R turns the piece, + and − zoom, → and ← change the piece back to 100 %', () => {
    mount(<Pieces />)
    open()
    key('r')
    expect(q('#piece').textContent).toBe('back')
    expect(stage().getAttribute('aria-label')?.includes('verso')).toBe(true)
    key('+')
    expect(zoom()).toBe('1.25')
    key('-')
    key('-')
    expect(zoom()).toBe('0.75')
    act(() => button('Pivoter').click())
    expect(q('.iv-docviewer__piece').style.rotate).toBe('90deg')
    // On « Recto / Verso » the arrows are the choice's; on the stage, the pieces'.
    act(() => q('[role="radio"]').focus())
    key('ArrowRight')
    expect(q('.iv-docviewer__title b').textContent).toBe('piece-1.jpg')
    act(() => stage().focus())
    key('ArrowRight')
    expect(q('.iv-docviewer__title b').textContent).toBe('piece-2.jpg')
    expect(zoom()).toBe('1')
    expect(q('.iv-docviewer__piece').style.rotate).toBe('')
    key('ArrowLeft')
    expect(q('.iv-docviewer__title b').textContent).toBe('piece-1.jpg')
    key('Escape')
    expect(document.querySelector('.iv-docviewer--full')).toBe(null)
    expect(document.activeElement).toBe(q('#see'))
  })

  it('in a field, R, + and the arrows are the field’s', () => {
    mount(<Pieces />)
    open()
    act(() => q('#note').focus())
    key('r')
    key('+')
    key('ArrowRight')
    expect(q('#piece').textContent).toBe('front')
    expect(zoom()).toBe('1')
    expect(q('.iv-docviewer__title b').textContent).toBe('piece-1.jpg')
    // A control that answers the arrows without taking them from the page keeps them too.
    act(() => q('#level').focus())
    key('ArrowRight')
    expect(q('.iv-docviewer__title b').textContent).toBe('piece-1.jpg')
  })

  it('the stage takes the focus; Ctrl or ⌘ with + or R stays the browser’s', () => {
    mount(<Pieces />)
    open()
    expect(document.activeElement).toBe(stage())
    key('+', stage(), { ctrlKey: true })
    key('r', stage(), { metaKey: true })
    key('=', stage(), { altKey: true })
    expect(zoom()).toBe('1')
    expect(q('#piece').textContent).toBe('front')
  })

  it('opened again, the piece is back at 100 %, upright; a move is said aloud', () => {
    mount(<Pieces />)
    open()
    const live = () => q('.iv-docviewer__title [aria-live="polite"]').textContent
    expect(live()).toBe('')
    key('+')
    act(() => button('Pivoter').click())
    key('Escape')
    open()
    expect(zoom()).toBe('1')
    expect(q('.iv-docviewer__piece').style.rotate).toBe('')
    expect(live()).toBe('')
    key('ArrowRight', stage())
    expect(live()).toBe('piece-2.jpg, Pièce 2 sur 2')
  })

  it('« Retour » in the browser exits; it fades, then goes', () => {
    animated()
    mount(<Pieces />)
    open()
    act(() => goBack())
    const full = q('.iv-docviewer--full')
    expect(full.className).toBe('iv-docviewer iv-docviewer--full is-leaving')
    expect(q('.iv-scrim--viewer').hasAttribute('inert')).toBe(true)
    act(() => {
      full.dispatchEvent(new Event('animationend', { bubbles: true }))
    })
    expect(document.querySelector('.iv-docviewer--full')).toBe(null)
    expect(document.activeElement).toBe(q('#see'))
  })

  it('enlarged, the arrows are the stage’s; 0 brings it back to 100 %, then they change the piece (D0 v63)', () => {
    mount(<Pieces />)
    open()
    key('+')
    key('ArrowRight', stage())
    expect(q('.iv-docviewer__title b').textContent).toBe('piece-1.jpg')
    key('0', stage())
    expect(zoom()).toBe('1')
    key('ArrowRight', stage())
    expect(q('.iv-docviewer__title b').textContent).toBe('piece-2.jpg')
    // Both arrows: ← on the enlarged second piece moves it too, not to the first.
    key('+', stage())
    key('ArrowLeft', stage())
    expect(q('.iv-docviewer__title b').textContent).toBe('piece-2.jpg')
    // Out of the stage (the title), the arrows still change the piece (D0 v64).
    key('ArrowLeft', q('.iv-docviewer__title'))
    expect(q('.iv-docviewer__title b').textContent).toBe('piece-1.jpg')
  })

  it('from its tab stop, the arrows go through « Recto / Verso » and on to every tool (D0 v64)', () => {
    mount(<Pieces />)
    open()
    const stops = () =>
      Array.from(document.querySelectorAll<HTMLElement>('.iv-docviewer__tools [tabindex="0"]'))
    const [first] = stops()
    expect(stops().length).toBe(1)
    expect(first?.textContent).toBe('Recto')
    act(() => first?.focus())
    key('ArrowLeft')
    expect(document.activeElement?.textContent).toBe('Recto')
    key('ArrowRight')
    expect(q('#piece').textContent).toBe('back')
    key('ArrowRight')
    expect(document.activeElement).toBe(button('Réduire'))
    key('ArrowRight')
    key('ArrowRight')
    expect(document.activeElement).toBe(button('Pivoter'))
    expect(stops()).toEqual([button('Pivoter')])
    key('ArrowLeft')
    key('ArrowLeft')
    key('ArrowLeft')
    expect(document.activeElement?.textContent).toBe('Verso')
    expect(q('.iv-docviewer__title b').textContent).toBe('piece-1.jpg')
  })

  it('the tab stop stays on its tool when the next piece has one side', () => {
    mount(<Pieces two="first" />)
    open()
    act(() => button('Quitter le plein écran').focus())
    key('ArrowRight', stage())
    expect(q('.iv-docviewer__title b').textContent).toBe('piece-2.jpg')
    expect(Array.from(document.querySelectorAll('.iv-docviewer__tools [tabindex="0"]'))).toEqual([
      button('Quitter le plein écran'),
    ])
    // A piece with one side and the stop on « Recto / Verso »: the first tool takes it.
    act(() => root?.render(<Pieces two="first" />))
    key('ArrowLeft', stage())
    act(() => q('[role="radio"][aria-checked="true"]').focus())
    key('ArrowRight', stage())
    expect(Array.from(document.querySelectorAll('.iv-docviewer__tools [tabindex="0"]'))).toEqual([
      button('Réduire'),
    ])
  })

  it('the toolbar is one tab stop; ← and → move between its tools, not the piece (D0 v64)', () => {
    mount(<Pieces />)
    open()
    const tools = () =>
      Array.from(document.querySelectorAll<HTMLElement>('.iv-docviewer__tools [tabindex="0"]'))
    expect(tools().length).toBe(1)
    act(() => button('Agrandir').focus())
    key('ArrowRight')
    expect(document.activeElement).toBe(button('Pivoter'))
    expect(q('.iv-docviewer__title b').textContent).toBe('piece-1.jpg')
    key('ArrowLeft')
    key('ArrowLeft')
    expect(document.activeElement).toBe(button('Réduire'))
    expect(tools()).toEqual([button('Réduire')])
    // On « Recto / Verso », the arrows change the side.
    act(() => q('[role="radio"][aria-checked="true"]').focus())
    key('ArrowRight')
    expect(q('#piece').textContent).toBe('back')
  })

  it('loading, then failed: the zoom and « Pivoter » wait; the pieces and the exit stay (D0 v64)', () => {
    mount(<Pieces state="loading" />)
    open()
    expect(q('.iv-docviewer__stage--piece [role="status"]').textContent).toBe(
      'Chargement de la pièce…',
    )
    expect(document.querySelector('#piece')).toBe(null)
    expect(button('Agrandir').getAttribute('aria-disabled')).toBe('true')
    expect(button('Pivoter').getAttribute('aria-disabled')).toBe('true')
    expect(button('Pièce suivante').hasAttribute('aria-disabled')).toBe(false)
    expect(button('Réduire').getAttribute('aria-disabled')).toBe('true')
    expect(button('Quitter le plein écran').hasAttribute('aria-disabled')).toBe(false)
    expect(stage().getAttribute('aria-label')).toBe('Pièce en cours de chargement')
    expect(q('.iv-skeleton').style.width).toBe('340px')
    key('+', stage())
    expect(q('.iv-docviewer__zoom').textContent).toBe('100\u00a0%')
    key('-', stage())
    expect(q('.iv-docviewer__zoom').textContent).toBe('100\u00a0%')
    const retry = vi.fn()
    act(() => root?.render(<Pieces state="failed" retry={retry} />))
    const alert = q('.iv-docviewer__stage--piece [role="alert"]')
    expect(alert.querySelector('b')?.textContent).toBe('Cette pièce ne s’affiche pas.')
    expect(alert.querySelector('button')?.textContent).toBe('Réessayer')
    expect(stage().getAttribute('aria-label')).toBe('Pièce non affichée')
    act(() => alert.querySelector('button')?.click())
    expect(retry).toHaveBeenCalledTimes(1)
  })

  it('loading: the Skeleton takes the size the screen gives; a piece loading again is back at 100 %', () => {
    mount(<Pieces state="loading" size={{ width: 420, height: 594 }} />)
    open()
    expect(q('.iv-skeleton').style.width).toBe('420px')
    expect(q('.iv-skeleton').style.height).toBe('594px')
    act(() => root?.render(<Pieces state="ready" />))
    key('+', stage())
    act(() => button('Pivoter').click())
    expect(zoom()).toBe('1.25')
    act(() => root?.render(<Pieces state="loading" />))
    expect(q('.iv-docviewer__zoom').textContent).toBe('100\u00a0%')
    act(() => root?.render(<Pieces state="ready" />))
    expect(zoom()).toBe('1')
    expect(q('.iv-docviewer__piece').style.rotate).toBe('')
  })

  it('at either end of the toolbar an arrow stays there, and the piece does not change', () => {
    mount(<Pieces />)
    open()
    act(() => button('Quitter le plein écran').focus())
    key('ArrowRight')
    expect(document.activeElement).toBe(button('Quitter le plein écran'))
    expect(q('.iv-docviewer__title b').textContent).toBe('piece-1.jpg')
    act(() => root?.render(<Pieces two={false} />))
    key('ArrowRight', stage())
    expect(q('.iv-docviewer__title b').textContent).toBe('piece-2.jpg')
    act(() => button('Réduire').focus())
    key('ArrowLeft')
    expect(document.activeElement).toBe(button('Réduire'))
    expect(q('.iv-docviewer__title b').textContent).toBe('piece-2.jpg')
  })

  it('R with the focus on « Recto / Verso »: the focus follows the side, the stop with it', () => {
    mount(<Pieces />)
    open()
    act(() => q('[role="radio"][aria-checked="true"]').focus())
    key('r')
    expect(q('#piece').textContent).toBe('back')
    expect(document.activeElement?.textContent).toBe('Verso')
    expect(
      Array.from(document.querySelectorAll('.iv-docviewer__tools [tabindex="0"]')).map(
        (element) => element.textContent,
      ),
    ).toEqual(['Verso'])
    key('ArrowRight')
    expect(document.activeElement).toBe(button('Réduire'))
  })

  it('« Réessayer »: the focus stays in the viewer, on the stage', () => {
    mount(<Retry />)
    open()
    act(() => button('Réessayer').focus())
    act(() => button('Réessayer').click())
    expect(document.querySelector('[role="alert"]')).toBe(null)
    expect(document.activeElement).toBe(stage())
  })

  it('a piece with one side: no « Recto / Verso », no R', () => {
    mount(<Pieces two={false} />)
    open()
    expect(document.querySelector('[role="radiogroup"]')).toBe(null)
    expect(document.querySelectorAll('.iv-docviewer__tools > .iv-docviewer__group').length).toBe(2)
    expect(stage().getAttribute('aria-label')).toBe('Pièce affichée, zoom 100\u00a0%')
    expect(q('.iv-keys').textContent?.startsWith('+−zoom')).toBe(true)
  })
})

/** The sheet's animations, as a browser runs them: an element `.is-leaving` has one. */
function animated() {
  const real = window.getComputedStyle.bind(window)
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
    const style = real(element, pseudo)
    // A browser computes `none` for an element with no animation (happy-dom gives '').
    const animation = element.classList.contains('is-leaving') ? 'iv-fade-out' : 'none'
    return new Proxy(style, {
      get: (target, name) => {
        if (name === 'animationName') return animation
        const value = Reflect.get(target, name)
        return typeof value === 'function' ? value.bind(target) : value
      },
    })
  })
}

function Period() {
  const [value, setValue] = useState<'m' | 'q' | 'y'>('y')
  return (
    <SegmentedControl
      label="Période"
      value={value}
      onChange={setValue}
      options={[
        { value: 'm', label: 'Mois' },
        { value: 'q', label: 'Trimestre' },
        { value: 'y', label: 'Année' },
      ]}
    />
  )
}

describe('SegmentedControl out of a toolbar', () => {
  it('the arrows come back round: → on the last chooses the first, ← on the first the last', () => {
    mount(<Period />)
    const radio = (name: string) =>
      Array.from(document.querySelectorAll<HTMLElement>('[role="radio"]')).find(
        (element) => element.textContent === name,
      ) as HTMLElement
    act(() => radio('Année').focus())
    key('ArrowRight')
    expect(document.activeElement).toBe(radio('Mois'))
    expect(radio('Mois').getAttribute('aria-checked')).toBe('true')
    key('ArrowLeft')
    expect(document.activeElement).toBe(radio('Année'))
    expect(radio('Année').getAttribute('aria-checked')).toBe('true')
  })
})

/** A list of control lines (D3 BO-21-regarder): the panel beside it, its arrows from the list. */
function Points() {
  const points = [9, 10, 11]
  const [open, setOpen] = useState(0)
  const go = (index: number) => (points[index] ? () => setOpen(index) : undefined)
  return (
    <>
      <ul className="iv-checks">
        {points.map((n, index) => (
          <li key={n}>
            <a
              href={`#${n}`}
              id={`point-${index}`}
              aria-expanded={index === open}
              aria-controls="point"
            >
              {`Regarder ${n}`}
            </a>
          </li>
        ))}
      </ul>
      <RowPanel
        id="point"
        row={open}
        open
        onClose={() => undefined}
        title={`${points[open]}.`}
        position={`Point ${open + 1} sur ${points.length}`}
        previous={{ label: 'Point précédent', onClick: go(open - 1) }}
        next={{ label: 'Point suivant', onClick: go(open + 1) }}
        keysLabel="changer de point"
        of="list"
      >
        <section className="iv-sidepanel__sec" />
      </RowPanel>
    </>
  )
}

describe('RowPanel beside a list (D3 BO-21-regarder)', () => {
  it('says its keys from the list, and ↓ from the list goes to the next point', () => {
    mount(<Points />)
    expect(q('.iv-keys').textContent).toBe(
      'Flèche vers le hautFlèche vers le basdepuis la liste, changer de pointÉchapfermer',
    )
    key('ArrowDown', q('#point-0'))
    expect(q('#point-p').textContent).toBe('Point 2 sur 3')
  })
})
