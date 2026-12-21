// @vitest-environment happy-dom
// The back office's phone shell (D3 v111) as the portals' shell draws it: the bar names the
// application, the search button opens the drawer, whose « Compte » is headed by the person and
// says « Démonstration » under « Changer de profil ». The other portals keep their shell.

import type { NavLink } from '@1vest/ui'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PortalShell, type ShellHead, SWITCH_HREF } from './shell'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

vi.mock('next/navigation', () => ({
  usePathname: () => '/souscriptions/1',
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

function render(
  audience: 'backoffice' | 'partner' | 'investor',
  px: number,
  more: { heads?: Record<string, ShellHead>; tabs?: NavLink[] } = {},
) {
  act(() => {
    ;(window as unknown as HappyWindow).happyDOM.setViewport({ width: px, height: 800 })
  })
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  act(() =>
    root?.render(
      <PortalShell
        audience={audience}
        groups={[{ items: [{ href: '/souscriptions', label: 'Souscriptions', icon: 'document' }] }]}
        accountGroup={{
          title: 'Compte',
          items: [
            { href: '/profil', label: 'Profil', icon: 'person' },
            {
              href: SWITCH_HREF,
              label: 'Changer de profil',
              icon: 'swap',
              hint: 'Démonstration',
            },
          ],
        }}
        titles={{ '/souscriptions': 'Souscriptions' }}
        heads={more.heads ?? {}}
        tabs={more.tabs}
        account={<span id="cloche" />}
        name="Sarah Benali"
        place="Middle office"
        firm={audience === 'partner' ? { name: 'Ardéval Patrimoine' } : undefined}
        footer={null}
        locale="fr"
      >
        <p>{'Contenu'}</p>
      </PortalShell>,
    ),
  )
}

const q = (selector: string) => document.querySelector<HTMLElement>(selector)

describe('the back office under 600 px (D3 v111)', () => {
  it('names the application above the entries; the bar holds the title', () => {
    render('backoffice', 390)
    expect(q('.iv-webshell__top .iv-cobrand__app')).toBe(null)
    expect(q('.iv-webshell__top h1')?.textContent).toBe('Souscriptions')
  })

  it('opens the drawer on its search field, under « Compte » the person, then the entries', () => {
    render('backoffice', 390)
    act(() => q('.iv-webshell__searchbtn')?.click())
    expect(document.activeElement === q('.iv-sidenav__search input')).toBe(true)
    const who = q('.iv-sidenav__who')
    expect(who?.querySelector('b')?.textContent).toBe('Sarah Benali')
    expect(who?.querySelector('small')?.textContent).toBe('Middle office')
    // The person sits under the group's title, before its first entry.
    expect(who?.previousElementSibling?.classList.contains('iv-sidenav__group')).toBe(true)
    expect(who?.nextElementSibling?.getAttribute('href')).toBe('/profil')
    expect(q(`a[href="${SWITCH_HREF}"] .iv-sidenav__label small`)?.textContent).toBe(
      'Démonstration',
    )
  })

  it('at desk width: the title in the bar, no search button, no person', () => {
    render('backoffice', 1280)
    expect(q('.iv-webshell__top h1')?.textContent).toBe('Souscriptions')
    expect(q('.iv-webshell__brand')).toBe(null)
    expect(q('.iv-webshell__searchbtn')).toBe(null)
    expect(q('.iv-sidenav__who')).toBe(null)
  })
})

describe('the investor space under 600 px, with no bar, keeps its own', () => {
  it('neither the brand of the back office, nor its search button, nor the person', () => {
    render('investor', 390)
    expect(q('.iv-webshell__brand')).toBe(null)
    expect(q('.iv-webshell__searchbtn')).toBe(null)
    expect(q('.iv-sidenav__who')).toBe(null)
  })
})

describe('the partner space under 600 px keeps its own bar', () => {
  it('neither the brand of the back office, nor its search button, nor the person', () => {
    render('partner', 390)
    expect(q('.iv-webshell__brand')).toBe(null)
    expect(q('.iv-webshell__searchbtn')).toBe(null)
    expect(q('.iv-sidenav__who')).toBe(null)
  })
})

describe('the investor space under 600 px, with its tabs', () => {
  // D1 v228 `MMiseAJour`: the phone's bar takes the shorter title its frame draws, the desk the long one.
  const heads = {
    '/souscriptions/*': {
      title: 'Mise à jour de vos informations',
      phone: 'Mise à jour',
      back: { href: '/souscriptions', label: 'Souscriptions' },
    },
  }
  const tabs = [{ href: '/souscriptions', label: 'Souscriptions', icon: 'document' as const }]
  it('titles the bar with the page head’s phone title', () => {
    render('investor', 390, { heads, tabs })
    expect(q('.iv-navbar__title')?.textContent).toBe('Mise à jour')
  })
})

describe('a page head’s back on the investor’s phone bar', () => {
  const tabs = [{ href: '/souscriptions', label: 'Souscriptions', icon: 'document' as const }]
  const lead = () => q('.iv-navbar a.iv-iconbtn')?.outerHTML
  it('a back without `close` draws the back link as before', () => {
    render('investor', 390, {
      heads: {
        '/souscriptions/*': {
          title: 'X',
          back: { href: '/souscriptions', label: 'Souscriptions' },
        },
      },
      tabs,
    })
    expect(lead()).toBe(
      '<a class="iv-iconbtn" href="/souscriptions"><span class="iv-i iv-i--dir" style="--i: var(--iv-icon-chevron-left);" aria-hidden="true"></span><span class="iv-sr">Revenir à «&nbsp;Souscriptions&nbsp;»</span></a>',
    )
  })

  it('with `close`, the close button « Fermer » to the same address (D1 v236 `MCalendrierAgenda`)', () => {
    render('investor', 390, {
      heads: {
        '/souscriptions/*': {
          title: 'X',
          back: { href: '/souscriptions', label: 'Souscriptions', close: true },
        },
      },
      tabs,
    })
    const link = q('.iv-navbar a.iv-iconbtn')
    expect(link?.getAttribute('href')).toBe('/souscriptions')
    expect(link?.getAttribute('aria-label')).toBe('Fermer')
    expect(link?.querySelector('.iv-i')?.getAttribute('style')?.includes('--iv-icon-close')).toBe(
      true,
    )
    expect(link?.textContent?.includes('Souscriptions')).toBe(false)
  })

  it('with `reduce`, the icon « Réduire la vidéo » to the same address (D1 v239 `MAssistantVideo`)', () => {
    render('investor', 390, {
      heads: {
        '/souscriptions/*': {
          title: 'X',
          back: { href: '/souscriptions', label: 'Souscriptions', reduce: 'Réduire la vidéo' },
        },
      },
      tabs,
    })
    const link = q('.iv-navbar a.iv-iconbtn')
    expect(link?.getAttribute('href')).toBe('/souscriptions')
    expect(link?.getAttribute('aria-label')).toBe('Réduire la vidéo')
    expect(
      link?.querySelector('.iv-i')?.getAttribute('style')?.includes('--iv-icon-fullscreen-exit'),
    ).toBe(true)
    // Full screen: no tab bar.
    expect(q('.iv-tabbar')).toBeNull()
  })
})
