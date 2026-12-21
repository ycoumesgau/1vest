// @vitest-environment happy-dom
// The institutional mode's perimeter in the side menu (D1 v261 `Navigation`): what the portal is
// given as `scope` goes under the logo, before the entries; without one, no scope at all.

import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PortalShell } from './shell'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

vi.mock('next/navigation', () => ({
  usePathname: () => '/engagements',
  useRouter: () => ({ push() {}, replace() {}, back() {}, refresh() {} }),
  useSearchParams: () => new URLSearchParams(),
}))

type HappyWindow = {
  happyDOM: { setViewport(viewport: { width: number; height: number }): void }
}

let root: Root | undefined

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})

function render(scope?: ReactNode) {
  act(() => {
    ;(window as unknown as HappyWindow).happyDOM.setViewport({ width: 1280, height: 800 })
  })
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  act(() =>
    root?.render(
      <PortalShell
        audience="investor"
        groups={[{ items: [{ href: '/engagements', label: 'Engagements', icon: 'document' }] }]}
        accountGroup={{ title: 'Compte', items: [] }}
        titles={{ '/engagements': 'Engagements' }}
        heads={{}}
        account={null}
        name="Delphine Arnaud-Sarrazin"
        scope={scope}
        footer={null}
        locale="fr"
      >
        {null}
      </PortalShell>,
    ),
  )
}

describe('the side menu’s perimeter', () => {
  it('holds the scope it is given, before the entries', () => {
    render(<span id="perimetre">Ormelune Investissements</span>)
    const nav = document.querySelector('.iv-sidenav')
    const scope = nav?.querySelector('.iv-sidenav__scope #perimetre')
    expect(scope?.textContent).toBe('Ormelune Investissements')
    const link = nav?.querySelector('a[href="/engagements"]')
    expect(
      Boolean(
        scope && link && scope.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true)
  })

  it('draws no scope without one', () => {
    render()
    expect(document.querySelector('.iv-sidenav__scope')).toBe(null)
  })
})
