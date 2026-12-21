// Combobox and BirthPlace in a DOM (happy-dom), D0 v77: what typing proposes and in what order,
// the keys of the ARIA « combobox with a list » pattern, the count said 400 ms after the last key,
// the error of a text left that matches nothing, and the place of birth's three linked fields.
import { act, type ReactNode, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BirthPlace, Combobox } from './app/combobox'
import { ProposedField } from './business/journey'
import {
  type BirthPlaceValue,
  type ComboEntry,
  type Commune,
  comboMatches,
  communeEntries,
} from './combo'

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

const nationalities: ComboEntry[] = [
  'Suisse',
  'Algérienne',
  'Française',
  'Allemande',
  'Belge',
  'Américaine',
].map((label) => ({ value: label.slice(0, 3).toUpperCase(), label }))

const countries: ComboEntry[] = [
  { value: 'FR', label: 'France' },
  { value: 'BE', label: 'Belgique' },
  { value: 'DZ', label: 'Algérie' },
  { value: 'AL', label: 'Albanie' },
  { value: 'DE', label: 'Allemagne' },
  { value: 'US', label: 'États-Unis', aliases: ['USA'] },
  { value: 'GB', label: 'Royaume-Uni', aliases: ['Angleterre'] },
]

const communes: Commune[] = [
  // (69) before (21): the kit, not the consumer, orders namesakes by department.
  { code: '69215', name: 'Saint-Julien', department: { code: '69', name: 'Rhône' } },
  { code: '21555', name: 'Saint-Julien', department: { code: '21', name: 'Côte-d’Or' } },
  {
    code: '74243',
    name: 'Saint-Julien-en-Genevois',
    department: { code: '74', name: 'Haute-Savoie' },
  },
  { code: '87154', name: 'Saint-Junien', department: { code: '87', name: 'Haute-Vienne' } },
  {
    code: '74011',
    name: 'Annecy-le-Vieux',
    department: { code: '74', name: 'Haute-Savoie' },
    former: true,
  },
]

/** A free field (an occupation): the screen lists the value among the entries. */
function Free({ onChange }: { onChange: (value: string | null) => void }) {
  const [value, setValue] = useState<string | null>(null)
  const listed = value && !nationalities.some((e) => e.value === value)
  return (
    <Combobox
      id="c"
      label="Profession"
      free
      entries={listed ? [...nationalities, { value, label: value }] : nationalities}
      value={value}
      onChange={(next) => {
        onChange(next)
        setValue(next)
      }}
    />
  )
}

function Owned({
  entries = nationalities,
  start = null,
  first,
  onChange,
}: {
  entries?: ComboEntry[]
  start?: string | null
  first?: string[]
  onChange?: (value: string | null) => void
}) {
  const [value, setValue] = useState(start)
  return (
    <form onSubmit={(event) => event.preventDefault()}>
      <Combobox
        id="c"
        label="Nationalité"
        entries={entries}
        first={first}
        value={value}
        onChange={(next) => {
          onChange?.(next)
          setValue(next)
        }}
      />
    </form>
  )
}

const field = (id = 'c') => document.getElementById(id) as HTMLInputElement
const options = () => [...document.querySelectorAll('[role="option"]')]
const texts = () => options().map((li) => li.textContent)

function type(text: string, id = 'c') {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => {
    set?.call(field(id), text)
    field(id).dispatchEvent(new Event('input', { bubbles: true }))
  })
}

/** A key on the field; returns whether the field kept the browser from its default action. */
function key(name: string, id = 'c') {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })
  act(() => {
    field(id).dispatchEvent(event)
  })
  return event.defaultPrevented
}

function leave(id = 'c') {
  act(() => {
    field(id).dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
  })
}

const many: ComboEntry[] = Array.from({ length: 60 }, (_, i) => ({
  value: String(i),
  label: `Saint-${String(i).padStart(2, '0')}`,
}))

function Finder({ onChange }: { onChange: (value: string | null) => void }) {
  const [value, setValue] = useState<string | null>(null)
  return (
    <Combobox
      id="c"
      label="Ajouter un pays"
      entries={countries}
      value={value}
      onChange={(next) => {
        onChange(next)
        setValue(next)
      }}
      finder={{ placeholder: 'Nom ou code du pays' }}
      locale="fr"
    />
  )
}

function Limited() {
  const [value, setValue] = useState<string | null>(null)
  return (
    <Combobox id="c" label="Commune" entries={many} limit={50} value={value} onChange={setValue} />
  )
}

