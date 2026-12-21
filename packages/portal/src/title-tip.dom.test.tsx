// @vitest-environment happy-dom
// The page's (i) after the shell's title (D0 v158, D2 v210 PAR-20: « Clients (i) »): closed, beside
// the title, and gone with the page that set it.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PortalShell } from './shell'
import { PageTitleTip } from './title'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

vi.mock('next/navigation', () => ({
  usePathname: () => '/clients',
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

function render(tip: boolean) {
  act(() => {
    ;(window as unknown as HappyWindow).happyDOM.setViewport({ width: 1280, height: 800 })
  })
  if (!root) {
    document.body.innerHTML = '<div></div>'
    root = createRoot(document.body.firstElementChild as HTMLElement)
  }
  act(() =>
    root?.render(
      <PortalShell
        audience="partner"
        groups={[{ items: [{ href: '/clients', label: 'Clients', icon: 'person' }] }]}
        accountGroup={{ title: 'Compte', items: [] }}
        titles={{ '/clients': 'Clients' }}
        heads={{}}
        account={<span />}
        name="Julien Abadie"
        footer={null}
        locale="fr"
      >
        {tip && (
          <PageTitleTip
            label="À propos du nombre de clients"
            text="Un client est une personne que le cabinet suit."
          />
        )}
      </PortalShell>,
    ),
  )
}

describe("the page's (i) after the title", () => {
  it('follows the title, closed, and leaves with the page', () => {
    render(true)
    const h1 = document.querySelector('.iv-webshell__titles h1')
    expect(h1?.firstChild?.textContent).toBe('Clients')
    const button = h1?.querySelector('.iv-infotip__btn')
    expect(button?.getAttribute('aria-label')).toBe('À propos du nombre de clients')
    expect(button?.getAttribute('aria-expanded')).toBe('false')
    render(false)
    expect(document.querySelector('.iv-webshell__titles h1')?.querySelector('.iv-infotip')).toBe(
      null,
    )
  })
})
