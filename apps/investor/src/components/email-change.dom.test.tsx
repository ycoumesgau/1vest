// INV-100's change of e-mail address in a DOM (happy-dom): the window (D1 v222 `ProfilEmail`),
// the code (`ProfilEmailCode`), its refusals (`ProfilEmailEtats`), the banner and the new address
// (`ProfilEmailChange`), and the demo profile that keeps its address (v224 `ProfilDemo`).

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  type AskAnswer,
  type ConfirmAnswer,
  EmailAccount,
  EmailCard,
  EmailChanged,
  type EmailTexts,
} from './email-change'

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

const TEXTS: EmailTexts = {
  title: 'Connexion',
  label: 'E-mail',
  mark: 'Vos codes de connexion arrivent à cette adresse',
  changedOn: 'Changée le 30/11/2026',
  foot: 'Un code envoyé à la nouvelle adresse confirme le changement.',
  change: 'Changer d’e-mail',
  demo: {
    mark: 'Adresse du profil de démonstration',
    note: 'Sur un profil de démonstration, l’adresse e-mail ne peut pas être changée.',
  },
  dialog: {
    title: 'Changer d’adresse e-mail',
    current: 'Votre adresse actuelle est {{email}}.',
    field: 'Nouvelle adresse e-mail',
    help: 'Nous y envoyons un code.',
    note: 'Rien ne change tant que le code n’est pas saisi.',
    ask: 'Recevoir le code',
    cancel: 'Annuler',
    sent: 'Saisissez le code envoyé à {{email}}.',
    edit: 'Modifier l’adresse',
    code: 'Code reçu par e-mail',
    hint: 'Valable 10 minutes. Trois essais.',
    resend: 'Renvoyer le code',
    spam: 'Pas de message ?',
    confirm: 'Confirmer',
    back: 'Retour',
    errors: {
      invalid: 'Saisissez une adresse e-mail complète.',
      same: 'C’est déjà votre adresse actuelle.',
      taken: 'Cette adresse est déjà utilisée pour un autre espace 1vest.',
    },
    limits: {
      hour: { title: 'Trois demandes en une heure', body: 'Un nouveau code dans une heure.' },
      today: { title: 'Aucun code ne peut être envoyé aujourd’hui', body: 'Réessayez demain.' },
    },
    wrong: {
      one: 'Code incorrect. Il vous reste 1 essai.',
      other: 'Code incorrect. Il vous reste {{n}} essais.',
    },
    attempts: { title: 'Trois codes incorrects', body: 'Votre adresse actuelle ne change pas.' },
    expired: { title: 'Ce code n’est plus valable', body: 'Un code est valable 10 minutes.' },
    failed: 'Le code n’a pas pu être envoyé.',
    confirmFailed: 'Le changement n’a pas pu être enregistré.',
  },
  done: {
    title: 'Votre adresse e-mail est changée',
    body: 'Désormais à {{email}}. Un message part aussi à {{old}}.',
  },
}

const OLD = 'camille.vasseur@exemple.fr'
const NEW = 'c.vasseur@exemple.org'

function mount(
  ask: (email: string) => Promise<AskAnswer>,
  confirm: (code: string) => Promise<ConfirmAnswer> = async () => ({ ok: true, email: NEW }),
  demo = false,
) {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() =>
    root?.render(
      <EmailAccount email={OLD}>
        <EmailChanged texts={TEXTS.done} locale="fr" />
        <EmailCard demo={demo} texts={TEXTS} actions={{ ask, confirm }} locale="fr" />
      </EmailAccount>,
    ),
  )
}

const text = () => document.body.textContent ?? ''
const button = (name: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === name) as
    | HTMLButtonElement
    | undefined
