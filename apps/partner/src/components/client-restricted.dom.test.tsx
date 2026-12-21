// @vitest-environment happy-dom
// D2 v197 PAR-avant-clic 1 a (#897): a restricted client's banner says why « Nouvelle
// souscription » is disabled, since when, and how out.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ClientRestricted, RESTRICTED_ID } from './client-restricted'

const show = (node: React.ReactElement) => {
  const box = document.createElement('div')
  box.innerHTML = renderToStaticMarkup(node)
  return box
}

describe('ClientRestricted (#897)', () => {
  it('says since when, and offers « Aider à mettre à jour » for a person', () => {
    const el = show(
      <ClientRestricted
        restrictedAt="2026-11-25T10:15:00.000Z"
        helpHref="/clients/h/remplir/identite"
        locale="fr"
      />,
    )
    expect(el.querySelector(`#${RESTRICTED_ID}`) !== null).toBe(true)
    expect(el.textContent?.includes('Nouvelles opérations restreintes')).toBe(true)
    expect(
      el.textContent?.includes('Par la conformité de 1vest le 25/11/2026 ; revue à venir.'),
    ).toBe(true)
    expect(el.querySelector('a')?.getAttribute('href')).toBe('/clients/h/remplir/identite')
  })

  it('offers no way out from here for a company’s file', () => {
    const el = show(<ClientRestricted restrictedAt={null} helpHref={null} locale="fr" />)
    expect(el.querySelector('a')).toBe(null)
    expect(el.textContent?.includes('redevient possible')).toBe(true)
  })
})
