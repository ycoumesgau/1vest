// INV-100 « Modifier vos coordonnées » in a DOM (happy-dom; D1 v228 `ProfilCoordonnees`): the
// three cards, the field under its own card, the country she already lives in refused before
// `core`, the phone saved alone with its toast, and a declared change leading to INV-106.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Declared } from '@/app/(espace)/profil/dossier/mise-a-jour/actions'
import { ContactChange, type ContactChangeTexts } from './contact-change'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const push = vi.fn()
const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }))

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  push.mockClear()
  refresh.mockClear()
})

const TEXTS: ContactChangeTexts = {
  edit: 'Modifier',
  title: 'Modifier vos coordonnées',
  legend: 'Qu’est-ce qui change ?',
  address: 'Mon adresse, en France',
  addressDesc: 'Vous déposez un justificatif de domicile.',
  country: 'Je m’installe dans un autre pays',
  countryDesc: 'Adresse et résidence fiscale changent ensemble.',
  where: 'Dans quel pays ?',
  whereHelp: 'Une nouvelle auto-certification vous sera demandée.',
  whereSame: 'C’est le pays où vous résidez déjà.',
  wherePick: 'Choisissez un pays dans la liste.',
  phone: 'Mon numéro de téléphone seulement',
  phoneDesc: 'Vous le modifiez ici, sans justificatif.',
  phoneField: 'Nouveau numéro de téléphone mobile',
  phoneInvalid: 'Saisissez un numéro de téléphone mobile valable.',
  note: 'Vos distributions continuent normalement.',
  cancel: 'Annuler',
  next: 'Continuer',
  failed: 'Votre changement n’a pas pu être enregistré. Réessayez.',
  phoneDone: 'Votre numéro de téléphone est modifié.',
}

const COUNTRIES = [
  { value: 'FR', label: 'France' },
  { value: 'BE', label: 'Belgique' },
  { value: 'LU', label: 'Luxembourg' },
]

const text = () => document.body.textContent ?? ''
const button = (name: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === name) as
    | HTMLButtonElement
    | undefined
const settle = async () => {
  for (let i = 0; i < 6; i += 1) await act(async () => undefined)
}
const click = async (name: string) => {
  await act(async () => button(name)?.click())
  await settle()
}
const pick = async (label: string) => {
  const radio = [...document.querySelectorAll<HTMLInputElement>('input[type=radio]')].find((r) =>
    r.closest('label')?.textContent?.includes(label),
  )
  await act(async () => radio?.click())
}
const set = (input: HTMLInputElement, value: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
const key = (input: HTMLInputElement, name: string) =>
  act(() => {
    input.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }))
  })

function mount({
  declare = vi.fn(async (_d: Declared) => ({ ok: true }) as const),
  savePhone = vi.fn(async (_p: string) => ({ ok: true })),
  openOnArrival = false,
}: {
  openOnArrival?: boolean
  declare?: (d: Declared) => Promise<{ ok: true } | { ok: false; field?: string }>
  savePhone?: (p: string) => Promise<{ ok: boolean; fields?: Record<string, string> }>
} = {}) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root?.render(
      <ContactChange
        current="FR"
        phone="+33 6 12 34 56 78"
        countries={COUNTRIES}
        declare={declare}
        savePhone={savePhone}
        update="/profil/dossier/mise-a-jour"
        openOnArrival={openOnArrival}
        texts={TEXTS}
        locale="fr"
      />,
    ),
  )
  return { declare, savePhone }
}

