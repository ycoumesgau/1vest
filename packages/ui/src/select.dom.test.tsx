// Select in a DOM (happy-dom): the kit's own list, never the browser's, and the form it feeds.
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FormPanel } from './app/detail'
import { Select } from './app/inputs'
import { firstField } from './helpers'
import { SiteSort } from './site/sort'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})

function mount(node: React.ReactNode) {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  act(() => root?.render(node))
}

const languages = [
  { value: 'fr', label: 'Français' },
  { value: 'en', label: 'English' },
  { value: 'es', label: 'Español' },
]

const box = () => document.querySelector('[role="combobox"]') as HTMLElement
const list = () => document.querySelector('[role="listbox"]') as HTMLElement
const options = () => [...document.querySelectorAll<HTMLElement>('[role="option"]')]
const native = () => document.querySelector('select') as HTMLSelectElement
const press = (key: string, more: KeyboardEventInit = {}) =>
  act(() => {
    box().dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more }),
    )
  })
const activeLabel = () =>
  document.getElementById(box().getAttribute('aria-activedescendant') ?? '')?.textContent

function Controlled() {
  const [value, setValue] = useState('fr')
  return (
    <Select
      label="Langue"
      value={value}
      onChange={(event) => setValue(event.target.value)}
      options={languages}
    />
  )
}

