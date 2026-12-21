// D0 v85: what is left rolls up to the menu and the phone tab bar, with AppTabs' levels; the
// bell's count is neutral; the account menu (the ARIA menu button) and the notifications panel
// (a non-modal dialog) at the end of the top bar.
import { act, type ReactNode, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { IconButton } from './app/actions'
import { type NavLink, SideNav, TabBar } from './app/navigation'
import { AccountMenu, type PanelNotification } from './business/account'
import { sideNavMedia } from './helpers'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
let host: HTMLElement

function render(node: ReactNode) {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(node))
}

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})

const q = <T extends Element = HTMLElement>(selector: string) =>
  host.querySelector(selector) as T | null

const items: NavLink[] = [
  { href: '#home', label: 'Accueil', icon: 'home', current: true },
  {
    href: '#portfolio',
    label: 'Portefeuille',
    icon: 'portfolio',
    count: 1,
    level: 'todo',
    said: ', 1 action à faire : 1 souscription à signer',
  },
  { href: '#documents', label: 'Documents', icon: 'folder', count: 2 },
  { href: '#checks', label: 'Contrôles', icon: 'fact-check', count: 3, level: 'block' },
  { href: '#news', label: 'Actualités', icon: 'info', count: 120, level: 'info' },
]

describe('a section’s count in SideNav (D0 v85)', () => {
  it('after the label, coloured by its level, neutral for unread; the number decorative', () => {
    render(<SideNav label="Navigation" groups={[{ items }]} />)
    const counts = [...host.querySelectorAll('.iv-sidenav__count')]
    expect(counts.map((c) => c.className)).toEqual([
      'iv-sidenav__count iv-sidenav__count--todo',
      'iv-sidenav__count',
      'iv-sidenav__count iv-sidenav__count--block',
      'iv-sidenav__count iv-sidenav__count--info',
    ])
    expect(counts.map((c) => c.querySelector('[aria-hidden="true"]')?.textContent)).toEqual([
      '1',
      '2',
      '3',
      '99+',
    ])
    // Said in the link's name: the screen's words, or the client's for each level (D0 v89).
    expect(counts.map((c) => c.querySelector('.iv-sr')?.textContent)).toEqual([
      ', 1 action à faire : 1 souscription à signer',
      ', 2 non lus',
      ', 3 actions urgentes',
      ', 120 informations à lire',
    ])
    expect(counts[0]?.previousElementSibling?.className).toBe('iv-sidenav__label')
  })

  it('the default words, one and many, by space: the client’s, or the back office’s (D0 v89)', () => {
    const levels: NavLink[] = [
      { href: '#a', label: 'A', count: 1, level: 'block' },
      { href: '#b', label: 'B', count: 1, level: 'todo' },
      { href: '#c', label: 'C', count: 1, level: 'info' },
      { href: '#d', label: 'D', count: 1 },
      { href: '#e', label: 'E', count: 2, level: 'todo' },
    ]
    const said = () =>
      [...host.querySelectorAll('.iv-sidenav__count .iv-sr')].map((c) => c.textContent)
    render(<SideNav label="Navigation" groups={[{ items: levels }]} />)
    expect(said()).toEqual([
      ', 1 action urgente',
      ', 1 action à faire',
      ', 1 information à lire',
      ', 1 non lu',
      ', 2 actions à faire',
    ])
    act(() => root?.unmount())
    render(<SideNav label="Navigation" space="office" groups={[{ items: levels }]} />)
    expect(said()).toEqual([
      ', 1 bloquant',
      ', 1 à regarder',
      ', 1 information',
      ', 1 non lu',
      ', 2 à regarder',
    ])
  })

  it('by parts: their sum, the colour of the most critical, each said (D0 v85, v89)', () => {
    const parts: NavLink[] = [
      { href: '#a', label: 'A', parts: { block: 1, todo: 2, unread: 1 } },
      { href: '#b', label: 'B', parts: { info: 1, unread: 2 } },
    ]
    render(<SideNav label="Navigation" groups={[{ items: parts }]} />)
    const counts = [...host.querySelectorAll('.iv-sidenav__count')]
    expect(
      counts.map((c) => [
        c.className,
        c.querySelector('[aria-hidden="true"]')?.textContent,
        c.querySelector('.iv-sr')?.textContent,
      ]),
    ).toEqual([
      [
        'iv-sidenav__count iv-sidenav__count--block',
        '4',
        ', 3 actions : 1 urgente, 2 à faire, 1 non lu',
      ],
      ['iv-sidenav__count iv-sidenav__count--info', '3', ', 1 information à lire, 2 non lus'],
    ])
    act(() => root?.unmount())
    render(<SideNav label="Navigation" space="office" groups={[{ items: parts }]} />)
    expect(q('.iv-sidenav__count .iv-sr')?.textContent).toBe(
      ', 3 points : 1 bloquant, 2 à regarder, 1 non lu',
    )
  })

  it('nothing once nothing is left: zero, a negative or not a number', () => {
    render(
      <SideNav
        label="Navigation"
        groups={[
          {
            items: [
              { href: '#a', label: 'A', count: 0, level: 'block' },
              { href: '#b', label: 'B', count: -2 },
              { href: '#c', label: 'C', count: Number.NaN, level: 'todo' },
            ],
          },
        ]}
      />,
    )
    expect(host.querySelectorAll('.iv-sidenav__count').length).toBe(0)
  })

  it('folded, the same markup: the sheet makes it a dot on the icon, the number still said', () => {
    render(<SideNav label="Navigation" collapsed onToggle={() => undefined} groups={[{ items }]} />)
    expect(q('.iv-sidenav')?.classList.contains('iv-sidenav--collapsed')).toBe(true)
    expect(host.querySelectorAll('.iv-sidenav__count .iv-sr').length).toBe(4)
  })

  it('in English', () => {
    render(<SideNav label="Navigation" groups={[{ items: items.slice(2) }]} locale="en" />)
    expect(
      [...host.querySelectorAll('.iv-sidenav__count .iv-sr')].map((c) => c.textContent),
    ).toEqual([', 2 unread', ', 3 urgent actions', ', 120 items to read'])
  })
})

