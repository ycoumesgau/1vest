// @vitest-environment happy-dom
// PageHead's overline (D1 v257 `PositionInstit`): a line between the back link and the title on a
// desktop head, naming what the title belongs to; on the phone it heads the content (v260).

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PageHead, PortalShell } from './shell'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

vi.mock('next/navigation', () => ({
  usePathname: () => '/engagements/a/b',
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

function render(px: number, overline?: string) {
  act(() => {
    ;(window as unknown as HappyWindow).happyDOM.setViewport({ width: px, height: 800 })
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
        tabs={[{ href: '/engagements', label: 'Engagements', icon: 'document' }]}
        account={<span id="cloche" />}
        name="Hugues Montclar"
        footer={null}
        locale="fr"
      >
        <PageHead
          title="1vest Direct Lending VIII"
          back={{ href: '/engagements', label: 'Engagements' }}
          overline={overline}
        />
      </PortalShell>,
    ),
  )
}

const titles = () =>
  [...(document.querySelector('.iv-webshell__titles')?.children ?? [])].map(
    (el) => `${el.tagName.toLowerCase()}: ${el.textContent}`,
  )

describe('PageHead’s overline', () => {
  it('goes between the back link and the title on a desktop head', () => {
    render(1280, 'SC Montclar Patrimoine')
    expect(titles()).toEqual([
      'a: Engagements',
      'p: SC Montclar Patrimoine',
      'h1: 1vest Direct Lending VIII',
    ])
    expect(document.querySelector('.iv-webshell__titles p')?.className).toBe(
      'iv-t-footnote iv-muted',
    )
  })

  it('is absent without one, as every head before it', () => {
    render(1280)
    expect(titles()).toEqual(['a: Engagements', 'h1: 1vest Direct Lending VIII'])
  })

  it('heads the content on the phone, the bar keeping the title alone (D1 v260)', () => {
    render(390, 'SC Montclar Patrimoine')
    const lines = [...document.querySelectorAll('p.iv-t-footnote')].map((p) => p.textContent)
    expect(lines).toEqual(['SC Montclar Patrimoine'])
    const bar = document.querySelector('.iv-navbar')
    expect(bar === null).toBe(false)
    expect(bar?.textContent?.includes('SC Montclar Patrimoine')).toBe(false)
  })
})
