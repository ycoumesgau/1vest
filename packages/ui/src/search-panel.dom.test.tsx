// D0 v117 in a DOM (happy-dom): the Combobox « recherche » (the search field, groups named and
// counted in their order, the found part in a `mark`, the foot, its own empty message, from two
// letters), the clear SidePanel (not modal, no hold on the page, the modal sheet under 600 px)
// and « Annuler » tertiary at the foot's end.
import { act, type ReactNode, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Combobox, type ComboSearch } from './app/combobox'
import { SidePanel } from './app/feedback'
import { TextField } from './app/inputs'
import type { ComboEntry } from './combo'
import { firstField } from './helpers'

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
  vi.restoreAllMocks()
})

function mount(node: ReactNode) {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  act(() => root?.render(node))
}

// The entity first, and first in alphabetical order: the kit shows the groups in their own order.
const holders: ComboEntry[] = [
  {
    value: 'h3',
    label: 'Agence Lemarié Conseil',
    meta: 'Entité et 2 personnes',
    group: 'entities',
  },
  { value: 'h1', label: 'Gaspard Lemarié', meta: 'Direct · revue en retard', group: 'people' },
  { value: 'h2', label: 'Bastien Lemaire', meta: 'Conseillé', group: 'people' },
]

const search: ComboSearch = {
  placeholder: 'Nom d’une personne ou d’une entité',
  groups: [
    { key: 'people', label: 'Personnes', icon: 'person' },
    { key: 'entities', label: 'Entités', icon: 'entity' },
  ],
  foot: 'Personnes et entités qui ont un dossier, même clos.',
  empty: {
    title: 'Aucun titulaire pour « {{text}} ».',
    help: 'Une personne sans dossier ne se crible pas ici.',
  },
  inline: true,
}

function Holder({ onChange }: { onChange?: (value: string | null) => void }) {
  const [value, setValue] = useState<string | null>(null)
  return (
    <Combobox
      id="c"
      label="Titulaire"
      entries={holders}
      value={value}
      onChange={(next) => {
        onChange?.(next)
        setValue(next)
      }}
      search={search}
    />
  )
}

const field = () => document.getElementById('c') as HTMLInputElement

function type(text: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => {
    set?.call(field(), text)
    field().dispatchEvent(new Event('input', { bubbles: true }))
  })
}

function key(name: string, on: Element = field()) {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })
  act(() => {
    on.dispatchEvent(event)
  })
}

describe('Combobox « recherche » (D0 v117)', () => {
  it('is the charter’s search field, with its placeholder and its icon', () => {
    mount(<Holder />)
    expect(field().type).toBe('search')
    expect(field().placeholder).toBe('Nom d’une personne ou d’une entité')
    const box = field().parentElement as HTMLElement
    expect(box.classList.contains('iv-input--search')).toBe(true)
    expect(box.classList.contains('iv-input--select')).toBe(false)
    const combo = document.querySelector('.iv-combo') as HTMLElement
    expect(combo.classList.contains('iv-combo--search')).toBe(true)
    expect(combo.classList.contains('iv-combo--inline')).toBe(true)
  })

  it('opens from two letters, never whole', () => {
    mount(<Holder />)
    key('ArrowDown')
    expect(document.querySelectorAll('[role="option"]').length).toBe(0)
    type('l')
    expect(document.querySelectorAll('[role="option"]').length).toBe(0)
    type('le')
    expect(document.querySelectorAll('[role="option"]').length).toBe(3)
  })

  it('groups the propositions in the groups’ order, named and counted, the found part marked', () => {
    mount(<Holder />)
    type('lema')
    const heads = [...document.querySelectorAll('.iv-combo__group')].map((g) => g.textContent)
    expect(heads).toEqual(['Personnes2 résultats', 'Entités1 résultat'])
    const groups = [...document.querySelectorAll('[role="listbox"] > [role="group"]')]
    expect(groups.map((g) => g.getAttribute('aria-labelledby'))).toEqual(
      groups.map((g) => g.firstElementChild?.id),
    )
    const options = [...document.querySelectorAll<HTMLElement>('[role="option"]')]
    expect(options.map((o) => o.id)).toEqual(['c-list-0', 'c-list-1', 'c-list-2'])
    expect(options.map((o) => o.querySelector('mark')?.textContent)).toEqual([
      'Lema',
      'Lema',
      'Lema',
    ])
    expect(options[2]?.textContent).toBe('Agence Lemarié ConseilEntité et 2 personnes')
    expect(options[2]?.querySelector('small')?.textContent).toBe('Entité et 2 personnes')
    expect(options.every((o) => o.classList.contains('iv-combo__option--rich'))).toBe(true)
    expect(document.querySelector('.iv-combo__foot')?.textContent).toBe(
      'Personnes et entités qui ont un dossier, même clos.',
    )
    // The foot is no option: the keyboard walks the three, then stops.
    key('ArrowDown')
    key('ArrowDown')
    key('ArrowDown')
    key('ArrowDown')
    expect(field().getAttribute('aria-activedescendant')).toBe('c-list-2')
  })

  it('chooses with Enter the option the keyboard is on, in the order shown', () => {
    const chosen = vi.fn()
    mount(<Holder onChange={chosen} />)
    type('lema')
    key('ArrowDown')
    key('Enter')
    // Each group in the kit's order: « Bastien Lemaire » before « Gaspard Lemarié ».
    expect(chosen).toHaveBeenLastCalledWith('h2')
  })

  it('says the count in results, 400 ms after the last key', () => {
    vi.useFakeTimers()
    mount(<Holder />)
    type('lema')
    act(() => {
      vi.advanceTimersByTime(400)
    })
    expect(document.querySelector('.iv-sr[aria-live]')?.textContent).toBe('3 résultats.')
    type('lemaire')
    act(() => {
      vi.advanceTimersByTime(400)
    })
    expect(document.querySelector('.iv-sr[aria-live]')?.textContent).toBe('1 résultat.')
  })

  it('says its own message when nothing is found', () => {
    mount(<Holder />)
    type('lemarchand')
    const empty = document.querySelector('.iv-combo__empty') as HTMLElement
    expect(empty.hidden).toBe(false)
    expect(empty.classList.contains('iv-combo__empty--search')).toBe(true)
    expect(empty.textContent).toBe(
      'Aucun titulaire pour « lemarchand ».Une personne sans dossier ne se crible pas ici.',
    )
  })

  it('wears the focus ring on the whole field', () => {
    mount(<Holder />)
    act(() => {
      field().dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    })
    expect(field().parentElement?.classList.contains('is-focus')).toBe(true)
    act(() => {
      field().dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    })
    expect(field().parentElement?.classList.contains('is-focus')).toBe(false)
  })
})