describe('TabBar’s badge (D0 v85)', () => {
  it('always with a level, the section’s number and colour; « 99+ » at most', () => {
    render(<TabBar label="Navigation" items={items.slice(1, 5)} />)
    const badges = [...host.querySelectorAll('.iv-tabbar__badge')]
    expect(badges.map((b) => [b.className, b.textContent])).toEqual([
      ['iv-tabbar__badge iv-tabbar__badge--todo', '1'],
      ['iv-tabbar__badge iv-tabbar__badge--neutral', '2'],
      ['iv-tabbar__badge iv-tabbar__badge--block', '3'],
      ['iv-tabbar__badge iv-tabbar__badge--info', '99+'],
    ])
    expect(host.querySelectorAll('.iv-tabbar .iv-sr')[0]?.textContent).toBe(
      ', 1 action à faire : 1 souscription à signer',
    )
  })

  it('the dot takes its level; none at zero, a negative or not a number', () => {
    render(
      <TabBar
        label="Navigation"
        items={[
          { href: '#a', label: 'A', dot: true, level: 'todo' },
          { href: '#b', label: 'B', dot: true },
          { href: '#c', label: 'C', count: 0 },
          { href: '#d', label: 'D', count: -2 },
          { href: '#e', label: 'E', count: Number.NaN, level: 'block' },
        ]}
      />,
    )
    expect([...host.querySelectorAll('.iv-tabbar__badge')].map((b) => b.className)).toEqual([
      'iv-tabbar__badge iv-tabbar__badge--dot iv-tabbar__badge--todo',
      'iv-tabbar__badge iv-tabbar__badge--dot iv-tabbar__badge--neutral',
    ])
  })
})

describe('IconButton’s badge (D0 v85)', () => {
  it('neutral, inside the button, « 99+ » at most, none at zero', () => {
    render(
      <>
        <IconButton icon="notifications" label="Notifications, 2 non lues" badge={2} />
        <IconButton icon="notifications" label="Notifications" badge={0} />
        <IconButton icon="notifications" label="Notifications, 120 non lues" badge={120} />
      </>,
    )
    const buttons = [...host.querySelectorAll('button')]
    expect(buttons.map((b) => b.querySelector('.iv-iconbtn__badge')?.className ?? null)).toEqual([
      'iv-iconbtn__badge iv-iconbtn__badge--neutral',
      null,
      'iv-iconbtn__badge iv-iconbtn__badge--neutral',
    ])
    expect(buttons[2]?.querySelector('.iv-iconbtn__badge')?.textContent).toBe('99+')
    expect(host.querySelector('.iv-iconbtn-wrap')).toBe(null)
  })

  it('the red count stays for an urgent action, beside the button', () => {
    render(<IconButton icon="warning" label="Alertes, 3" badge={3} badgeTone="danger" />)
    expect(q('.iv-iconbtn-wrap > .iv-iconbtn__badge')?.className).toBe('iv-iconbtn__badge')
  })
})

