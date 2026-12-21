// The lexicon of the investor's pages in a DOM (happy-dom): a marked word opens its help with the
// entry's `short`; « Voir le lexique » opens the panel on that term, where the entry reads `short`
// then `long`; without `core`'s lexicon, or without the entry, the word is written plain.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import type { GlossaryEntry } from '../lib/core'
import { LexiconProvider, Term, TermIn } from './lexicon'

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

const ENTRIES: GlossaryEntry[] = [
  {
    slug: 'date-de-prise-en-compte',
    term: 'Date de prise en compte',
    aliases: ['centralisation'],
    short: 'Le jour où les ordres reçus deviennent des parts.',
    long: 'Un ordre reçu après l’heure limite attend la date suivante.',
    related: [],
    source: null,
  } as unknown as GlossaryEntry,
]

function mount(node: React.ReactNode, entries = ENTRIES) {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  act(() =>
    root?.render(
      <LexiconProvider entries={entries} intro="Les mots des documents des fonds." locale="fr">
        {node}
      </LexiconProvider>,
    ),
  )
}

const word = () => document.querySelector('.iv-term__word') as HTMLButtonElement | null
const button = (name: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === name)
const text = () => document.body.textContent ?? ''

describe('the lexicon of the investor portal (D1 section 6.38)', () => {
  it('marks the word, opens its help, then the panel on that term with the whole entry', () => {
    mount(
      <Term slug="date-de-prise-en-compte" locale="fr">
        Prochaine date de prise en compte
      </Term>,
    )
    expect(word()?.textContent?.startsWith('Prochaine date de prise en compte')).toBe(true)
    expect(document.querySelector('.iv-sidepanel[open], .iv-sidepanel.is-open')).toBe(null)
    act(() => word()?.click())
    expect(text().includes('Le jour où les ordres reçus deviennent des parts.')).toBe(true)
    expect(text().includes('Un ordre reçu après l’heure limite')).toBe(false)
    act(() => button('Voir le lexique')?.click())
    const entry = [...document.querySelectorAll('.iv-glossary dd')].map((dd) => dd.textContent)
    expect(entry).toEqual([
      'Le jour où les ordres reçus deviennent des parts. Un ordre reçu après l’heure limite attend la date suivante.',
    ])
    expect(text().includes('Les mots des documents des fonds.')).toBe(true)
    // The panel opens on the term asked (D0 v53: marked and in view).
    expect(document.querySelector('.iv-glossary > .is-target > dt')?.textContent).toBe(
      'Date de prise en compte',
    )
  })

  it('lists the terms in the order of the language, whatever order they come in', () => {
    const entry = (term: string) =>
      ({ ...ENTRIES[0], slug: term.toLowerCase(), term, aliases: [] }) as unknown as GlossaryEntry
    mount(
      <Term slug="dpi" locale="fr">
        DPI
      </Term>,
      ['DPI', 'Multiple', 'Distribution', 'Date de prise en compte', 'Appel de fonds'].map(entry),
    )
    act(() => word()?.click())
    act(() => button('Voir le lexique')?.click())
    const terms = [...document.querySelectorAll('.iv-glossary dt')].map((dt) => dt.textContent)
    expect(terms).toEqual([
      'Appel de fonds',
      'Date de prise en compte',
      'Distribution',
      'DPI',
      'Multiple',
    ])
  })

  it('writes the word plain without the lexicon, or without its entry', () => {
    mount(
      <Term slug="date-de-prise-en-compte" locale="fr">
        Date de prise en compte
      </Term>,
      [],
    )
    expect(word()).toBe(null)
    expect(text()).toBe('Date de prise en compte')
    act(() => root?.unmount())
    mount(
      <Term slug="tvpi" locale="fr">
        Multiple
      </Term>,
    )
    expect(word()).toBe(null)
    expect(text()).toBe('Multiple')
  })

  it('finds the term inside a sentence as it is written, case aside, or an alias of it', () => {
    mount(
      <p>
        <TermIn
          slug="date-de-prise-en-compte"
          text="Fonds reçus, parts émises à la prochaine date de prise en compte"
          locale="fr"
        />
      </p>,
    )
    expect(word()?.textContent?.startsWith('date de prise en compte')).toBe(true)
    expect(document.querySelector('p')?.firstChild?.textContent).toBe(
      'Fonds reçus, parts émises à la prochaine ',
    )
    act(() => root?.unmount())
    mount(<TermIn slug="date-de-prise-en-compte" text="Avant la Centralisation" locale="fr" />)
    expect(word()?.textContent?.startsWith('Centralisation')).toBe(true)
    act(() => root?.unmount())
    mount(<TermIn slug="date-de-prise-en-compte" text="Chaque jeudi" locale="fr" />)
    expect([word(), text()]).toEqual([null, 'Chaque jeudi'])
    act(() => root?.unmount())
    // An empty alias, as the CMS could hold one, marks nothing.
    const empty = [{ ...ENTRIES[0], aliases: [''] } as GlossaryEntry]
    mount(<TermIn slug="date-de-prise-en-compte" text="Chaque jeudi" locale="fr" />, empty)
    expect([word(), text()]).toEqual([null, 'Chaque jeudi'])
  })
})
