// INV-05's card in a DOM (happy-dom): what a refusal shows, and that the fields keep what was typed.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import type { SignUpState } from '../lib/sign-up'
import { SignUpForm } from './sign-up'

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

function mount(action: (s: SignUpState, d: FormData) => Promise<SignUpState>) {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(<SignUpForm action={action} locale="fr" />))
}

const text = () => document.body.textContent ?? ''
const input = (name: string) => document.querySelector(`[name="${name}"]`) as HTMLInputElement

async function submitWith(state: SignUpState) {
  mount(async () => state)
  await act(async () => {
    ;(document.querySelector('button[type="submit"]') as HTMLButtonElement).click()
  })
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

describe('INV-05 in a page (D1 v182)', () => {
  it('says it is a demonstration before the fields', () => {
    mount(async (s) => s)
    expect(text().includes('Ceci est une démonstration')).toBe(true)
    const banner = document.querySelector('.iv-banner') as HTMLElement
    expect(banner.compareDocumentPosition(input('email')) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
  })

  it('shows the day’s limit as an error with the demo profiles, the fields still filled', async () => {
    await submitWith({
      values: { email: 'ines.kervella@exemple.fr', lastName: 'Kervella', consent: true },
      errors: {},
      banner: 'daily',
    })
    expect(text().includes('Votre compte n’a pas pu être créé')).toBe(true)
    expect(document.querySelector('.iv-banner--error a')?.getAttribute('href')).toBe(
      '/connexion#profils-demo',
    )
    expect(input('email').value).toBe('ines.kervella@exemple.fr')
    expect(input('lastName').value).toBe('Kervella')
    expect(input('consent').checked).toBe(true)
  })

  it('ties a field’s message to its field, the consent’s too', async () => {
    await submitWith({
      values: {},
      errors: { phone: 'inv.signup.error.phone', consent: 'inv.signup.error.consent' },
    })
    // The number's box carries the invalid mark and the message, not the hidden field behind.
    const phone = document.querySelector('input[type="tel"]') as HTMLInputElement
    expect(phone.getAttribute('aria-invalid')).toBe('true')
    expect(text().includes('Saisissez votre numéro de mobile.')).toBe(true)
    const consent = input('consent')
    const said = document.getElementById(consent.getAttribute('aria-describedby') ?? '')
    expect(said?.textContent?.startsWith('Cochez la case')).toBe(true)
    expect(text().includes('Trop de codes')).toBe(false)
  })

  it('says why for the country of the number it shows again (the field’s own message)', async () => {
    await submitWith({
      values: { phone: '+32475123' },
      errors: { phone: 'inv.signup.error.phone' },
    })
    expect(text().includes('Ce numéro ne correspond pas à un mobile de Belgique (+32)')).toBe(true)
  })

  it('keeps the number and its country through a refusal, and posts the number for core', async () => {
    const posted: FormData[] = []
    mount(async (_state, data) => {
      posted.push(data)
      return {
        values: { phone: String(data.get('phone')) },
        errors: { phone: 'inv.signup.error.phone' },
      }
    })
    const tel = document.querySelector('input[type="tel"]') as HTMLInputElement
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      set?.call(tel, '+32 475 12 34')
      tel.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(tel.value).toBe('475 12 34')
    await act(async () => {
      ;(document.querySelector('button[type="submit"]') as HTMLButtonElement).click()
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(posted[0]?.get('phone')).toBe('+324751234')
    expect((document.querySelector('input[type="tel"]') as HTMLInputElement).value).toBe(
      '475 12 34',
    )
    expect(text().includes('mobile de Belgique (+32)')).toBe(true)
  })
})