const notes: PanelNotification[] = [
  { id: 'a', href: '#a', text: 'Votre souscription est prête à signer', when: 'Aujourd’hui' },
  { id: 'b', href: '#b', text: 'Un document est disponible', when: 'Hier' },
  { id: 'c', href: '#c', text: 'Votre virement est reçu', when: 'Le 26/11/2026', read: true },
]

/** A screen that marks all read when asked. */
function Reading() {
  const [all, setAll] = useState(notes)
  return (
    <Menu
      notifications={all}
      onMarkAllRead={() => setAll(all.map((n) => ({ ...n, read: true })))}
    />
  )
}

function Menu({
  notifications = notes,
  onMarkAllRead,
  unreadCount,
  allHref,
  locale,
}: {
  notifications?: PanelNotification[]
  onMarkAllRead?: () => void
  unreadCount?: number
  allHref?: string
  locale?: 'en'
}) {
  return (
    <>
      <div className="iv-webshell__end">
        <AccountMenu
          name="Camille Vasseur"
          place="Espace investisseur"
          entries={[
            { label: 'Profil', icon: 'person', href: '#profil' },
            { label: 'Sécurité et préférences', icon: 'shield-check', href: '#securite' },
            'separator',
            { label: 'Changer de profil', icon: 'swap', href: '#p', hint: 'Démonstration' },
            'separator',
            { label: 'Se déconnecter', icon: 'logout', href: '#sortie' },
          ]}
          notifications={notifications}
          notificationsHref="#notifications"
          allHref={allHref}
          onMarkAllRead={onMarkAllRead}
          unreadCount={unreadCount}
          locale={locale}
        />
      </div>
      <button type="button" className="outside">
        {'Ailleurs'}
      </button>
    </>
  )
}

const bell = () => q<HTMLButtonElement>('.iv-webshell__end > .iv-iconbtn') as HTMLButtonElement
const account = () => q<HTMLButtonElement>('.iv-accountbtn') as HTMLButtonElement
const entries = () => [...host.querySelectorAll<HTMLElement>('.iv-accountmenu [role="menuitem"]')]
const key = (target: Element, name: string) => {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })
  act(() => {
    target.dispatchEvent(event)
  })
  return event
}

