// INV-103 in a DOM (happy-dom): the devices signed out, the notifications' boxes and the
// settings, each saved by `core` at once and put back when it refuses (D1 v219, v224).

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))
const { Devices, Notifications, Settings } = await import('./security')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  refresh.mockClear()
})
const mount = (node: React.ReactNode) => {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}
const text = () => document.body.textContent ?? ''
const settle = async () => {
  for (let i = 0; i < 5; i += 1) await act(async () => undefined)
}
const buttons = (name: string) =>
  [...document.querySelectorAll('button')].filter((b) => b.textContent === name)

const DEVICES = {
  title: 'Appareils connectés',
  this: 'Cet appareil',
  signout: 'Déconnecter',
  signoutLabel: 'Déconnecter {{device}}',
  note: 'Vous ne reconnaissez pas un appareil ?',
  others: 'Déconnecter les autres appareils',
  done: 'Vos autres appareils sont déconnectés.',
  failed: 'L’appareil n’a pas pu être déconnecté.',
  faceId: 'Face ID se règle dans l’application.',
}
const ROWS = [
  {
    id: 'here',
    icon: 'language' as const,
    title: 'Navigateur web, sur cet ordinateur',
    meta: 'Connectée maintenant.',
    current: true,
  },
  {
    id: 'app',
    icon: 'smartphone' as const,
    title: 'Application 1vest, sur iPhone',
    meta: 'Face ID activé.',
    current: false,
  },
  {
    id: 'tab',
    icon: 'language' as const,
    title: 'Navigateur web, sur une tablette',
    meta: 'Dernière connexion.',
    current: false,
  },
]

describe('INV-103 « Appareils connectés »', () => {
  it('signs one device out by its name, then the others, and keeps this one', async () => {
    const signOut = vi.fn(async () => ({ ok: true }))
    const signOutOthers = vi.fn(async () => ({ ok: true }))
    mount(
      <Devices
        rows={ROWS}
        demo={false}
        texts={DEVICES}
        actions={{ signOut, signOutOthers }}
        locale="fr"
      />,
    )
    expect(text().includes('Cet appareil')).toBe(true)
    const tablet = document.querySelector(
      '[aria-label="Déconnecter Navigateur web, sur une tablette"]',
    ) as HTMLButtonElement
    await act(async () => tablet.click())
    await settle()
    expect(signOut).toHaveBeenCalledWith('tab')
    expect(text().includes('sur une tablette')).toBe(false)
    await act(async () => buttons(DEVICES.others)[0]?.click())
    await settle()
    expect(signOutOthers).toHaveBeenCalledTimes(1)
    expect(text().includes('sur iPhone')).toBe(false)
    expect(text().includes('sur cet ordinateur')).toBe(true)
    expect(text().includes('Vos autres appareils sont déconnectés.')).toBe(true)
    // Nothing else to sign out: the button goes.
    expect(buttons(DEVICES.others).length).toBe(0)
  })

  it('keeps the device and says so when core refuses', async () => {
    mount(
      <Devices
        rows={ROWS}
        demo={false}
        texts={DEVICES}
        actions={{
          signOut: async () => ({ ok: false }),
          signOutOthers: async () => ({ ok: false }),
        }}
        locale="fr"
      />,
    )
    await act(async () => buttons('Déconnecter')[0]?.click())
    await settle()
    expect(text().includes('sur iPhone')).toBe(true)
    expect(text().includes('n’a pas pu être déconnecté')).toBe(true)
  })

  it('says a refusal of its role after the click, never « try again » (#897 lot E)', async () => {
    mount(
      <Devices
        rows={ROWS}
        demo={false}
        texts={DEVICES}
        actions={{
          signOut: async () => ({ ok: false, status: 403 }),
          signOutOthers: async () => ({ ok: false, status: 403 }),
        }}
        locale="fr"
      />,
    )
    await act(async () => buttons('Déconnecter')[0]?.click())
    await settle()
    expect(text().includes('Votre profil ne permet pas cette action')).toBe(true)
    expect(text().includes('n’a pas pu être déconnecté')).toBe(false)
  })

  it('offers nothing to sign out on a demo profile (v224)', () => {
    mount(
      <Devices
        rows={ROWS}
        demo
        texts={{
          ...DEVICES,
          note: 'Sur un profil de démonstration, seul l’appareil que vous utilisez s’affiche.',
        }}
        actions={{ signOut: vi.fn(), signOutOthers: vi.fn() }}
        locale="fr"
      />,
    )
    expect(document.querySelectorAll('button').length).toBe(0)
    expect(text().includes('profil de démonstration')).toBe(true)
  })

  it('points to the app for Face ID on the web, and leaves the line out in the app (#602)', () => {
    const devices = (
      <Devices
        rows={ROWS}
        demo={false}
        texts={DEVICES}
        actions={{ signOut: vi.fn(), signOutOthers: vi.fn() }}
        locale="fr"
      />
    )
    mount(devices)
    expect(text().includes(DEVICES.faceId)).toBe(true)
    act(() => root?.unmount())
    const w = window as unknown as { ReactNativeWebView?: { postMessage: () => void } }
    const ua = navigator.userAgent
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: `${ua} OnevestDemoApp/0.1.0`,
    })
    w.ReactNativeWebView = { postMessage: () => {} }
    try {
      mount(devices)
      expect(text().includes(DEVICES.faceId)).toBe(false)
    } finally {
      Object.defineProperty(navigator, 'userAgent', { configurable: true, value: ua })
      delete w.ReactNativeWebView
    }
  })
})

