// @vitest-environment happy-dom
// PAR-80 « Mentions et aide » (#1241, the owner on 15/12): a legal page opens in a panel over the
// profile, as the footer's do, and keeps its address for a new tab; « Lexique » opens the
// lexicon's panel; « Écrire à 1vest » leads to the help page.

import { LexiconProvider } from '@1vest/portal/lexicon'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HelpLinks } from './help-links'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))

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

const LABELS = {
  legal: 'Mentions légales',
  privacy: 'Données personnelles',
  accessibility: 'Accessibilité',
  about: 'À propos',
  write: 'Écrire à 1vest',
  lexicon: 'Lexique',
}
const ENTRY = {
  slug: 'retrocession',
  term: 'Rétrocession',
  aliases: [],
  short: 'Une part des frais de gestion.',
  long: null,
  related: [],
}

function mount(lexicon: boolean) {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() =>
    root?.render(
      <LexiconProvider entries={lexicon ? [ENTRY] : []} intro="Les mots" locale="fr">
        <HelpLinks labels={LABELS} locale="fr" />
      </LexiconProvider>,
    ),
  )
}
const link = (label: string) =>
  [...document.querySelectorAll('a')].find((a) => a.textContent?.includes(label)) as HTMLElement

describe('PAR-80 « Mentions et aide »', () => {
  it('opens a legal page over the profile, its address kept', async () => {
    mount(true)
    expect(link('Mentions légales').getAttribute('href')).toBe('/mentions-legales')
    await act(async () => link('Mentions légales').click())
    const panel = document.querySelector('[role="dialog"]')
    expect(panel?.textContent).toContain('Mentions légales')
  })

  it('opens the lexicon’s panel, and leads « Écrire à 1vest » to the help page', async () => {
    mount(true)
    expect(link('Écrire à 1vest').getAttribute('href')).toBe('/aide')
    // D2 v211 PAR-volets 4: « Lexique » says it opens a dialog.
    expect(link('Lexique').getAttribute('aria-haspopup')).toBe('dialog')
    expect(link('Écrire à 1vest').hasAttribute('aria-haspopup')).toBe(false)
    await act(async () => link('Lexique').click())
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('Rétrocession')
  })

  it('offers no « Lexique » without a lexicon', () => {
    mount(false)
    expect(link('Lexique')).toBeUndefined()
  })
})