function Panel({ phone = false }: { phone?: boolean }) {
  const [open, setOpen] = useState(false)
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches: phone && query === '(max-width: 599.98px)',
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  )
  return (
    <>
      <div className="iv-demobanner">{'Démonstration'}</div>
      <button type="button" id="opener" onClick={() => setOpen(true)}>
        {'Relancer'}
      </button>
      <button type="button" id="other">
        {'Autre'}
      </button>
      <SidePanel
        open={open}
        clear
        size="wide"
        onClose={() => setOpen(false)}
        title="Relancer un criblage"
        submit={{ label: 'Lancer le criblage', cancel: 'tertiary', onClick: () => {} }}
      >
        <p>{'Corps'}</p>
      </SidePanel>
    </>
  )
}

function Taken() {
  const [shown, setShown] = useState(false)
  return (
    <>
      <button type="button" id="opener" onClick={() => setShown(true)}>
        {'Relancer'}
      </button>
      {shown && (
        <SidePanel open clear onClose={() => setShown(false)} title="Relancer un criblage">
          <p>{'Corps'}</p>
        </SidePanel>
      )}
    </>
  )
}

function Choosing() {
  const [chosen, setChosen] = useState(false)
  return (
    <SidePanel open clear onClose={() => {}} title="Relancer un criblage" start={firstField}>
      {chosen ? (
        <p>{'Carte'}</p>
      ) : (
        <button type="button" id="choice" onClick={() => setChosen(true)}>
          {'Gaspard'}
        </button>
      )}
    </SidePanel>
  )
}

function Searching() {
  const [open, setOpen] = useState(true)
  return open ? (
    <SidePanel open clear onClose={() => setOpen(false)} title="Relancer un criblage">
      <Holder />
    </SidePanel>
  ) : null
}

function Entry() {
  const [open, setOpen] = useState(true)
  const [name, setName] = useState('x')
  return open ? (
    <SidePanel
      open
      clear
      onClose={() => setOpen(false)}
      title="Relancer un criblage"
      start={firstField}
      unsaved={name ? { onSave: async () => true, onDiscard: () => setName('') } : undefined}
      submit={{ label: 'Enregistrer', cancel: 'tertiary', onClick: () => {} }}
    >
      <TextField
        id="nom"
        label="Nom"
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
    </SidePanel>
  ) : null
}

const opener = () => document.getElementById('opener') as HTMLButtonElement

function openPanel() {
  act(() => {
    opener().focus()
    opener().click()
  })
}

