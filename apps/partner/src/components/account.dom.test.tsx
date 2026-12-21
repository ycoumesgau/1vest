// @vitest-environment happy-dom
// PAR-80 (D2 v144): a device signed out after its confirmation, a box put back when `core`
// refuses it, the summary's hour gone with its switch, the contact details' refusals.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PartnerSettings } from '../lib/core'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
}))

const { ContactCard, Devices, NotificationSettings } = await import('./account')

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
function show(node: ReactNode) {
  const host = document.createElement('div')
  host.className = 'iv-app'
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(node))
}
const settle = () => act(async () => await new Promise((r) => setTimeout(r, 0)))
const button = (name: string) =>
  [...document.querySelectorAll('button')].find(
    (b) => b.textContent === name || b.getAttribute('aria-label') === name,
  ) as HTMLButtonElement

const DEVICES = {
  this: 'Cet appareil',
  signout: 'Déconnecter',
  signoutLabel: 'Déconnecter {{device}}',
  others: 'Déconnecter tous les autres appareils',
  ask: 'Déconnecter {{device}} ?',
  body: 'La session s’arrête.',
  othersAsk: 'Déconnecter tous les autres appareils ?',
  othersBody: 'Les sessions s’arrêtent.',
  done: '{{device}} est déconnecté.',
  othersDone: 'Les autres appareils sont déconnectés.',
  failed: 'La déconnexion n’a pas abouti.',
  cancel: 'Annuler',
}
const rows = [
  { id: 'a', icon: 'dashboard' as const, title: 'Navigateur sur Windows', meta: '', current: true },
  {
    id: 'b',
    icon: 'smartphone' as const,
    title: 'Navigateur sur iPhone',
    meta: '',
    current: false,
  },
]

describe('« Appareils et sessions »', () => {
  it('asks first, then signs the device out and says so', async () => {
    const signOut = vi.fn(async () => ({ ok: true }))
    show(
      <Devices
        rows={rows}
        demo={false}
        texts={DEVICES}
        actions={{ signOut, signOutOthers: vi.fn() }}
        locale="fr"
      />,
    )
    act(() => button('Déconnecter Navigateur sur iPhone').click())
    expect(signOut).not.toHaveBeenCalled()
    expect(document.querySelector('[role="alertdialog"] h2')?.textContent).toBe(
      'Déconnecter Navigateur sur iPhone ?',
    )
    const confirm = [...document.querySelectorAll('[role="alertdialog"] button')].find(
      (b) => b.textContent === 'Déconnecter',
    ) as HTMLButtonElement
    await act(async () => confirm.click())
    await settle()
    expect(signOut).toHaveBeenCalledWith('b')
    expect(document.body.textContent?.includes('Navigateur sur iPhone est déconnecté.')).toBe(true)
    expect(button('Déconnecter Navigateur sur iPhone')).toBeUndefined()
  })

  it('keeps the device and says it when `core` refuses; a demo profile has no button', async () => {
    show(
      <Devices
        rows={rows}
        demo={false}
        texts={DEVICES}
        actions={{ signOut: async () => ({ ok: false }), signOutOthers: vi.fn() }}
        locale="fr"
      />,
    )
    act(() => button('Déconnecter Navigateur sur iPhone').click())
    const confirm = [...document.querySelectorAll('[role="alertdialog"] button')].find(
      (b) => b.textContent === 'Déconnecter',
    ) as HTMLButtonElement
    await act(async () => confirm.click())
    await settle()
    expect(document.querySelector('[role="alert"]')?.textContent).toBe(DEVICES.failed)
    expect(button('Déconnecter Navigateur sur iPhone')).toBeDefined()
    act(() => root?.unmount())
    root = undefined
    show(
      <Devices
        rows={rows}
        demo
        texts={DEVICES}
        actions={{ signOut: vi.fn(), signOutOthers: vi.fn() }}
        locale="fr"
      />,
    )
    expect(button('Déconnecter Navigateur sur iPhone')).toBeUndefined()
    expect(button(DEVICES.others)).toBeUndefined()
  })
})

const CATS = [
  'client_subscriptions',
  'client_messages',
  'onevest_requests',
  'payments_units',
  'client_files',
  'fund_documents',
  'security',
] as const
const settings: PartnerSettings = {
  categories: CATS.map((category) => ({
    category,
    inApp: true,
    email: true,
    locked: category === 'security',
  })),
  dailySummaryHour: 8,
}
const TEXTS = {
  table: 'Notifications par catégorie et par canal',
  category: 'Catégorie',
  inApp: 'Dans l’espace',
  email: 'Par e-mail',
  always: 'Toujours',
  box: '{{category}}, {{channel}}',
  alwaysBoth: 'Toujours dans l’espace et par e-mail',
  categories: Object.fromEntries(CATS.map((c) => [c, { title: c, body: '' }])) as Record<
    (typeof CATS)[number],
    { title: string; body: string }
  >,
  failed: 'Ce choix n’a pas été enregistré.',
  summary: 'Résumé quotidien par e-mail',
  summaryHelp: '',
  hour: 'Heure d’envoi',
  hours: [7, 8, 12, 18].map((h) => ({ value: String(h), label: `${h} h` })),
  sample: 'Voir un exemple',
}