describe('Select', () => {
  it('is a combobox named by its label, showing the chosen entry, its list closed', () => {
    mount(<Select label="Langue" name="locale" defaultValue="en" options={languages} />)
    const label = document.getElementById(box().getAttribute('aria-labelledby') ?? '')
    expect(label?.textContent).toBe('Langue')
    expect(box().textContent).toBe('English')
    expect(box().tabIndex).toBe(0)
    expect(box().getAttribute('aria-expanded')).toBe('false')
    expect(list().hidden).toBe(true)
    // The browser's own control is out of reach: hidden from assistive technologies and Tab.
    expect(native().getAttribute('aria-hidden')).toBe('true')
    expect(native().tabIndex).toBe(-1)
  })

  it('writes a short text for the phone beside the whole label, the list keeping the label', () => {
    const years = [
      { value: '', label: 'Toutes les années', short: 'Toutes' },
      { value: '2025', label: '2025' },
    ]
    mount(<Select label="Année" name="annee" defaultValue="" options={years} />)
    const long = box().querySelector('.iv-selectbox__long')
    const short = box().querySelector('.iv-selectbox__short')
    expect([long?.textContent, short?.textContent]).toEqual(['Toutes les années', 'Toutes'])
    expect(options()[0]?.textContent).toBe('Toutes les années')
    expect(native().options[0]?.textContent).toBe('Toutes les années')
    // An option without one is written once.
    act(() => root?.unmount())
    mount(<Select label="Année" name="annee" defaultValue="2025" options={years} />)
    expect([box().textContent, box().querySelector('.iv-selectbox__short')]).toEqual(['2025', null])
  })

  it('opens on the chosen entry with ↓, moves, and chooses with Enter: onChange as before', () => {
    const changed = vi.fn((event: React.ChangeEvent<HTMLSelectElement>) => event.target.value)
    mount(<Select label="Langue" defaultValue="fr" options={languages} onChange={changed} />)
    act(() => box().focus())
    press('ArrowDown')
    expect(box().getAttribute('aria-expanded')).toBe('true')
    expect(list().hidden).toBe(false)
    expect(activeLabel()).toBe('Français')
    expect(options()[0]?.getAttribute('aria-selected')).toBe('true')
    press('ArrowDown')
    expect(activeLabel()).toBe('English')
    press('Enter')
    expect(list().hidden).toBe(true)
    expect(box().textContent).toBe('English')
    expect(native().value).toBe('en')
    expect(changed).toHaveBeenCalledTimes(1)
    expect(changed.mock.results[0]?.value).toBe('en')
    expect(document.activeElement === box()).toBe(true)
  })

  it('closes with Escape without choosing, and Home, End and letters move the active entry', () => {
    const changed = vi.fn()
    mount(<Select label="Langue" defaultValue="fr" options={languages} onChange={changed} />)
    press('End')
    expect(activeLabel()).toBe('Español')
    press('Home')
    expect(activeLabel()).toBe('Français')
    press('e')
    expect(activeLabel()).toBe('English')
    press('e')
    expect(activeLabel()).toBe('Español')
    press('Escape')
    expect(list().hidden).toBe(true)
    expect(box().textContent).toBe('Français')
    expect(changed).toHaveBeenCalledTimes(0)
  })

  it('a letter on the closed field opens the list on the first entry that starts so', () => {
    mount(<Select label="Langue" defaultValue="fr" options={languages} />)
    press('E')
    expect(list().hidden).toBe(false)
    expect(activeLabel()).toBe('English')
  })

  it('Tab chooses the active entry and closes; leaving otherwise closes without choosing', () => {
    mount(<Select label="Langue" defaultValue="fr" options={languages} />)
    act(() => box().focus())
    press('ArrowDown')
    press('ArrowDown')
    press('Tab')
    expect(list().hidden).toBe(true)
    expect(box().textContent).toBe('English')
    press('ArrowDown')
    press('ArrowDown')
    act(() => box().blur())
    expect(list().hidden).toBe(true)
    expect(box().textContent).toBe('English')
  })

  it('a press opens the list, a press on an entry chooses it', () => {
    mount(<Select label="Langue" defaultValue="fr" options={languages} />)
    act(() => box().click())
    expect(list().hidden).toBe(false)
    act(() => options()[2]?.click())
    expect(list().hidden).toBe(true)
    expect(box().textContent).toBe('Español')
    expect(native().value).toBe('es')
  })

  it('posts its value under its name, and a form reset brings back the first value', async () => {
    document.body.innerHTML = '<form><div></div></form>'
    const form = document.querySelector('form') as HTMLFormElement
    root = createRoot(form.firstElementChild as HTMLElement)
    act(() =>
      root?.render(<Select label="Langue" name="locale" defaultValue="fr" options={languages} />),
    )
    act(() => box().click())
    act(() => options()[1]?.click())
    expect(new FormData(form).get('locale')).toBe('en')
    await act(async () => {
      form.reset()
      await new Promise((done) => setTimeout(done, 0))
    })
    expect(new FormData(form).get('locale')).toBe('fr')
    expect(box().textContent).toBe('Français')
  })

  it('a controlled value is what it shows', () => {
    mount(<Controlled />)
    press('ArrowDown')
    press('End')
    press('Enter')
    expect(box().textContent).toBe('Español')
    expect(native().value).toBe('es')
  })

  it('disabled, it takes no focus and does not open', () => {
    mount(<Select label="Langue" disabled options={languages} />)
    expect(box().tabIndex).toBe(-1)
    expect(box().getAttribute('aria-disabled')).toBe('true')
    act(() => box().click())
    press('ArrowDown')
    expect(list().hidden).toBe(true)
  })

  it('names itself by a span label, never a label for a div', () => {
    mount(<Select label="Langue" options={languages} />)
    const named = document.getElementById(box().getAttribute('aria-labelledby') ?? '')
    expect(named?.tagName).toBe('SPAN')
    expect(document.querySelector('label') === null).toBe(true)
  })

  it('without a value, the placeholder in muted text, no option chosen; required refuses it', () => {
    document.body.innerHTML = '<form><div></div></form>'
    const form = document.querySelector('form') as HTMLFormElement
    root = createRoot(form.firstElementChild as HTMLElement)
    act(() =>
      root?.render(
        <Select label="Motif" name="reason" required placeholder="Choisir" options={languages} />,
      ),
    )
    const text = box().querySelector('.iv-selectbox__text') as HTMLElement
    expect(text.textContent).toBe('Choisir')
    expect(text.classList.contains('is-empty')).toBe(true)
    expect(form.checkValidity()).toBe(false)
    press('ArrowDown')
    expect(options().length).toBe(3)
    expect(options().some((o) => o.getAttribute('aria-selected') === 'true')).toBe(false)
    expect(activeLabel()).toBe('Français')
    press('Enter')
    expect(text.classList.contains('is-empty')).toBe(false)
    expect(new FormData(form).get('reason')).toBe('fr')
    expect(form.checkValidity()).toBe(true)
  })

  it('Page down and Page up jump by 10, Alt+↑ and Space choose, letters typed together find', () => {
    const months = Array.from({ length: 12 }, (_, i) => ({
      value: String(i + 1),
      label: [
        'Janvier',
        'Février',
        'Mars',
        'Avril',
        'Mai',
        'Juin',
        'Juillet',
        'Août',
        'Septembre',
        'Octobre',
        'Novembre',
        'Décembre',
      ][i] as string,
    }))
    mount(<Select label="Mois" options={months} />)
    press('ArrowDown')
    press('PageDown')
    expect(activeLabel()).toBe('Novembre')
    press('PageUp')
    expect(activeLabel()).toBe('Janvier')
    press('ArrowDown')
    press('ArrowUp', { altKey: true })
    expect(list().hidden).toBe(true)
    expect(box().textContent).toBe('Février')
    press('ArrowDown')
    press('j')
    press('u')
    press('i')
    press('l')
    expect(activeLabel()).toBe('Juillet')
    // Half a second later, Space chooses and closes.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() + 1000)
    press(' ')
    vi.useRealTimers()
    expect(list().hidden).toBe(true)
    expect(box().textContent).toBe('Juillet')
  })

  it('skips an unavailable option with the arrows and the letters, and a press on it does nothing', () => {
    const funds = [
      { value: 'pe', label: 'Private Equity' },
      { value: 'in', label: 'Infrastructure', disabled: true, reason: 'Aucun fonds ouvert' },
      { value: 'ra', label: 'Real Assets' },
      { value: 'id', label: 'Immobilier' },
    ]
    mount(<Select label="Classe d'actifs" options={funds} />)
    press('ArrowDown')
    press('ArrowDown')
    expect(activeLabel()).toBe('Real Assets')
    press('i')
    expect(activeLabel()).toBe('Immobilier')
    const off = options()[1] as HTMLElement
    expect(off.getAttribute('aria-disabled')).toBe('true')
    expect(off.querySelector('.iv-combo__meta')?.textContent).toBe('Aucun fonds ouvert')
    act(() => off.click())
    expect(list().hidden).toBe(false)
    expect(box().textContent).toBe('Private Equity')
  })

  it('the narrow language field: its class, the chevron turned when open, each language in its own', () => {
    mount(
      <Select
        label="Langue"
        hideLabel
        fit
        icon="language"
        options={[
          { value: 'fr', label: 'Français', lang: 'fr' },
          { value: 'en', label: 'English', lang: 'en' },
        ]}
      />,
    )
    const field = document.querySelector('.iv-field') as HTMLElement
    expect(field.classList.contains('iv-selectbox')).toBe(true)
    expect(field.classList.contains('iv-selectbox--fit')).toBe(true)
    expect(field.classList.contains('iv-selectbox--open')).toBe(false)
    press('ArrowDown')
    expect(field.classList.contains('iv-selectbox--open')).toBe(true)
    expect(options()[1]?.getAttribute('lang')).toBe('en')
    expect(list().tabIndex).toBe(-1)
  })

  it('opens above its field when the room under it is short', () => {
    mount(<Select label="Langue" options={languages} />)
    const anchor = document.querySelector('.iv-combo__anchor') as HTMLElement
    anchor.getBoundingClientRect = () => ({ top: 700, bottom: 740 }) as DOMRect
    const tall = window.innerHeight
    Object.defineProperty(window, 'innerHeight', { value: 768, configurable: true })
    press('ArrowDown')
    Object.defineProperty(window, 'innerHeight', { value: tall, configurable: true })
    const field = document.querySelector('.iv-field') as HTMLElement
    expect(field.classList.contains('iv-selectbox--up')).toBe(true)
  })

  it('floats its open list over the page, never cut by the card around it, and lets it go closed', () => {
    mount(<Select label="Langue" options={languages} />)
    act(() => box().focus())
    press('ArrowDown')
    expect(list().style.position).toBe('fixed')
    press('Escape')
    expect(list().style.position).toBe('')
  })
})