function Late({ onChange }: { onChange: (value: string | null) => void }) {
  const [value, setValue] = useState<string | null>('FR')
  const [list, setList] = useState<ComboEntry[]>([])
  return (
    <>
      <Combobox
        id="c"
        label="Pays"
        entries={list}
        value={value}
        onChange={(next) => {
          onChange(next)
          setValue(next)
        }}
      />
      <button type="button" id="load" onClick={() => setList(countries)} />
      <button type="button" id="reset" onClick={() => setValue('BE')} />
    </>
  )
}

function Named({ onChange }: { onChange: (value: string | null) => void }) {
  const [value, setValue] = useState<string | null>('FR')
  return (
    <form>
      <Combobox
        id="c"
        name="country"
        label="Pays"
        entries={countries}
        value={value}
        onChange={(next) => {
          onChange(next)
          setValue(next)
        }}
      />
    </form>
  )
}

describe('Combobox (D0 v77)', () => {
  it('typing proposes what starts so, the typed part in bold; ↓ then Enter chooses and closes', () => {
    const onChange = vi.fn()
    mount(<Owned onChange={onChange} />)
    expect(field().getAttribute('role')).toBe('combobox')
    expect(field().getAttribute('aria-autocomplete')).toBe('list')
    expect(field().getAttribute('aria-expanded')).toBe('false')
    expect(document.getElementById('c-list')?.hidden).toBe(true)
    // ↑ on the closed field keeps the caret where it is and opens nothing (D0's script).
    expect(key('ArrowUp')).toBe(true)
    expect(field().getAttribute('aria-expanded')).toBe('false')
    type('fran')
    expect(field().getAttribute('aria-expanded')).toBe('true')
    expect(field().getAttribute('aria-controls')).toBe('c-list')
    expect(document.querySelector('.iv-combo')?.classList.contains('iv-combo--open')).toBe(true)
    expect(texts()).toEqual(['Française'])
    // Over the page, never cut by the card around it (owner, 15 December 2026).
    expect(document.getElementById('c-list')?.style.position).toBe('fixed')
    expect(options()[0]?.querySelector('b')?.textContent).toBe('Fran')
    // Nothing is chosen while typing, and no option is active before ↓.
    expect(onChange).not.toHaveBeenCalled()
    expect(field().hasAttribute('aria-activedescendant')).toBe(false)
    expect(key('ArrowDown')).toBe(true)
    expect(field().getAttribute('aria-activedescendant')).toBe('c-list-0')
    expect(options()[0]?.classList.contains('is-active')).toBe(true)
    expect(key('Enter')).toBe(true)
    expect(onChange).toHaveBeenCalledWith('FRA')
    expect(field().value).toBe('Française')
    expect(field().getAttribute('aria-expanded')).toBe('false')
    expect(document.querySelector('.iv-combo--open')).toBeNull()
  })

  it('ignores accents and capitals, and starts at each word, never inside one', () => {
    const sorted = [...communes]
      .map((c) => ({ value: c.code, label: c.name }))
      .sort((a, b) => a.label.localeCompare(b.label, 'fr'))
    mount(<Owned entries={countries} />)
    type('ALGERIE')
    expect(texts()).toEqual(['Algérie'])
    expect(options()[0]?.querySelector('b')?.textContent).toBe('Algérie')
    expect(comboMatches(sorted, 'genev').map((m) => m.entry.label)).toEqual([
      'Saint-Julien-en-Genevois',
    ])
    expect(comboMatches(sorted, 'ulien')).toEqual([])
    // A hyphen reads as a space: « saint ju » finds what « saint-ju » does.
    expect(comboMatches(sorted, 'saint ju').length).toBe(4)
    expect(comboMatches(sorted, 'saint-ju').length).toBe(4)
  })

  it('the entries that start with the text first, then another word, then a common name; each alphabetical', () => {
    const entries: ComboEntry[] = [
      { value: 'b', label: 'Saint-Julien' },
      { value: 'a', label: 'Julienne' },
      { value: 'c', label: 'Juan' },
      { value: 'd', label: 'Amérique', aliases: ['Ju-land'] },
    ]
    mount(<Owned entries={entries} />)
    type('ju')
    expect(texts()).toEqual(['Juan', 'Julienne', 'Saint-Julien', 'Amérique'])
    // Found by its common name only: nothing in bold.
    expect(options()[3]?.querySelector('b')).toBeNull()
  })

  it('a common name finds its entry: « usa » proposes « États-Unis »', () => {
    mount(<Owned entries={countries} />)
    type('usa')
    expect(texts()).toEqual(['États-Unis'])
    type('angleterre')
    expect(texts()).toEqual(['Royaume-Uni'])
  })

  it('a list is sorted once, however often its field appears', () => {
    const list = [...countries]
    mount(<Owned entries={list} />)
    const compare = vi.spyOn(Intl.Collator.prototype, 'compare', 'get')
    act(() => root?.unmount())
    mount(<Owned entries={list} />)
    expect(compare).not.toHaveBeenCalled()
    expect(field().value).toBe('')
  })

  it('a common name left in the field chooses its entry (D0 v79)', () => {
    const onChange = vi.fn()
    mount(<Owned entries={countries} onChange={onChange} />)
    type('usa')
    leave()
    expect(onChange).toHaveBeenLastCalledWith('US')
    expect(field().value).toBe('États-Unis')
    expect(document.getElementById('c-error')).toBeNull()
  })

  it('↓ on an empty field opens the whole list, `first` on top; on a chosen value, the whole list, it ticked and active', () => {
    mount(<Owned first={['FRA']} />)
    expect(key('ArrowDown')).toBe(true)
    expect(texts()).toEqual([
      'Française',
      'Algérienne',
      'Allemande',
      'Américaine',
      'Belge',
      'Suisse',
    ])
    act(() => root?.unmount())
    mount(<Owned start="BEL" />)
    expect(field().value).toBe('Belge')
    key('ArrowDown')
    expect(texts().length).toBe(6)
    const ticked = options().find((li) => li.getAttribute('aria-selected') === 'true')
    expect(ticked?.textContent).toBe('Belge')
    expect(ticked?.querySelector('.iv-combo__check') !== null).toBe(true)
    expect(field().getAttribute('aria-activedescendant')).toBe(ticked?.id)
    // ↑ goes up, ↓ stops at the last.
    key('ArrowUp')
    expect(options()[2]?.classList.contains('is-active')).toBe(true)
    for (let i = 0; i < 9; i++) key('ArrowDown')
    expect(options()[5]?.classList.contains('is-active')).toBe(true)
    // ↑ stops at the first.
    for (let i = 0; i < 9; i++) key('ArrowUp')
    expect(field().getAttribute('aria-activedescendant')).toBe(options()[0]?.id)
  })

  it('a click on a proposition chooses it, the focus kept in the field', () => {
    const onChange = vi.fn()
    mount(<Owned onChange={onChange} />)
    type('al')
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    act(() => {
      options()[1]?.dispatchEvent(down)
    })
    expect(down.defaultPrevented).toBe(true)
    expect(onChange).toHaveBeenCalledWith('ALL')
    expect(field().value).toBe('Allemande')
    // A press on the list itself (its padding, its scrollbar) does not take the focus either.
    type('al')
    const pad = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    act(() => {
      document.querySelector('[role="listbox"]')?.dispatchEvent(pad)
    })
    expect(pad.defaultPrevented).toBe(true)
  })

  it('Escape closes, a second Escape empties the field', () => {
    const onChange = vi.fn()
    mount(<Owned start="FRA" onChange={onChange} />)
    key('ArrowDown')
    expect(key('Escape')).toBe(true)
    expect(field().getAttribute('aria-expanded')).toBe('false')
    expect(field().value).toBe('Française')
    expect(onChange).not.toHaveBeenCalled()
    expect(key('Escape')).toBe(true)
    expect(field().value).toBe('')
    expect(onChange).toHaveBeenCalledWith(null)
  })

  it('Enter never submits the form while the list is open, and does once it is closed', () => {
    const submitted = vi.fn()
    mount(
      <form
        onSubmit={(event) => {
          event.preventDefault()
          submitted()
        }}
      >
        <Combobox id="c" label="Pays" entries={countries} value={null} onChange={() => {}} />
      </form>,
    )
    type('bel')
    expect(key('Enter')).toBe(true)
    type('zz')
    expect(key('Enter')).toBe(true)
    key('Escape')
    expect(key('Enter')).toBe(false)
  })

  it('no result: the message takes the list’s place, tied to the field, the text said in it', () => {
    mount(<Owned />)
    type('zz')
    const empty = document.getElementById('c-empty') as HTMLElement
    expect(empty.hidden).toBe(false)
    expect(empty.textContent).toBe(
      'Aucun résultat pour « zz ».Vérifiez l’orthographe, ou tapez le début d’un autre mot.',
    )
    expect(empty.querySelector('bdi')?.textContent).toBe('zz')
    expect(document.getElementById('c-list')?.hidden).toBe(true)
    expect(field().getAttribute('aria-expanded')).toBe('false')
    expect(field().getAttribute('aria-describedby')).toBe('c-empty')
    key('Escape')
    expect(empty.hidden).toBe(true)
    expect(field().hasAttribute('aria-describedby')).toBe(false)
  })

  it('the count is said 400 ms after the last key, never at each letter', () => {
    vi.useFakeTimers()
    mount(<Owned />)
    const live = () => document.querySelector('[aria-live="polite"]')?.textContent
    type('a')
    act(() => vi.advanceTimersByTime(300))
    type('al')
    act(() => vi.advanceTimersByTime(399))
    expect(live()).toBe('')
    act(() => vi.advanceTimersByTime(1))
    expect(live()).toBe('2 propositions.')
    type('alg')
    act(() => vi.advanceTimersByTime(400))
    expect(live()).toBe('1 proposition.')
    type('zz')
    act(() => vi.advanceTimersByTime(400))
    expect(live()).toBe('Aucun résultat.')
  })

  it('a text left that is no entry’s name is the error, tied to the field; an exact name chooses it', () => {
    const onChange = vi.fn()
    mount(<Owned start="FRA" onChange={onChange} />)
    type('Fran')
    leave()
    const error = document.getElementById('c-error')
    expect(error?.textContent).toBe('Choisissez une entrée de la liste.')
    expect(document.querySelector('.iv-combo')?.classList.contains('iv-field--error')).toBe(true)
    expect(field().getAttribute('aria-invalid')).toBe('true')
    expect(field().getAttribute('aria-describedby')).toBe('c-error')
    expect(onChange).toHaveBeenLastCalledWith(null)
    // Typing takes the error away; « belge » left, the exact name, chooses it.
    type('belge')
    expect(document.getElementById('c-error')).toBeNull()
    leave()
    expect(onChange).toHaveBeenLastCalledWith('BEL')
    expect(field().value).toBe('Belge')
    expect(document.getElementById('c-error')).toBeNull()
    // Emptied and left: nothing chosen, no error.
    type('')
    leave()
    expect(onChange).toHaveBeenLastCalledWith(null)
    expect(document.getElementById('c-error')).toBeNull()
  })

  it('`finder`: the charter’s search field around the plain list, which proposes and errs as before (D3 v189)', () => {
    const onChange = vi.fn()
    mount(<Finder onChange={onChange} />)
    const shell = field().parentElement as HTMLElement
    expect(shell.classList.contains('iv-input--search')).toBe(true)
    expect(shell.classList.contains('iv-input--select')).toBe(false)
    expect(shell.querySelector('.iv-i')?.getAttribute('style')?.includes('--iv-icon-search')).toBe(
      true,
    )
    expect(field().type).toBe('search')
    expect(field().placeholder).toBe('Nom ou code du pays')
    // The plain list: one letter proposes, Enter chooses.
    type('alb')
    expect(texts()).toEqual(['Albanie'])
    key('ArrowDown')
    key('Enter')
    expect(onChange).toHaveBeenLastCalledWith('AL')
    type('zzz')
    leave()
    expect(document.getElementById('c-error')?.textContent).toBe(
      'Choisissez une entrée de la liste.',
    )
  })

  it('`free`: a text that is no entry is the value itself, with no error; an entry still chooses itself', () => {
    const onChange = vi.fn()
    mount(<Free onChange={onChange} />)
    type('Cheffe de projet')
    leave()
    expect(onChange).toHaveBeenLastCalledWith('Cheffe de projet')
    expect(document.getElementById('c-error')).toBeNull()
    expect(field().value).toBe('Cheffe de projet')
    type('belge')
    leave()
    expect(onChange).toHaveBeenLastCalledWith('BEL')
  })

  it('a chosen entry left as it is shows no error, even when another entry bears its name', () => {
    const twins: ComboEntry[] = [
      { value: 'a', label: 'Saint-Julien', meta: 'Côte-d’Or (21)' },
      { value: 'b', label: 'Saint-Julien', meta: 'Rhône (69)' },
    ]
    const onChange = vi.fn()
    mount(<Owned entries={twins} onChange={onChange} />)
    type('saint')
    key('ArrowDown')
    key('ArrowDown')
    key('Enter')
    expect(onChange).toHaveBeenLastCalledWith('b')
    leave()
    expect(onChange).toHaveBeenLastCalledWith('b')
    expect(document.getElementById('c-error')).toBeNull()
  })

  it('`limit` shows that many propositions at most, and says that many', () => {
    vi.useFakeTimers()
    mount(<Limited />)
    type('saint')
    expect(texts().length).toBe(50)
    act(() => vi.advanceTimersByTime(400))
    expect(document.querySelector('[aria-live="polite"]')?.textContent).toBe('50 propositions.')
  })

  it('an apostrophe, straight or curved, reads as a space: « ascq » finds « Villeneuve-d’Ascq »', () => {
    const sorted: ComboEntry[] = [
      { value: '1', label: 'Villeneuve-d’Ascq' },
      { value: '2', label: "L'Isle-Adam" },
      { value: '3', label: 'Ascain' },
    ]
    expect(comboMatches(sorted, 'ascq').map((m) => m.entry.label)).toEqual(['Villeneuve-d’Ascq'])
    expect(comboMatches(sorted, 'isle').map((m) => m.entry.label)).toEqual(["L'Isle-Adam"])
    expect(comboMatches(sorted, 'd ascq').map((m) => m.entry.label)).toEqual(['Villeneuve-d’Ascq'])
  })

  it('a value set by the screen sets the text, even over a typed one; entries that come after the value show it, and leaving keeps it', () => {
    const onChange = vi.fn()
    mount(<Late onChange={onChange} />)
    expect(field().value).toBe('')
    leave()
    expect(onChange).not.toHaveBeenCalled()
    act(() => (document.getElementById('load') as HTMLButtonElement).click())
    expect(field().value).toBe('France')
    act(() => (document.getElementById('reset') as HTMLButtonElement).click())
    expect(field().value).toBe('Belgique')
    leave()
    expect(onChange).not.toHaveBeenCalled()
    // Typed over, then set again by the screen: the screen's value wins, its text shown.
    type('Ital')
    expect(onChange).toHaveBeenLastCalledWith(null)
    act(() => (document.getElementById('reset') as HTMLButtonElement).click())
    expect(field().value).toBe('Belgique')
  })

  it('typing over a chosen entry lets it go; a form posts the value, never the shown text', () => {
    const onChange = vi.fn()
    mount(<Named onChange={onChange} />)
    const posted = () =>
      new FormData(document.querySelector('form') as HTMLFormElement).get('country')
    expect(posted()).toBe('FR')
    expect(field().hasAttribute('name')).toBe(false)
    type('Belg')
    expect(onChange).toHaveBeenLastCalledWith(null)
    key('Escape')
    expect(posted()).toBe('')
    leave()
    expect(document.getElementById('c-error')?.textContent).toBe(
      'Choisissez une entrée de la liste.',
    )
  })

  it('under 600 px the field goes to the top of the screen on focus', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({ matches: query === '(max-width: 599.98px)', media: query }) as MediaQueryList,
    )
    mount(<Owned />)
    const root = document.querySelector('.iv-combo') as HTMLElement
    const scrolled = vi.fn()
    root.scrollIntoView = scrolled
    act(() => {
      field().dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    })
    expect(scrolled).toHaveBeenCalledWith({ block: 'start' })
  })
})