describe('ContactChange', () => {
  it('opens on three cards, « Continuer » held until one is chosen', async () => {
    mount()
    await click('Modifier')
    expect(text()).toContain(TEXTS.legend)
    // The 440 px window (`ProfilCoordonnees`), a sheet to its content on a phone: never the wide
    // one, which a phone shows full screen.
    expect(document.querySelector('.iv-dialog--wide, .iv-sheet--full')).toBeNull()
    expect(document.querySelector('.iv-dialog .iv-dialog__head')).not.toBeNull()
    expect(document.querySelectorAll('input[type=radio]').length).toBe(3)
    expect(
      button('Continuer')?.getAttribute('aria-disabled') === 'true' ||
        button('Continuer')?.disabled,
    ).toBe(true)
    // No field is open before its card is chosen.
    expect(document.getElementById('inv-change-country')).toBeNull()
    expect(document.getElementById('inv-change-phone')).toBeNull()
  })

  it('opens at once when reached from INV-101’s « Modifier » (#920 lot 5)', () => {
    mount({ openOnArrival: true })
    expect(text()).toContain(TEXTS.legend)
    expect(document.querySelectorAll('input[type=radio]').length).toBe(3)
  })

  it('stays closed on the profile reached any other way', () => {
    mount()
    expect(text().includes(TEXTS.legend)).toBe(false)
  })

  it('a new address in France is declared and leads to INV-106', async () => {
    const { declare } = mount()
    await click('Modifier')
    await pick(TEXTS.address)
    await click('Continuer')
    expect(declare).toHaveBeenCalledWith({ change: 'address' })
    expect(push).toHaveBeenCalledWith('/profil/dossier/mise-a-jour')
  })

  it('a move needs a country, never the one she lives in, which the list leaves out', async () => {
    const { declare } = mount()
    await click('Modifier')
    await pick(TEXTS.country)
    const field = document.getElementById('inv-change-country') as HTMLInputElement
    expect(field).not.toBeNull()
    // The field opens under its own card, before the phone's.
    const cards = [...document.querySelectorAll('.iv-radiocards__more')]
    expect(cards.length).toBe(1)
    await click('Continuer')
    expect(text()).toContain(TEXTS.wherePick)
    expect(declare).not.toHaveBeenCalled()
    set(field, 'fra')
    const offered = [...document.querySelectorAll('[role="option"]')].map((o) => o.textContent)
    expect(offered.includes('France')).toBe(false)
    set(field, 'belg')
    key(field, 'ArrowDown')
    key(field, 'Enter')
    await click('Continuer')
    expect(declare).toHaveBeenCalledWith({ change: 'country', residenceCountry: 'BE' })
    expect(push).toHaveBeenCalledWith('/profil/dossier/mise-a-jour')
  })

  it('a country `core` finds unchanged comes back under the field', async () => {
    mount({ declare: vi.fn(async () => ({ ok: false, field: 'unchanged' }) as const) })
    await click('Modifier')
    await pick(TEXTS.country)
    const field = document.getElementById('inv-change-country') as HTMLInputElement
    set(field, 'lux')
    key(field, 'ArrowDown')
    key(field, 'Enter')
    await click('Continuer')
    expect(text()).toContain(TEXTS.whereSame)
    expect(push).not.toHaveBeenCalled()
  })

  it('the phone alone is checked here by country, saved as core takes it, and said by a toast', async () => {
    const { savePhone, declare } = mount()
    await click('Modifier')
    await pick(TEXTS.phone)
    const field = document.getElementById('inv-change-phone') as HTMLInputElement
    // The number as people read it, without its code: France is the country of the button.
    expect(field.value).toBe('6 12 34 56 78')
    expect(text()).toContain('+33')
    set(field, '06 12 34')
    await click('Continuer')
    expect(text()).toContain('Ce numéro ne correspond pas à un mobile de France (+33)')
    expect(savePhone).not.toHaveBeenCalled()
    // The national 0 is no fault, and a number with its code names its own country.
    set(field, '+33 7 98 76 54 32')
    await click('Continuer')
    expect(savePhone).toHaveBeenCalledWith('+33798765432')
    expect(declare).not.toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
    expect(refresh).toHaveBeenCalled()
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(text()).toContain(TEXTS.phoneDone)
  })

  it('a number `core` refuses comes back under the field', async () => {
    mount({ savePhone: vi.fn(async () => ({ ok: false, fields: { phone: 'invalid' } })) })
    await click('Modifier')
    await pick(TEXTS.phone)
    set(document.getElementById('inv-change-phone') as HTMLInputElement, '06 98 76 54 32')
    await click('Continuer')
    expect(text()).toContain(TEXTS.phoneInvalid)
  })

  it('a failure keeps the window open with its banner', async () => {
    mount({ savePhone: vi.fn(async () => ({ ok: false })) })
    await click('Modifier')
    await pick(TEXTS.phone)
    set(document.getElementById('inv-change-phone') as HTMLInputElement, '+33798765432')
    await click('Continuer')
    expect(text()).toContain(TEXTS.failed)
    expect(text().includes(TEXTS.phoneDone)).toBe(false)
  })
})