describe('Select, refused and placed', () => {
  it('a form refused for an empty required list: the field says it and takes the focus', () => {
    document.body.innerHTML = '<form><div></div></form>'
    const form = document.querySelector('form') as HTMLFormElement
    root = createRoot(form.firstElementChild as HTMLElement)
    act(() =>
      root?.render(
        <Select label="Motif" name="reason" required placeholder="Choisir" options={languages} />,
      ),
    )
    act(() => {
      form.reportValidity()
    })
    expect(document.activeElement === box()).toBe(true)
    expect(box().getAttribute('aria-invalid')).toBe('true')
    const error = document.getElementById(box().getAttribute('aria-describedby') ?? '')
    expect(error?.textContent).toBe('Choisissez une entrée de la liste.')
    press('ArrowDown')
    press('Enter')
    expect(box().getAttribute('aria-invalid') === null).toBe(true)
  })

  it('the hidden select never keeps the focus: it hands it to the field', () => {
    mount(<Select label="Langue" options={languages} />)
    act(() => native().focus())
    expect(document.activeElement === box()).toBe(true)
  })

  it('the arrows stop at the ends, Page down at the end stays on the last', () => {
    mount(<Select label="Langue" options={languages} />)
    press('ArrowDown')
    press('ArrowUp')
    expect(activeLabel()).toBe('Français')
    press('End')
    press('ArrowDown')
    expect(activeLabel()).toBe('Español')
    press('PageDown')
    expect(activeLabel()).toBe('Español')
  })

  it('two refusals: the focus stays on the form’s first, the error shows on each; a reset clears it', async () => {
    document.body.innerHTML = '<form><div></div></form>'
    const form = document.querySelector('form') as HTMLFormElement
    root = createRoot(form.firstElementChild as HTMLElement)
    act(() =>
      root?.render(
        <>
          <input id="before" name="before" required aria-label="Avant" />
          <Select label="Motif" name="reason" required placeholder="Choisir" options={languages} />
        </>,
      ),
    )
    act(() => {
      form.reportValidity()
    })
    expect(document.activeElement === box()).toBe(false)
    expect(box().getAttribute('aria-invalid')).toBe('true')
    await act(async () => {
      form.reset()
      await new Promise((done) => setTimeout(done, 0))
    })
    expect(box().getAttribute('aria-invalid') === null).toBe(true)
  })

  it('Escape on the open list closes the list, never the panel around it', () => {
    const closed = vi.fn()
    mount(
      <FormPanel
        id="refusal"
        open
        onClose={closed}
        title="Refuser"
        locale="fr"
        submit={{ label: 'Refuser', onClick: () => undefined }}
      >
        <Select label="Motif" options={languages} />
      </FormPanel>,
    )
    act(() => box().focus())
    press('ArrowDown')
    press('Escape')
    expect(list().hidden).toBe(true)
    expect(closed).toHaveBeenCalledTimes(0)
  })

  it('Ctrl, ⌘ and Alt letters stay the browser’s: the list does not open, the key is not taken', () => {
    mount(<Select label="Langue" options={languages} />)
    for (const more of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      const event = new KeyboardEvent('keydown', {
        key: 'f',
        bubbles: true,
        cancelable: true,
        ...more,
      })
      act(() => {
        box().dispatchEvent(event)
      })
      expect(event.defaultPrevented).toBe(false)
      expect(list().hidden).toBe(true)
    }
  })

  it('a disabled Select is no first field of a form panel', () => {
    document.body.innerHTML =
      '<div id="panel"><div class="iv-sidepanel__body"><div></div><textarea id="next"></textarea></div></div>'
    const panel = document.getElementById('panel') as HTMLElement
    root = createRoot(panel.querySelector('.iv-sidepanel__body > div') as HTMLElement)
    act(() => root?.render(<Select label="Langue" disabled options={languages} />))
    expect(firstField(panel) === document.getElementById('next')).toBe(true)
  })

  it('a form panel opens on the field, never on the hidden select', () => {
    document.body.innerHTML =
      '<div id="panel"><div class="iv-sidepanel__body"><div></div></div></div>'
    const panel = document.getElementById('panel') as HTMLElement
    root = createRoot(panel.querySelector('.iv-sidepanel__body > div') as HTMLElement)
    act(() => root?.render(<Select label="Langue" options={languages} />))
    expect(firstField(panel) === box()).toBe(true)
  })
})