const off = (name: string) => button(name)?.getAttribute('aria-disabled') === 'true'
const settle = async () => {
  for (let i = 0; i < 6; i += 1) await act(async () => undefined)
}
const click = async (name: string) => {
  await act(async () => button(name)?.click())
  await settle()
}
const set = (input: HTMLInputElement, value: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
const typeAddress = (value: string) =>
  set(document.querySelector('input[type=email]') as HTMLInputElement, value)
const typeCode = (code: string) =>
  set(document.querySelector('.iv-otp input') as HTMLInputElement, code)
const toCode = async (
  ask = vi.fn(async () => ({ ok: true }) as AskAnswer),
  confirm?: () => Promise<ConfirmAnswer>,
) => {
  mount(ask, confirm)
  await click('Changer d’e-mail')
  typeAddress(NEW)
  await click('Recevoir le code')
  return ask
}

describe('INV-100 the change of e-mail address (D1 v222)', () => {
  it('asks core for a code at the new address, and shows that address in full', async () => {
    const ask = await toCode()
    expect(ask).toHaveBeenCalledWith(NEW)
    expect(text().includes(`Saisissez le code envoyé à ${NEW}.`)).toBe(true)
    expect(document.querySelector('b')?.textContent).toBe(NEW)
    expect(off('Confirmer')).toBe(true)
    // « Modifier l'adresse » goes back to the field, filled.
    await click('Modifier l’adresse')
    expect((document.querySelector('input[type=email]') as HTMLInputElement).value).toBe(NEW)
  })

  it('refuses an incomplete address and the current one before asking core', async () => {
    const ask = vi.fn(async () => ({ ok: true }) as AskAnswer)
    mount(ask)
    await click('Changer d’e-mail')
    typeAddress('camille@exemple')
    await click('Recevoir le code')
    expect(text().includes('Saisissez une adresse e-mail complète.')).toBe(true)
    expect(off('Recevoir le code')).toBe(true)
    typeAddress('Camille.Vasseur@exemple.fr')
    expect(off('Recevoir le code')).toBe(false)
    await click('Recevoir le code')
    expect(text().includes('C’est déjà votre adresse actuelle.')).toBe(true)
    expect(ask).not.toHaveBeenCalled()
  })

  it('says an address another space uses, and keeps the button off until it changes', async () => {
    mount(async () => ({ ok: false, error: 'taken' }))
    await click('Changer d’e-mail')
    typeAddress(NEW)
    await click('Recevoir le code')
    expect(text().includes('déjà utilisée pour un autre espace')).toBe(true)
    expect(off('Recevoir le code')).toBe(true)
    typeAddress('c.vasseur2@exemple.org')
    expect(off('Recevoir le code')).toBe(false)
  })

  it('keeps the address and the button off while no code can be sent (v227)', async () => {
    for (const [error, title] of [
      ['hour', 'Trois demandes en une heure'],
      ['today', 'Aucun code ne peut être envoyé aujourd’hui'],
    ] as const) {
      const ask = vi.fn(async () => ({ ok: false, error }) as AskAnswer)
      mount(ask)
      await click('Changer d’e-mail')
      typeAddress(NEW)
      await click('Recevoir le code')
      expect((document.querySelector('input[type=email]') as HTMLInputElement).value).toBe(NEW)
      expect(text().includes(title)).toBe(true)
      expect(document.querySelector('.iv-banner--warning') !== null).toBe(true)
      expect(off('Recevoir le code')).toBe(true)
      typeAddress('c.vasseur2@exemple.org')
      expect(off('Recevoir le code')).toBe(true)
      expect(ask).toHaveBeenCalledTimes(1)
      // Closed and opened again, the window starts afresh.
      await click('Annuler')
      await click('Changer d’e-mail')
      expect(text().includes(title)).toBe(false)
      act(() => root?.unmount())
      root = undefined
    }
  })

  it('counts the tries left, then stops after three wrong codes', async () => {
    let left = 2
    await toCode(undefined, async () =>
      left-- > 0 ? { ok: false, code: 'invalid' } : { ok: false, code: 'attempts' },
    )
    typeCode('111111')
    await click('Confirmer')
    expect(text().includes('Il vous reste 2 essais.')).toBe(true)
    // The same refused code is not sent again.
    expect(off('Confirmer')).toBe(true)
    typeCode('222222')
    await click('Confirmer')
    expect(text().includes('Il vous reste 1 essai.')).toBe(true)
    typeCode('333333')
    await click('Confirmer')
    expect(text().includes('Trois codes incorrects')).toBe(true)
    expect(off('Confirmer')).toBe(true)
  })

  it('offers a new code once the code expired, and sends it to the same address', async () => {
    const ask = await toCode(undefined, async () => ({ ok: false, code: 'expired' }))
    typeCode('471903')
    await click('Confirmer')
    expect(text().includes('Ce code n’est plus valable')).toBe(true)
    await click('Renvoyer le code')
    expect(ask).toHaveBeenLastCalledWith(NEW)
    expect(ask).toHaveBeenCalledTimes(2)
    expect(text().includes('Ce code n’est plus valable')).toBe(false)
  })

  it('closes on success: the banner names both addresses, the card the new one', async () => {
    await toCode()
    typeCode('471903')
    await click('Confirmer')
    expect(document.querySelector('[role=dialog]')).toBe(null)
    expect(text().includes('Votre adresse e-mail est changée')).toBe(true)
    expect(text().includes(`Désormais à ${NEW}. Un message part aussi à ${OLD}.`)).toBe(true)
    const dd = document.querySelector('dd')?.textContent ?? ''
    expect(dd.startsWith(NEW)).toBe(true)
    expect(dd.includes('Changée le 30/11/2026')).toBe(true)
  })

  it('keeps a demo profile’s address: its mark and note, no change offered', () => {
    mount(async () => ({ ok: true }), undefined, true)
    expect(button('Changer d’e-mail')).toBe(undefined)
    expect(text().includes('Adresse du profil de démonstration')).toBe(true)
    expect(text().includes('Vos codes de connexion arrivent')).toBe(false)
    expect(text().includes('ne peut pas être changée')).toBe(true)
  })
})