describe('« Notifications » of PAR-80', () => {
  it('puts a box back and says so when `core` refuses it; security has none', async () => {
    const setChannel = vi.fn(async () => ({ ok: false as const }))
    show(
      <NotificationSettings
        initial={settings}
        texts={TEXTS}
        actions={{ setChannel, setSummaryHour: vi.fn() }}
        sample={{ title: '', close: '', body: null }}
        locale="fr"
      />,
    )
    const box = document.querySelector<HTMLInputElement>(
      'table input[type="checkbox"]:not([role="switch"])',
    ) as HTMLInputElement
    expect(document.querySelectorAll('table input[type="checkbox"]').length).toBe(12)
    expect(box.closest('label')?.textContent).toBe('client_subscriptions, Dans l’espace')
    await act(async () => box.click())
    await settle()
    expect(setChannel).toHaveBeenCalledWith('client_subscriptions', 'in_app', false)
    expect(box.checked).toBe(true)
    expect(document.querySelector('[role="alert"]')?.textContent).toBe(TEXTS.failed)
  })

  it('stops the summary and takes its hour away; on again, at the last hour chosen', async () => {
    const setSummaryHour = vi.fn(async (hour: number | null) => ({
      ok: true as const,
      settings: { ...settings, dailySummaryHour: hour },
    }))
    show(
      <NotificationSettings
        initial={{ ...settings, dailySummaryHour: 12 }}
        texts={TEXTS}
        actions={{ setChannel: vi.fn(), setSummaryHour }}
        sample={{ title: '', close: '', body: null }}
        locale="fr"
      />,
    )
    const toggle = document.querySelector<HTMLInputElement>('[role="switch"]') as HTMLInputElement
    await act(async () => toggle.click())
    await settle()
    expect(setSummaryHour).toHaveBeenLastCalledWith(null)
    expect(document.body.textContent?.includes(TEXTS.hour)).toBe(false)
    await act(async () => toggle.click())
    await settle()
    expect(setSummaryHour).toHaveBeenLastCalledWith(12)
    expect(document.body.textContent?.includes(TEXTS.hour)).toBe(true)
  })
})

describe('« Coordonnées vues par vos clients »', () => {
  it('marks the field `core` refused and keeps the entry', async () => {
    const save = vi.fn(async () => ({ ok: false as const, fields: { phone: true } }))
    show(
      <ContactCard
        id="coordonnees"
        initial={{ phone: null, email: null }}
        firm="Hélianthe Patrimoine, Lyon"
        save={save}
        texts={{
          title: 'Coordonnées',
          edit: 'Modifier',
          phone: 'Téléphone',
          email: 'E-mail',
          firm: 'Cabinet',
          none: 'Non renseigné',
          note: '',
          help: '',
          save: 'Enregistrer',
          cancel: 'Annuler',
          saved: 'Enregistré.',
          errors: {
            phone: 'Saisissez un numéro.',
            email: 'Saisissez une adresse.',
            failed: 'Échec.',
          },
        }}
        locale="fr"
      />,
    )
    act(() => button('Modifier').click())
    await act(async () => button('Enregistrer').click())
    await settle()
    expect(save).toHaveBeenCalledWith('', '')
    expect(document.body.textContent?.includes('Saisissez un numéro.')).toBe(true)
    expect(document.body.textContent?.includes('Saisissez une adresse.')).toBe(false)
    expect(button('Enregistrer')).toBeDefined()
  })

  it('sends the number as the field has it, and a blank one to clear', async () => {
    const save = vi.fn(async (phone: string, email: string) => ({
      ok: true as const,
      phone,
      email,
    }))
    show(
      <ContactCard
        id="coordonnees"
        initial={{ phone: '+33 6 39 98 00 90', email: null }}
        firm="Hélianthe Patrimoine, Lyon"
        save={save}
        texts={{
          title: 'Coordonnées',
          edit: 'Modifier',
          phone: 'Téléphone',
          email: 'E-mail',
          firm: 'Cabinet',
          none: 'Non renseigné',
          note: '',
          help: '',
          save: 'Enregistrer',
          cancel: 'Annuler',
          saved: 'Enregistré.',
          errors: {
            phone: 'Saisissez un numéro.',
            email: 'Saisissez une adresse.',
            failed: 'Échec.',
          },
        }}
        locale="fr"
      />,
    )
    act(() => button('Modifier').click())
    const tel = document.querySelector('input[type="tel"]') as HTMLInputElement
    // The number as people read it; its code is on the button beside it.
    expect(tel.value).toBe('6 39 98 00 90')
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(
        tel,
        '+32 475 12 34 56',
      )
      tel.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => button('Enregistrer').click())
    await settle()
    expect(save).toHaveBeenCalledWith('+32475123456', '')
  })

  it('does not save a changed number that is no mobile of its country', async () => {
    const save = vi.fn(async (phone: string, email: string) => ({
      ok: true as const,
      phone,
      email,
    }))
    show(
      <ContactCard
        id="coordonnees"
        initial={{ phone: '+33 6 39 98 00 90', email: null }}
        firm="Hélianthe Patrimoine, Lyon"
        save={save}
        texts={{
          title: 'Coordonnées',
          edit: 'Modifier',
          phone: 'Téléphone',
          email: 'E-mail',
          firm: 'Cabinet',
          none: 'Non renseigné',
          note: '',
          help: '',
          save: 'Enregistrer',
          cancel: 'Annuler',
          saved: 'Enregistré.',
          errors: {
            phone: 'Saisissez un numéro.',
            email: 'Saisissez une adresse.',
            failed: 'Échec.',
          },
        }}
        locale="fr"
      />,
    )
    act(() => button('Modifier').click())
    const tel = document.querySelector('input[type="tel"]') as HTMLInputElement
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(
        tel,
        '01 23 45 67 89',
      )
      tel.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => button('Enregistrer').click())
    await settle()
    expect(save).not.toHaveBeenCalled()
    expect(document.body.textContent?.includes('Saisissez un numéro.')).toBe(true)
  })
})