describe('SiteSort, the site’s « Trier »', () => {
  const sorts = [
    { value: 'new', label: 'Les plus récentes' },
    { value: 'old', label: 'Les plus anciennes' },
  ]

  it('reads « Trier » until a choice, then the choice, named by its hidden label', () => {
    const sorted = vi.fn()
    mount(<SiteSort label="Trier" options={sorts} onChange={sorted} />)
    expect(box().textContent).toBe('Trier')
    expect(document.getElementById(box().getAttribute('aria-labelledby') ?? '')?.textContent).toBe(
      'Trier',
    )
    press('ArrowDown')
    expect(list().classList.contains('iv-sitelist')).toBe(true)
    expect(activeLabel()).toBe('Les plus récentes')
    press('ArrowDown')
    press('Enter')
    expect(sorted).toHaveBeenCalledWith('old')
  })

  it('nothing chosen, a letter goes to the first option that starts with it', () => {
    mount(<SiteSort label="Trier" options={sorts} />)
    press('l')
    expect(activeLabel()).toBe('Les plus récentes')
  })

  it('a name of its own is read, the label stays on screen', () => {
    mount(<SiteSort label="Trier" name="Trier les actualités" options={sorts} />)
    expect(box().textContent).toBe('Trier')
    expect(document.getElementById(box().getAttribute('aria-labelledby') ?? '')?.textContent).toBe(
      'Trier les actualités',
    )
  })

  it('without a handler, the field keeps its own choice and ticks it', () => {
    mount(<SiteSort label="Trier" options={sorts} />)
    act(() => box().click())
    act(() => options()[0]?.click())
    expect(box().textContent).toBe('Les plus récentes')
    act(() => box().click())
    const first = options()[0]
    expect(first instanceof HTMLElement).toBe(true)
    expect(first?.querySelector('.iv-sitelist__check') instanceof HTMLElement).toBe(true)
  })
})