function Place({
  start,
  onChange,
  list = communes,
}: {
  start: BirthPlaceValue
  onChange?: (value: BirthPlaceValue) => void
  list?: Commune[]
}) {
  const [value, setValue] = useState(start)
  return (
    <BirthPlace
      idPrefix="b"
      countries={countries}
      communes={list}
      value={value}
      onChange={(next) => {
        onChange?.(next)
        setValue(next)
      }}
    />
  )
}

const labels = () => [...document.querySelectorAll('label')].map((label) => label.textContent)

describe('BirthPlace (D0 v77)', () => {
  it('born in France: the commune proposes its department, and once chosen fills it', () => {
    const onChange = vi.fn()
    mount(
      <Place
        start={{ country: 'FR', commune: null, department: null, city: '' }}
        onChange={onChange}
      />,
    )
    expect(labels()).toEqual(['Pays de naissance', 'Commune de naissance'])
    type('saint-ju', 'b-commune')
    expect(
      options().map((li) => [
        li.querySelector('.iv-combo__text')?.textContent,
        li.querySelector('.iv-combo__meta')?.textContent,
      ]),
    ).toEqual([
      ['Saint-Julien', 'Côte-d’Or (21)'],
      ['Saint-Julien', 'Rhône (69)'],
      ['Saint-Julien-en-Genevois', 'Haute-Savoie (74)'],
      ['Saint-Junien', 'Haute-Vienne (87)'],
    ])
    key('ArrowDown', 'b-commune')
    key('ArrowDown', 'b-commune')
    key('Enter', 'b-commune')
    expect(onChange).toHaveBeenLastCalledWith({
      country: 'FR',
      commune: '69215',
      department: '69',
      city: '',
    })
    expect(field('b-commune').value).toBe('Saint-Julien (69)')
    expect(document.getElementById('b-commune-help')?.textContent).toBe(
      'Département : Rhône (69), rempli d’après la commune.',
    )
    expect(field('b-commune').getAttribute('aria-describedby')).toBe('b-commune-help')
  })

  it('a name two communes share, left typed, is its own error: the department tells them apart (D0 v79)', () => {
    mount(<Place start={{ country: 'FR', commune: null, department: null, city: '' }} />)
    type('Saint-Julien', 'b-commune')
    leave('b-commune')
    expect(document.getElementById('b-commune-error')?.textContent).toBe(
      'Plusieurs communes portent ce nom : choisissez dans la liste.',
    )
    // What the field shows once chosen, typed and left, chooses that commune.
    type('Saint-Julien (69)', 'b-commune')
    leave('b-commune')
    expect(document.getElementById('b-commune-error')).toBeNull()
    expect(field('b-commune').value).toBe('Saint-Julien (69)')
  })

  it('the communes as entries, in the screen’s language', () => {
    const merged = communes.filter((commune) => commune.former)
    expect(communeEntries(merged, 'fr')[0]?.meta).toBe('Haute-Savoie (74), ancienne commune')
    expect(communeEntries(merged, 'en')[0]?.meta).toBe('Haute-Savoie (74), former municipality')
    expect(communeEntries(merged, 'fr')).toBe(communeEntries(merged, 'fr'))
  })

  it('at most 50 communes are proposed (D0 v79)', () => {
    const many: Commune[] = Array.from({ length: 60 }, (_, i) => ({
      code: String(10000 + i),
      name: `Saint-${String(i).padStart(2, '0')}`,
      department: { code: '01', name: 'Ain' },
    }))
    mount(
      <Place list={many} start={{ country: 'FR', commune: null, department: null, city: '' }} />,
    )
    type('saint', 'b-commune')
    expect(options().length).toBe(50)
  })

  it('the commune list opens from two letters; empty or one letter, ↓ says so in its place (D0 v79)', () => {
    vi.useFakeTimers()
    mount(<Place start={{ country: 'FR', commune: null, department: null, city: '' }} />)
    const empty = () => document.getElementById('b-commune-empty') as HTMLElement
    expect(key('ArrowDown', 'b-commune')).toBe(true)
    expect(document.getElementById('b-commune-list')?.hidden).toBe(true)
    expect(field('b-commune').getAttribute('aria-expanded')).toBe('false')
    expect(empty().hidden).toBe(false)
    expect(empty().textContent).toBe(
      'Tapez au moins deux lettres du nom.Il y a trop de communes pour toutes les montrer.',
    )
    expect(field('b-commune').getAttribute('aria-describedby')).toBe('b-commune-empty')
    expect(field('b-commune').closest('.iv-combo')?.classList.contains('iv-combo--open')).toBe(true)
    act(() => vi.advanceTimersByTime(400))
    expect(document.querySelectorAll('[aria-live="polite"]')[1]?.textContent).toBe(
      'Tapez au moins deux lettres.',
    )
    // Enter is held back there too; Escape closes it.
    expect(key('Enter', 'b-commune')).toBe(true)
    expect(key('Escape', 'b-commune')).toBe(true)
    expect(empty().hidden).toBe(true)
    // One letter typed: nothing opens; ↓ says it again; a second letter opens the list.
    type('s', 'b-commune')
    expect(options()).toEqual([])
    expect(empty().hidden).toBe(true)
    // A hyphen or an apostrophe is no letter.
    type('s-', 'b-commune')
    expect(options()).toEqual([])
    expect(empty().hidden).toBe(true)
    key('ArrowDown', 'b-commune')
    expect(empty().hidden).toBe(false)
    type('sa', 'b-commune')
    expect(empty().hidden).toBe(true)
    expect(texts().length).toBe(4)
  })

  it('a chosen commune reopens with ↓ on its namesakes, itself ticked', () => {
    mount(<Place start={{ country: 'FR', commune: '69215', department: '69', city: '' }} />)
    key('ArrowDown', 'b-commune')
    expect(texts().map((text) => text?.replace(/\s+/g, ' '))).toEqual([
      'Saint-Julien Côte-d’Or (21)',
      'Saint-Julien Rhône (69)',
      'Saint-Julien-en-Genevois Haute-Savoie (74)',
    ])
    expect(options()[1]?.getAttribute('aria-selected')).toBe('true')
    expect(field('b-commune').getAttribute('aria-activedescendant')).toBe(options()[1]?.id)
  })

  it('before a country is chosen, the country alone, its help saying what comes next (D0 v79)', () => {
    mount(<Place start={{ country: null, commune: null, department: null, city: '' }} />)
    expect(labels()).toEqual(['Pays de naissance'])
    expect(field('b-country').value).toBe('')
    expect(document.getElementById('b-country-help')?.textContent).toBe(
      'La commune ou la ville se demande une fois le pays choisi.',
    )
    type('fra', 'b-country')
    key('ArrowDown', 'b-country')
    key('Enter', 'b-country')
    expect(labels()).toEqual(['Pays de naissance', 'Commune de naissance'])
    expect(document.getElementById('b-country-help')).toBeNull()
  })

  it('a commune since merged says so beside its department', () => {
    mount(<Place start={{ country: 'FR', commune: null, department: null, city: '' }} />)
    type('annecy', 'b-commune')
    expect(document.querySelector('.iv-combo__meta')?.textContent).toBe(
      'Haute-Savoie (74), ancienne commune',
    )
  })

  it('born elsewhere: the city is a free text, written as on the identity document', () => {
    const onChange = vi.fn()
    mount(
      <Place
        start={{ country: 'BE', commune: null, department: null, city: 'Liège' }}
        onChange={onChange}
      />,
    )
    expect(labels()).toEqual(['Pays de naissance', 'Ville de naissance'])
    expect(field('b-city').value).toBe('Liège')
    expect(document.getElementById('b-city-help')?.textContent).toBe(
      'Écrite comme sur la pièce d’identité.',
    )
    // A free city is never the list's error.
    leave('b-city')
    expect(document.querySelector('.iv-field__error')).toBeNull()
  })

  it('changing the country empties the commune and the city; France is on top of the list', () => {
    const onChange = vi.fn()
    mount(
      <Place
        start={{ country: 'FR', commune: '69215', department: '69', city: '' }}
        onChange={onChange}
      />,
    )
    expect(field('b-commune').value).toBe('Saint-Julien (69)')
    type('', 'b-country')
    key('ArrowDown', 'b-country')
    expect(texts()[0]).toBe('France')
    type('belg', 'b-country')
    key('ArrowDown', 'b-country')
    key('Enter', 'b-country')
    expect(onChange).toHaveBeenLastCalledWith({
      country: 'BE',
      commune: null,
      department: null,
      city: '',
    })
    expect(labels()).toEqual(['Pays de naissance', 'Ville de naissance'])
    expect(field('b-city').value).toBe('')
  })

  it('the country typed over then chosen again gives the commune back; the city too', () => {
    const onChange = vi.fn()
    mount(
      <Place
        start={{ country: 'FR', commune: '69215', department: '69', city: '' }}
        onChange={onChange}
      />,
    )
    type('Franc', 'b-country')
    expect(onChange).toHaveBeenLastCalledWith({
      country: null,
      commune: null,
      department: null,
      city: '',
    })
    expect(labels()).toEqual(['Pays de naissance'])
    type('France', 'b-country')
    leave('b-country')
    expect(onChange).toHaveBeenLastCalledWith({
      country: 'FR',
      commune: '69215',
      department: '69',
      city: '',
    })
    expect(field('b-commune').value).toBe('Saint-Julien (69)')
    // Abroad, the city written is kept the same way.
    type('belg', 'b-country')
    key('ArrowDown', 'b-country')
    key('Enter', 'b-country')
    type('Liège', 'b-city')
    type('Bel', 'b-country')
    type('Belgique', 'b-country')
    leave('b-country')
    expect(onChange).toHaveBeenLastCalledWith({
      country: 'BE',
      commune: null,
      department: null,
      city: 'Liège',
    })
  })
})

