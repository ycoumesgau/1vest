// The glossary with its search (D0 v53, INV-20), in a DOM (happy-dom): the field over the list,
// the list that follows the letters 300 ms after the last key, the count said, the assistant
// offered when no term matches, Escape that empties then closes; read against D0's preview.
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LexiconPanel } from './app/feedback'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  vi.useRealTimers()
})

const terms = [
  {
    key: 'appel',
    term: 'Appel de fonds',
    definition: 'Demande de versement d’une partie de la somme.',
  },
  {
    key: 'centralisation',
    term: 'Centralisation',
    definition: 'Les ordres sont transformés en parts, à la valeur de la part de ce jour-là.',
  },
  { key: 'blocage', term: 'Période de blocage', definition: 'Durée sans rachat possible.' },
  {
    key: 'vl',
    term: 'Valeur liquidative',
    definition: 'Prix d’une part, calculé à partir de la valeur des investissements.',
  },
]

const q = <T extends Element = HTMLElement>(selector: string) =>
  document.querySelector(selector) as T
const all = (selector: string) => [...document.querySelectorAll(selector)]
const field = () => q<HTMLInputElement>('.iv-sidepanel__search input')
const names = () => all('.iv-glossary dt').map((dt) => dt.textContent)
function type(text: string) {
  act(() => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    set?.call(field(), text)
    field().dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const settle = () => act(() => vi.advanceTimersByTime(300))
const key = (target: Element, name: string, shiftKey = false) =>
  act(() => {
    target.dispatchEvent(
      new KeyboardEvent('keydown', { key: name, shiftKey, bubbles: true, cancelable: true }),
    )
  })

function Page({ target, onAsk }: { target?: string; onAsk?: (question?: string) => void }) {
  const [open, setOpen] = useState(true)
  return (
    <>
      <button type="button" id="open" onClick={() => setOpen(true)} />
      <LexiconPanel
        open={open}
        onClose={() => setOpen(false)}
        intro="Les mots des documents du fonds."
        terms={terms}
        target={target}
        back="Revenir à mon dossier"
        onAsk={onAsk}
      />
    </>
  )
}
function mount(node: React.ReactNode) {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  act(() => root?.render(node))
  act(() => vi.runOnlyPendingTimers())
}

describe('LexiconPanel (D0 v53)', () => {
  it('the field between the head and the text, outside what scrolls; the whole list at first', () => {
    mount(<Page />)
    const panel = q('.iv-sidepanel')
    expect([...panel.children].map((child) => child.className)).toEqual([
      'iv-sidepanel__head',
      'iv-sidepanel__search',
      'iv-sidepanel__body',
      'iv-sidepanel__foot',
    ])
    const search = q('.iv-sidepanel__search')
    expect(search.tagName).toBe('SEARCH')
    expect(search.innerHTML.startsWith('<label class="iv-sr" for=')).toBe(true)
    expect(field().placeholder).toBe('Rechercher un terme')
    expect(q<HTMLLabelElement>('.iv-sidepanel__search label').htmlFor).toBe(field().id)
    expect(q('.iv-sidepanel__count').className).toBe('iv-sidepanel__count iv-sr')
    expect(q('.iv-sidepanel__count').getAttribute('role')).toBe('status')
    expect(q('.iv-sidepanel__count').textContent).toBe('')
    expect(q('.iv-sidepanel__title').textContent).toBe('Lexique')
    expect(q('.iv-glossary__intro').textContent).toBe('Les mots des documents du fonds.')
    expect(names()).toEqual([
      'Appel de fonds',
      'Centralisation',
      'Période de blocage',
      'Valeur liquidative',
    ])
    // No clear button while the field is empty; the focus on the title.
    expect(document.querySelector('.iv-sidepanel__search .iv-iconbtn')).toBe(null)
    expect(document.activeElement).toBe(q('.iv-sidepanel__title'))
  })

  it('300 ms after the last key: the names first, then the definitions, the first match marked', () => {
    mount(<Page onAsk={() => undefined} />)
    type('val')
    expect(names().length).toBe(4)
    type('valeur')
    act(() => vi.advanceTimersByTime(299))
    expect(names().length).toBe(4)
    settle()
    expect(names()).toEqual(['Valeur liquidative', 'Centralisation'])
    expect(q('.iv-glossary dt').innerHTML).toBe('<mark>Valeur</mark> liquidative')
    expect(q('.iv-glossary dd').innerHTML).toBe(
      'Prix d’une part, calculé à partir de la <mark>valeur</mark> des investissements.',
    )
    expect(all('.iv-glossary div')[1]?.querySelector('dt mark')).toBe(null)
    expect(all('.iv-glossary div')[1]?.querySelector('dd mark')?.textContent).toBe('valeur')
    expect(q('.iv-sidepanel__count').className).toBe('iv-sidepanel__count')
    expect(q('.iv-sidepanel__count').textContent).toBe('2 termes trouvés')
    expect(document.querySelector('.iv-glossary__intro')).toBe(null)
    // « Demander à l'assistante » stays in the foot, before the return.
    expect(all('.iv-sidepanel__foot button').map((b) => b.textContent)).toEqual([
      'Demander à l’assistante',
      'Revenir à mon dossier',
    ])
    type('periode')
    settle()
    expect(names()).toEqual(['Période de blocage'])
    expect(q('.iv-glossary dt').innerHTML).toBe('<mark>Période</mark> de blocage')
    expect(q('.iv-sidepanel__count').textContent).toBe('1 terme trouvé')
  })

  it('no term: the sentence, the assistant with the question; the count said to readers only', () => {
    const onAsk = vi.fn<(question?: string) => void>()
    mount(<Page onAsk={onAsk} />)
    type('rendement')
    settle()
    expect(q('.iv-sidepanel__body').innerHTML).toBe(
      '<div class="iv-glossary__none"><p><b>Aucun terme ne correspond à « rendement ».</b></p><p>L’assistante peut vous expliquer ce mot à partir des documents du fonds.</p><button type="button" class="iv-button iv-button--secondary iv-button--sm"><span class="iv-i iv-i--sm" style="--i: var(--iv-icon-assistant);" aria-hidden="true"></span>Demander à l’assistante</button></div>',
    )
    expect(q('.iv-sidepanel__count').className).toBe('iv-sidepanel__count iv-sr')
    expect(q('.iv-sidepanel__count').textContent).toBe('Aucun terme trouvé')
    // The foot keeps only the return.
    expect(all('.iv-sidepanel__foot button').map((b) => b.textContent)).toEqual([
      'Revenir à mon dossier',
    ])
    act(() => q<HTMLButtonElement>('.iv-glossary__none button').click())
    expect(onAsk.mock.calls).toEqual([['Que veut dire « rendement » ?']])
  })

  it('Escape in the field empties it and gives the list back; a second one closes', () => {
    mount(<Page />)
    type('valeur')
    settle()
    expect(names().length).toBe(2)
    field().focus()
    key(field(), 'Escape')
    expect(field().value).toBe('')
    expect(names().length).toBe(4)
    expect(q('.iv-sidepanel')).not.toBe(null)
    expect(document.activeElement).toBe(field())
    key(field(), 'Escape')
    act(() => vi.runOnlyPendingTimers())
    expect(document.querySelector('.iv-sidepanel')?.className.includes('is-leaving') ?? true).toBe(
      true,
    )
  })

  it('the clear button empties the field and gives it the focus', () => {
    mount(<Page />)
    type('blocage')
    settle()
    const clear = q<HTMLButtonElement>('.iv-sidepanel__search .iv-iconbtn')
    expect(clear.getAttribute('aria-label')).toBe('Effacer la recherche')
    act(() => clear.click())
    expect(field().value).toBe('')
    expect(names().length).toBe(4)
    expect(document.activeElement).toBe(field())
  })

  it('opened from a term: on it, the field empty, the focus on the term; emptied at each opening', () => {
    mount(<Page target="centralisation" />)
    const target = q('.iv-glossary > .is-target > dt')
    expect(target.textContent).toBe('Centralisation')
    expect(document.activeElement).toBe(target)
    expect(field().value).toBe('')
    // The search is one Shift+Tab away, not the text around the term.
    key(target, 'Tab', true)
    expect(document.activeElement).toBe(field())
    // Typing leaves the term asked for, though it is in the list: the list is the search's.
    type('valeur')
    settle()
    expect(names()).toEqual(['Valeur liquidative', 'Centralisation'])
    expect(document.querySelector('.is-target')).toBe(null)
    // Closed with « Revenir », opened again: the field is empty, the term marked again.
    act(() => q<HTMLButtonElement>('.iv-sidepanel__foot .iv-button--secondary').click())
    act(() => vi.runOnlyPendingTimers())
    act(() => {
      q('.iv-sidepanel')?.dispatchEvent(new Event('animationend', { bubbles: true }))
    })
    act(() => q<HTMLButtonElement>('#open').click())
    act(() => vi.runOnlyPendingTimers())
    expect(field().value).toBe('')
    expect(q('.iv-glossary > .is-target > dt').textContent).toBe('Centralisation')
  })

  it("the glossary not yet loaded, or not shown: the SidePanel's states, without the field", () => {
    const onRetry = vi.fn()
    mount(
      <LexiconPanel
        open
        onClose={() => undefined}
        terms={terms}
        state="loading"
        target="vl"
        onAsk={() => undefined}
      />,
    )
    expect(document.querySelector('.iv-sidepanel__wait')?.getAttribute('role')).toBe('status')
    expect(document.querySelector('.iv-sidepanel__search')).toBe(null)
    expect(document.querySelector('.iv-sidepanel__foot .iv-button--tertiary')).toBe(null)
    expect(document.activeElement).toBe(q('.iv-sidepanel__title'))
    act(() => root?.unmount())
    mount(
      <LexiconPanel
        open
        onClose={() => undefined}
        terms={terms}
        state="failed"
        onRetry={onRetry}
        failed="Votre dossier n’est pas touché."
      />,
    )
    expect(q('.iv-sidepanel__error p').textContent).toBe(
      'Ce texte n’a pas pu être affiché. Votre dossier n’est pas touché.',
    )
    expect(document.querySelector('.iv-sidepanel__search')).toBe(null)
    expect(document.querySelector('.iv-glossary')).toBe(null)
    act(() => q<HTMLButtonElement>('.iv-sidepanel__error button').click())
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('a term asked for that the list does not hold: the focus goes to the title', () => {
    mount(<Page target="absent" />)
    expect(document.querySelector('.is-target')).toBe(null)
    expect(document.activeElement).toBe(q('.iv-sidepanel__title'))
  })
})