describe('SidePanel clear (D0 v117)', () => {
  it('is not modal, on a clear backdrop, and leaves the page live', () => {
    mount(<Panel />)
    openPanel()
    const panel = document.querySelector('[role="dialog"]') as HTMLElement
    expect(panel.getAttribute('aria-modal')).toBe('false')
    const scrim = panel.parentElement as HTMLElement
    expect(scrim.classList.contains('iv-scrim--clear')).toBe(true)
    expect(scrim.classList.contains('iv-scrim--modal')).toBe(false)
    // The page is neither made inert nor locked.
    expect(opener().closest('[inert]')).toBeNull()
    expect(document.querySelector('.iv-scroll-lock')).toBeNull()
    expect(document.activeElement?.classList.contains('iv-sidepanel__title')).toBe(true)
  })

  it('ends its foot with « Annuler » tertiary, then the main action', () => {
    mount(<Panel />)
    openPanel()
    const foot = document.querySelector('.iv-sidepanel__foot') as HTMLElement
    expect(foot.classList.contains('iv-sidepanel__foot--end')).toBe(true)
    const buttons = [...foot.querySelectorAll('button')]
    expect(buttons.map((b) => b.textContent)).toEqual(['Annuler', 'Lancer le criblage'])
    expect(buttons[0]?.classList.contains('iv-button--tertiary')).toBe(true)
  })

  it('closes on Escape, from the page too, and gives the focus back to its opener', () => {
    mount(<Panel />)
    openPanel()
    key('Escape', document.querySelector('.iv-sidepanel__title') as HTMLElement)
    act(() => {
      document.querySelector('.iv-sidepanel')?.dispatchEvent(new Event('animationend'))
    })
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(document.activeElement).toBe(opener())
    openPanel()
    key('Escape', opener())
    act(() => {
      document.querySelector('.iv-sidepanel')?.dispatchEvent(new Event('animationend'))
    })
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })

  it('leaves the focus on the page where it was moved, as it closes', () => {
    mount(<Panel />)
    openPanel()
    const other = document.getElementById('other') as HTMLButtonElement
    act(() => other.focus())
    key('Escape', other)
    act(() => {
      document.querySelector('.iv-sidepanel')?.dispatchEvent(new Event('animationend'))
    })
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(document.activeElement).toBe(other)
  })

  it('takes back the focus its part lost when a choice replaced it, not the page’s top', async () => {
    mount(<Choosing />)
    const choice = document.getElementById('choice') as HTMLButtonElement
    act(() => choice.focus())
    await act(async () => {
      choice.click()
      await Promise.resolve()
    })
    expect(document.getElementById('choice')).toBeNull()
    // No field left: `start` finds none, the title has it.
    expect(document.activeElement?.classList.contains('iv-sidepanel__title')).toBe(true)
  })

  it('is the modal sheet under 600 px', () => {
    mount(<Panel phone />)
    openPanel()
    const panel = document.querySelector('[role="dialog"]') as HTMLElement
    expect(panel.getAttribute('aria-modal')).toBe('true')
    expect(document.querySelector('.iv-scrim--clear')).toBeNull()
  })

  it('gives the focus back to its opener when it is taken away still open', () => {
    mount(<Taken />)
    openPanel()
    expect(document.activeElement?.classList.contains('iv-sidepanel__title')).toBe(true)
    act(() => {
      ;(document.querySelector('.iv-sidepanel__foot button') as HTMLButtonElement).click()
    })
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(document.activeElement).toBe(opener())
  })

  it('leaves Escape to its search first: the list closes, then the text, then the panel', () => {
    mount(<Searching />)
    type('lema')
    key('Escape')
    expect(document.querySelectorAll('[role="option"]').length).toBe(0)
    expect(document.querySelector('[role="dialog"]')).not.toBeNull()
    key('Escape')
    expect(field().value).toBe('')
    expect(document.querySelector('[role="dialog"]')).not.toBeNull()
    key('Escape')
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })

  it('gives the focus to `start`, and asks before it drops an entry; « Annuler » does not', () => {
    mount(<Entry />)
    expect(document.activeElement?.id).toBe('nom')
    key('Escape', document.getElementById('nom') as HTMLElement)
    expect(document.body.textContent?.includes('Enregistrer vos modifications ?')).toBe(true)
    expect(document.querySelectorAll('.iv-sidepanel').length).toBe(1)
    act(() => root?.unmount())
    mount(<Entry />)
    const cancel = [...document.querySelectorAll('.iv-sidepanel__foot button')].find(
      (b) => b.textContent === 'Annuler',
    ) as HTMLButtonElement
    act(() => cancel.click())
    expect(document.body.textContent?.includes('Enregistrer vos modifications ?')).toBe(false)
    expect(document.querySelector('.iv-sidepanel')).toBeNull()
  })
})

describe('Combobox « recherche », its limits', () => {
  it('holds `limit` for each group, so no group disappears behind another', () => {
    const many: ComboEntry[] = [
      ...Array.from({ length: 5 }, (_, i) => ({
        value: `p${i}`,
        label: `Lemaire ${i}`,
        group: 'people',
      })),
      { value: 'e1', label: 'Lemarié Holding', group: 'entities' },
    ]
    mount(
      <Combobox
        id="c"
        label="Titulaire"
        entries={many}
        value={null}
        onChange={() => {}}
        limit={3}
        search={search}
      />,
    )
    type('lema')
    const heads = [...document.querySelectorAll('.iv-combo__group')].map((g) => g.textContent)
    expect(heads).toEqual(['Personnes3 résultats', 'Entités1 résultat'])
  })

  it('never says a field’s error when a search is left half typed', () => {
    mount(<Holder />)
    type('lemar')
    act(() => {
      field().dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    })
    expect(document.querySelector('.iv-field__error')).toBeNull()
    expect(field().getAttribute('aria-invalid')).toBeNull()
  })
})