describe('AccountMenu (D0 v85)', () => {
  it('ends the panel with « Voir toutes les notifications » when given its page (D3 v238)', () => {
    render(<Menu allHref="/notifications" />)
    act(() => bell().click())
    const foot = q('.iv-notifpanel__foot a')
    expect([foot?.textContent, foot?.getAttribute('href')]).toEqual([
      'Voir toutes les notifications',
      '/notifications',
    ])
    act(() => bell().click())
    render(<Menu />)
    act(() => bell().click())
    expect(q('.iv-notifpanel__foot')).toBe(null)
  })
  it('the bell and the initials are children of the bar’s end; the bell’s count neutral', () => {
    render(<Menu />)
    expect([...(q('.iv-webshell__end')?.children ?? [])].map((c) => c.className)).toEqual([
      'iv-iconbtn',
      'iv-accountbtn',
    ])
    expect(bell().getAttribute('aria-label')).toBe('Notifications, 2 non lues')
    expect(bell().getAttribute('aria-haspopup')).toBe('dialog')
    expect(bell().querySelector('.iv-iconbtn__badge--neutral')?.textContent).toBe('2')
    // Named by its content, the initials hidden: a name that holds what is seen (WCAG 2.5.3).
    expect(account().hasAttribute('aria-label')).toBe(false)
    expect(account().querySelector('.iv-sr')?.textContent).toBe('Compte de Camille Vasseur')
    expect(account().getAttribute('aria-haspopup')).toBe('menu')
    expect(account().getAttribute('aria-expanded')).toBe('false')
    expect(account().querySelector('.iv-avatar.iv-avatar--sm')?.getAttribute('aria-hidden')).toBe(
      'true',
    )
  })

  it('all read: the bell says « Notifications » and has no count', () => {
    render(<Menu notifications={notes.map((n) => ({ ...n, read: true }))} />)
    expect(bell().getAttribute('aria-label')).toBe('Notifications')
    expect(bell().querySelector('.iv-iconbtn__badge')).toBe(null)
  })

  it('an entry chosen: what it does is done, and the menu closes', () => {
    const chosen = vi.fn()
    render(
      <div className="iv-webshell__end">
        <AccountMenu
          name="Camille Vasseur"
          place="Espace investisseur"
          entries={[{ label: 'Changer de profil', icon: 'swap', href: '#p', onSelect: chosen }]}
          notifications={notes}
          notificationsHref="#notifications"
        />
      </div>,
    )
    act(() => account().click())
    act(() => q<HTMLAnchorElement>('[role="menuitem"]')?.click())
    expect(chosen).toHaveBeenCalledTimes(1)
    expect(q('.iv-accountmenu')).toBe(null)
  })

  it('from a field elsewhere, Escape closes the panel and leaves the focus; an Escape the field used is its own', () => {
    render(
      <>
        <Menu />
        <input className="search" />
      </>,
    )
    act(() => bell().click())
    const search = q<HTMLInputElement>('input.search') as HTMLInputElement
    act(() => search.focus())
    search.addEventListener('keydown', (event) => event.preventDefault(), { once: true })
    act(() => {
      search.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      )
    })
    expect(q('.iv-notifpanel') === null).toBe(false)
    act(() => {
      search.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      )
    })
    expect(q('.iv-notifpanel')).toBe(null)
    expect(document.activeElement === search).toBe(true)
  })

  it('« Tout marquer comme lu »: the button leaves with the unread ones, the focus goes to the title', () => {
    render(<Reading />)
    act(() => bell().click())
    // A keyboard press: the focus is on the button when it leaves.
    const mark = q<HTMLButtonElement>('.iv-notifpanel__head button')
    act(() => mark?.focus())
    expect(document.activeElement === mark).toBe(true)
    act(() => mark?.click())
    expect(q('.iv-notifpanel__head button')).toBe(null)
    expect(document.activeElement === q('.iv-notifpanel h2')).toBe(true)
  })

  it('under 840 px: the bell is a link to the notifications screen, the account button leaves the bar', () => {
    const real = window.matchMedia
    window.matchMedia = ((query: string) => ({
      matches: query === sideNavMedia.drawer,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia
    try {
      render(<Menu />)
      const link = q<HTMLAnchorElement>('.iv-webshell__end > a.iv-iconbtn')
      expect(link?.getAttribute('href')).toBe('#notifications')
      expect(link?.getAttribute('aria-label')).toBe('Notifications, 2 non lues')
      expect(link?.querySelector('.iv-iconbtn__badge--neutral')?.textContent).toBe('2')
      expect(q('.iv-accountbtn')).toBe(null)
      expect(q('.iv-webshell__end > button')).toBe(null)
    } finally {
      window.matchMedia = real
    }
  })

  it('without notifications: no bell, the account button alone, its menu opens (#688)', () => {
    render(
      <div className="iv-webshell__end">
        <AccountMenu name="Camille Vasseur" place="Espace investisseur" entries={[]} />
      </div>,
    )
    expect([...(q('.iv-webshell__end')?.children ?? [])].map((c) => c.className)).toEqual([
      'iv-accountbtn',
    ])
    expect(q('.iv-iconbtn') === null).toBe(true)
  })

  it('without notifications, under 840 px: the account button stays and opens its menu (#688)', () => {
    const real = window.matchMedia
    window.matchMedia = ((query: string) => ({
      matches: query === sideNavMedia.drawer,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia
    try {
      render(
        <div className="iv-webshell__end">
          <AccountMenu
            name="Camille Vasseur"
            place="Espace investisseur"
            entries={[{ label: 'Se déconnecter', icon: 'logout', href: '#out' }]}
          />
        </div>,
      )
      expect(q('.iv-iconbtn') === null).toBe(true)
      act(() => account().click())
      expect(q('.iv-accountmenu') !== null).toBe(true)
    } finally {
      window.matchMedia = real
    }
  })

  it('without notifications, an open menu stays open when the width narrows to a drawer (#688)', () => {
    const real = window.matchMedia
    let narrow = false
    const listeners = new Set<() => void>()
    window.matchMedia = ((query: string) => ({
      get matches() {
        return narrow && query === sideNavMedia.drawer
      },
      media: query,
      addEventListener: (_: string, f: () => void) => listeners.add(f),
      removeEventListener: (_: string, f: () => void) => listeners.delete(f),
    })) as unknown as typeof window.matchMedia
    try {
      render(
        <div className="iv-webshell__end">
          <AccountMenu
            name="Camille Vasseur"
            place="Espace investisseur"
            entries={[{ label: 'Se déconnecter', icon: 'logout', href: '#out' }]}
          />
        </div>,
      )
      act(() => account().click())
      act(() => {
        narrow = true
        for (const f of listeners) f()
      })
      expect(q('.iv-accountmenu') !== null).toBe(true)
    } finally {
      window.matchMedia = real
    }
  })

  it('over 99 unread: « 99+ » on the badge, « plus de 99 » in the name', () => {
    const many = Array.from({ length: 120 }, (_, i) => ({
      ...(notes[0] as PanelNotification),
      id: `n${i}`,
      read: false,
    }))
    render(<Menu notifications={many} />)
    expect(bell().querySelector('.iv-iconbtn__badge')?.textContent).toBe('99+')
    expect(bell().getAttribute('aria-label')).toBe('Notifications, plus de 99 non lues')
  })

  it('the server’s count when given: the panel shows the latest only', () => {
    render(<Menu unreadCount={42} />)
    expect(bell().querySelector('.iv-iconbtn__badge')?.textContent).toBe('42')
    expect(bell().getAttribute('aria-label')).toBe('Notifications, 42 non lues')
  })

  it('the initials open the menu on its first entry: the name, the place, links', () => {
    render(<Menu />)
    // Closed, the menu is not in the page: nothing to point at.
    expect([account().hasAttribute('aria-controls'), bell().hasAttribute('aria-controls')]).toEqual(
      [false, false],
    )
    act(() => account().click())
    expect(account().getAttribute('aria-expanded')).toBe('true')
    const menu = q('.iv-accountmenu')
    expect(account().getAttribute('aria-controls')).toBe(menu?.id)
    expect(menu?.querySelector('.iv-accountmenu__who')?.textContent).toBe(
      'Camille VasseurEspace investisseur',
    )
    expect(menu?.querySelector('ul.iv-menu[role="menu"]')?.getAttribute('aria-label')).toBe(
      'Compte',
    )
    expect(entries().map((e) => [e.tagName, e.getAttribute('href')])).toEqual([
      ['A', '#profil'],
      ['A', '#securite'],
      ['A', '#p'],
      ['A', '#sortie'],
    ])
    expect(entries()[2]?.querySelector('.iv-menu__text small')?.textContent).toBe('Démonstration')
    expect(host.querySelectorAll('.iv-accountmenu [role="separator"]').length).toBe(2)
    expect(document.activeElement === entries()[0]).toBe(true)
  })

  it('Down opens on the first entry, Up on the last; the arrows move and go round', () => {
    render(<Menu />)
    key(account(), 'ArrowUp')
    expect(document.activeElement === entries()[3]).toBe(true)
    key(entries()[3] as HTMLElement, 'ArrowDown')
    expect(document.activeElement === entries()[0]).toBe(true)
    key(entries()[0] as HTMLElement, 'ArrowUp')
    expect(document.activeElement === entries()[3]).toBe(true)
    key(entries()[3] as HTMLElement, 'Home')
    expect(document.activeElement === entries()[0]).toBe(true)
    key(entries()[0] as HTMLElement, 'End')
    expect(document.activeElement === entries()[3]).toBe(true)
    act(() => account().click())
    act(() => account().click())
    key(account(), 'ArrowDown')
    expect(document.activeElement === entries()[0]).toBe(true)
  })

  it('Escape closes the menu and gives the focus back, held back; Tab closes it', () => {
    render(<Menu />)
    act(() => account().click())
    const pressed = key(entries()[1] as HTMLElement, 'Escape')
    expect(pressed.defaultPrevented).toBe(true)
    expect(q('.iv-accountmenu')).toBe(null)
    expect(document.activeElement === account()).toBe(true)
    act(() => account().click())
    key(entries()[0] as HTMLElement, 'Tab')
    expect(q('.iv-accountmenu')).toBe(null)
  })

  it('a press outside closes; a press inside does not', () => {
    render(<Menu />)
    act(() => account().click())
    act(() => {
      entries()[0]?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    })
    expect(q('.iv-accountmenu') !== null).toBe(true)
    act(() => {
      q('button.outside')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    })
    expect(q('.iv-accountmenu')).toBe(null)
  })

  it('the bell opens the panel on its title: unread first, marked; read ones plain', () => {
    render(<Menu onMarkAllRead={() => undefined} />)
    act(() => bell().click())
    const panel = q('.iv-notifpanel')
    expect(panel?.getAttribute('role')).toBe('dialog')
    expect(panel?.getAttribute('aria-modal')).toBe(null)
    expect(bell().getAttribute('aria-expanded')).toBe('true')
    expect(bell().getAttribute('aria-controls')).toBe(panel?.id)
    const title = panel?.querySelector('h2')
    expect(panel?.getAttribute('aria-labelledby')).toBe(title?.id)
    expect(document.activeElement === title).toBe(true)
    expect(
      [...(panel?.querySelectorAll('.iv-notifpanel__group, a.iv-notif') ?? [])].map((e) =>
        e.tagName === 'P' ? e.textContent : e.className,
      ),
    ).toEqual(['Non lues', 'iv-notif', 'iv-notif', 'Déjà lues', 'iv-notif iv-notif--read'])
    const rows = [...(panel?.querySelectorAll('a.iv-notif') ?? [])]
    expect(rows.map((r) => r.querySelector('.iv-notif__dot') !== null)).toEqual([true, true, false])
    expect(rows.map((r) => r.querySelector('.iv-i:not(.iv-illu *)') !== null)).toEqual([
      false,
      false,
      false,
    ])
    expect(rows[0]?.querySelector('.iv-sr')?.textContent).toBe('Non lue. ')
    // Opening the panel marks nothing read.
    expect(bell().getAttribute('aria-label')).toBe('Notifications, 2 non lues')
  })

  it('Escape or a press outside closes the panel and gives the focus back to the bell', () => {
    render(<Menu />)
    act(() => bell().click())
    key(q('.iv-notifpanel h2') as HTMLElement, 'Escape')
    expect(q('.iv-notifpanel')).toBe(null)
    expect(document.activeElement === bell()).toBe(true)
    act(() => bell().click())
    act(() => {
      q('button.outside')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    })
    expect(q('.iv-notifpanel')).toBe(null)
    expect(document.activeElement === bell()).toBe(true)
  })

  it('opening one closes the other', () => {
    render(<Menu />)
    act(() => bell().click())
    act(() => account().click())
    expect([q('.iv-notifpanel'), q('.iv-accountmenu') !== null]).toEqual([null, true])
    act(() => bell().click())
    expect([q('.iv-accountmenu'), q('.iv-notifpanel') !== null]).toEqual([null, true])
  })

  it('« Tout marquer comme lu » while something is unread; « Aucune notification » when empty', () => {
    const all = vi.fn()
    render(<Menu onMarkAllRead={all} />)
    act(() => bell().click())
    act(() => (q('.iv-notifpanel__head button') as HTMLButtonElement).click())
    expect(all).toHaveBeenCalledTimes(1)
    act(() => root?.unmount())
    render(<Menu notifications={[]} onMarkAllRead={all} />)
    act(() => bell().click())
    expect(q('.iv-notifpanel__head button')).toBe(null)
    expect(q('.iv-notifpanel__empty')?.textContent).toBe('Aucune notification pour l’instant.')
  })

  it('in English', () => {
    render(<Menu locale="en" />)
    expect([
      bell().getAttribute('aria-label'),
      account().querySelector('.iv-sr')?.textContent,
    ]).toEqual(['Notifications, 2 unread', 'Camille Vasseur’s account'])
    act(() => bell().click())
    expect(q('.iv-notifpanel__group')?.textContent).toBe('Unread')
  })
})
