// INV-104 in a DOM (happy-dom): each row a link to its public page, opened in a panel in place
// (D1 v219 `InformationsLegales`).

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { LegalPages } from './legal'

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

const PAGES = [
  {
    href: '/mentions-legales',
    icon: 'gavel' as const,
    title: 'Mentions légales',
    meta: 'L’éditeur',
    body: 'Texte des mentions.',
  },
  {
    href: '/accessibilite',
    icon: 'visibility' as const,
    title: 'Accessibilité',
    meta: 'Le niveau',
    body: 'Texte de l’accessibilité.',
  },
]

describe('INV-104 « Informations légales »', () => {
  it('links each row to its page, and opens it in a panel without leaving', async () => {
    document.body.innerHTML = '<div></div>'
    root = createRoot(document.body.lastElementChild as HTMLElement)
    act(() => root?.render(<LegalPages pages={PAGES} locale="fr" />))
    const links = [...document.querySelectorAll('a')]
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/mentions-legales',
      '/accessibilite',
    ])
    expect(document.body.textContent?.includes('Texte de l’accessibilité.')).toBe(false)
    const click = new MouseEvent('click', { bubbles: true, cancelable: true })
    await act(async () => {
      links[1]?.dispatchEvent(click)
    })
    expect(click.defaultPrevented).toBe(true)
    const panel = document.querySelector('[role=dialog]')
    expect(panel?.textContent?.includes('Accessibilité')).toBe(true)
    expect(panel?.textContent?.includes('Texte de l’accessibilité.')).toBe(true)
    expect(panel?.textContent?.includes('Texte des mentions.')).toBe(false)
  })
})