describe('ProposedField with a Combobox (D0 v78)', () => {
  it('the anchor takes the text input’s place in the row, « Accepter » beside it, the tag describing the field', () => {
    const accepted = vi.fn()
    const onChange = vi.fn()
    mount(
      <ProposedField
        id="p"
        label="Pays de naissance"
        state="proposed"
        source="Lu sur votre document"
        combo={{ entries: countries, value: 'DZ', onChange }}
        onAccept={accepted}
      />,
    )
    const root = document.querySelector('.iv-field') as HTMLElement
    expect(root.className).toBe('iv-field iv-proposed iv-combo')
    const row = root.querySelector('.iv-proposed__row') as HTMLElement
    expect([...row.children].map((child) => child.className)).toEqual([
      'iv-combo__anchor',
      'iv-button iv-button--secondary iv-button--sm',
    ])
    expect(row.querySelector('.iv-input')?.className).toBe('iv-input iv-input--select')
    expect(field('p').value).toBe('Algérie')
    expect(field('p').getAttribute('role')).toBe('combobox')
    expect(field('p').getAttribute('aria-describedby')).toBe('p-d')
    expect(row.nextElementSibling?.className).toBe('iv-proposed__tag')
    expect(document.getElementById('p-d')?.textContent).toContain('Lu sur votre document')
    // The list still opens from the field, and the tag stays tied to it beside the empty message.
    type('zz', 'p')
    expect(field('p').getAttribute('aria-describedby')).toBe('p-d p-empty')
    act(() => {
      ;(row.querySelector('button') as HTMLButtonElement).click()
    })
    expect(accepted).toHaveBeenCalledTimes(1)
  })

  it('with `combo`, `name` posts the value and `disabled` holds the field', () => {
    mount(
      <form>
        <ProposedField
          id="p"
          name="country"
          disabled
          label="Pays de naissance"
          state="proposed"
          source="Lu sur votre document"
          combo={{ entries: countries, value: 'DZ', onChange: () => {} }}
        />
      </form>,
    )
    expect(field('p').disabled).toBe(true)
    const hidden = document.querySelector('input[type="hidden"]') as HTMLInputElement
    expect(hidden.name).toBe('country')
    expect(hidden.value).toBe('DZ')
    expect(hidden.disabled).toBe(true)
  })

  it('without `combo`, the text input keeps its place: the same markup as before v78', () => {
    mount(
      <ProposedField
        id="t"
        label="Nom de naissance"
        state="proposed"
        confidence="low"
        source="Carte d’identité"
        defaultValue="GARNIER"
        onAccept={() => {}}
      />,
    )
    const root = document.querySelector('.iv-field') as HTMLElement
    expect(root.className).toBe('iv-field iv-proposed iv-proposed--low')
    const row = root.querySelector('.iv-proposed__row') as HTMLElement
    expect([...row.children].map((child) => child.className)).toEqual([
      'iv-input',
      'iv-button iv-button--secondary iv-button--sm',
    ])
    expect(field('t').value).toBe('GARNIER')
    expect(field('t').hasAttribute('role')).toBe(false)
    expect(field('t').getAttribute('aria-describedby')).toBe('t-d')
    expect(row.nextElementSibling?.id).toBe('t-d')
  })

  it('accepted: no button, the row holds the field alone', () => {
    mount(
      <ProposedField
        id="p"
        label="Pays de naissance"
        state="accepted"
        source="Lu sur votre document"
        combo={{ entries: countries, value: 'DZ', onChange: () => {} }}
        onAccept={() => {}}
      />,
    )
    const row = document.querySelector('.iv-proposed__row') as HTMLElement
    expect([...row.children].map((child) => child.className)).toEqual(['iv-combo__anchor'])
    expect(document.querySelector('.iv-field')?.classList.contains('iv-proposed--accepted')).toBe(
      true,
    )
  })
})

describe('Combobox, filled by the browser (RGAA 11.13, `autoComplete`)', () => {
  it('chooses an entry’s exact name filled from another field, with no blur to come', () => {
    const changes: (string | null)[] = []
    mount(
      <>
        <input id="other" />
        <Owned entries={countries} onChange={(v) => changes.push(v)} />
      </>,
    )
    act(() => (document.getElementById('other') as HTMLInputElement).focus())
    type('France')
    expect([changes, field().value, options().length]).toEqual([['FR'], 'France', 0])
  })

  it('still waits for the blur while the person types in it', () => {
    const changes: (string | null)[] = []
    mount(<Owned entries={countries} onChange={(v) => changes.push(v)} />)
    act(() => field().focus())
    type('France')
    expect(changes).toEqual([])
  })
})