const NOTIF = {
  title: 'Notifications',
  lead: 'La cloche montre toujours tout.',
  caption: 'Notifications envoyées, par catégorie',
  category: 'Catégorie',
  email: 'E-mail',
  push: 'Sur le téléphone',
  emailLabel: '{{category}}, par e-mail',
  pushLabel: '{{category}}, sur le téléphone',
  lockedLabel: '{{channel}}, toujours active',
  foot: 'Jamais un montant.',
  failed: 'Votre choix n’a pas pu être enregistré.',
}
const CATS = [
  {
    category: 'reminders' as const,
    name: 'Rappels',
    body: 'Une action',
    email: false,
    push: true,
    locked: false,
  },
  {
    category: 'security' as const,
    name: 'Sécurité',
    body: 'Toujours actives.',
    email: true,
    push: true,
    locked: true,
  },
]
const boxes = (name: string) =>
  [...document.querySelectorAll('input[type=checkbox]')].filter(
    (b) => (b.getAttribute('aria-label') ?? b.parentElement?.textContent) === name,
  ) as HTMLInputElement[]

describe('INV-103 « Notifications »', () => {
  it('names each box, locks « Sécurité », and saves a box with core’s list', async () => {
    const save = vi.fn(async () => ({
      ok: true as const,
      categories: [
        { category: 'reminders', email: true, push: true },
        { category: 'security', email: true, push: true },
      ],
    }))
    mount(<Notifications rows={CATS} texts={NOTIF} save={save} locale="fr" />)
    // Drawn twice (a table from 600 px, groups below): the same names, the same state.
    expect(boxes('Rappels, par e-mail').length).toBe(2)
    // A list found empty passes `every`: its length first.
    const locked = boxes('Sécurité, par e-mail, toujours active')
    expect(locked.length).toBe(2)
    expect(locked.every((b) => b.disabled && b.checked)).toBe(true)
    await act(async () => boxes('Rappels, par e-mail')[0]?.click())
    await settle()
    expect(save).toHaveBeenCalledWith('reminders', 'email', true)
    expect(boxes('Rappels, par e-mail').filter((b) => b.checked).length).toBe(2)
  })

  it('puts the box back and says so when core refuses', async () => {
    mount(
      <Notifications rows={CATS} texts={NOTIF} save={async () => ({ ok: false })} locale="fr" />,
    )
    await act(async () => boxes('Rappels, sur le téléphone')[0]?.click())
    await settle()
    expect(boxes('Rappels, sur le téléphone').filter((b) => b.checked).length).toBe(2)
    expect(text().includes('n’a pas pu être enregistré')).toBe(true)
  })
})

const SET = {
  language: 'Langue',
  french: 'Français',
  english: 'English',
  appearance: 'Apparence',
  light: 'Clair',
  dark: 'Sombre',
  auto: 'Auto',
  appearanceHelp: 'Auto suit le réglage de votre appareil.',
  portfolio: 'Portefeuille',
  detailed: 'Vue détaillée',
  portfolioHelp: 'Affiche sous vos montants le versé.',
  failed: 'Votre réglage n’a pas pu être enregistré.',
}
const radio = (name: string) =>
  [...document.querySelectorAll('[role=radio]')].find(
    (b) => b.textContent === name,
  ) as HTMLButtonElement

describe('INV-103 settings', () => {
  it('saves the language and the theme, then redraws the page; the view without a redraw', async () => {
    const save = vi.fn(async () => ({ ok: true }))
    mount(
      <Settings
        initial={{ locale: 'fr', appearance: 'auto', detailedPortfolio: false }}
        texts={SET}
        save={save}
        locale="fr"
      />,
    )
    expect(radio('Auto').getAttribute('aria-checked')).toBe('true')
    await act(async () => radio('Sombre').click())
    await settle()
    expect(save).toHaveBeenLastCalledWith({ appearance: 'dark' })
    expect(radio('Sombre').getAttribute('aria-checked')).toBe('true')
    expect(refresh).toHaveBeenCalledTimes(1)
    await act(async () => radio('English').click())
    await settle()
    expect(save).toHaveBeenLastCalledWith({ locale: 'en' })
    expect(refresh).toHaveBeenCalledTimes(2)
    await act(async () => (document.querySelector('[role=switch]') as HTMLInputElement).click())
    await settle()
    expect(save).toHaveBeenLastCalledWith({ detailedPortfolio: true })
    expect(refresh).toHaveBeenCalledTimes(2)
  })

  it('puts the setting back and says so under its own box when core refuses', async () => {
    mount(
      <Settings
        initial={{ locale: 'fr', appearance: 'auto', detailedPortfolio: false }}
        texts={SET}
        save={async () => ({ ok: false })}
        locale="fr"
      />,
    )
    await act(async () => radio('Clair').click())
    await settle()
    expect(radio('Auto').getAttribute('aria-checked')).toBe('true')
    const box = document.querySelector('[aria-labelledby=h-appearance]')
    expect(box?.textContent?.includes('n’a pas pu être enregistré')).toBe(true)
    expect(refresh).not.toHaveBeenCalled()
  })
})
