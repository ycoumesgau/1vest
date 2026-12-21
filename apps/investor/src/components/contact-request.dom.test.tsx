// « Demander à être contactée » in a DOM (happy-dom), as D1 v211 `ContactEtats` draws it: sent,
// the form gives way to its receipt; refused by `core` as one already open, the request still
// open says when it was sent and how she is contacted; without a phone, a sentence, not a choice.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { maskedPhone } from '@/lib/mask'
import type { Asked } from './contact-actions'
import { ContactRequest, type ContactTexts, type OpenRequest } from './contact-request'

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

const TEXTS: ContactTexts = {
  title: 'Un conseiller peut vous accompagner',
  lead: 'Il répond à vos questions.',
  message: 'Votre message (facultatif)',
  how: 'Comment souhaitez-vous être contactée ?',
  email: 'Par e-mail',
  phone: 'Par téléphone',
  ask: 'Demander à être contactée',
  caption: 'Votre demande est transmise à nos équipes.',
  kept: 'Votre dossier reste enregistré : rien n’est perdu.',
  sent: 'Votre demande est envoyée',
  open: 'Votre demande est en cours',
  when: 'Envoyée le {{date}} à {{time}}.',
  reaches: 'Un conseiller vous contacte',
  willReach: 'Vous serez contactée',
  by: { email: 'par e-mail', phone: 'par téléphone' },
  to: { email: ', à {{to}}.', phone: ', au {{to}}.' },
  again: 'Une nouvelle demande sera possible une fois celle-ci traitée.',
  failed: 'Votre demande n’a pas été envoyée.',
  noPhone: 'Aucun numéro de téléphone n’est enregistré.',
}
const EMAIL = 'i•••••@exemple.fr'
const PHONE = '+33 6 •• •• •• 42'
// 25/11/2026 at 11:20 in Paris.
const AT = '2026-11-25T10:20:00.000Z'

function mount(props: {
  phone?: string | null
  open?: OpenRequest | null
  ask?: (input: { channel: 'email' | 'phone'; message: string }) => Promise<Asked>
}) {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  const ask = props.ask ?? vi.fn(async () => ({ ok: true as const, at: AT }))
  act(() =>
    root?.render(
      <ContactRequest
        email={EMAIL}
        phone={props.phone === undefined ? PHONE : props.phone}
        open={props.open}
        ask={ask}
        texts={TEXTS}
        locale="fr"
      />,
    ),
  )
  return ask
}

const text = () => (document.body.textContent ?? '').replace(/\s+/g, ' ')
const button = () =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === TEXTS.ask)
const radio = (label: string) =>
  [...document.querySelectorAll<HTMLInputElement>('input[type="radio"]')].find((r) =>
    r.closest('label')?.textContent?.includes(label),
  )

async function send() {
  await act(async () => button()?.click())
}

describe('ContactRequest (D1 v211 ContactEtats)', () => {
  it('sent: the receipt replaces the form, with when and how she is contacted', async () => {
    const ask = mount({})
    await act(async () => radio(TEXTS.phone)?.click())
    await send()
    expect(ask).toHaveBeenCalledWith({ channel: 'phone', message: '' })
    const status = document.querySelector('[role="status"]')
    expect(status?.textContent?.includes(TEXTS.sent)).toBe(true)
    expect(
      text().includes(
        `Envoyée le 25/11/2026 à 11:20. Un conseiller vous contacte par téléphone, au ${PHONE}.`,
      ),
    ).toBe(true)
    expect(text().includes(TEXTS.again)).toBe(false)
    expect(text().includes(TEXTS.kept)).toBe(true)
    // The form is gone: no button, no message, and the box keeps its title.
    expect(button()).toBe(undefined)
    expect(document.querySelector('textarea')).toBe(null)
    expect(document.querySelector('h2')?.textContent).toBe(TEXTS.title)
    // « par téléphone » is never cut.
    expect(document.querySelector('.iv-nowrap')?.textContent).toBe('par téléphone')
  })

  it('a 409: the request still open, as core names it, and when a new one is possible', async () => {
    mount({
      ask: async () => ({
        ok: false,
        error: 'contact_requested',
        open: { requestedAt: AT, channel: 'email' },
      }),
    })
    await act(async () => radio(TEXTS.phone)?.click())
    await send()
    expect(text().includes(TEXTS.open)).toBe(true)
    expect(text().includes(TEXTS.sent)).toBe(false)
    // The channel of the open request, not the one she just chose.
    expect(
      text().includes(
        `Envoyée le 25/11/2026 à 11:20. Un conseiller vous contacte par e-mail, à ${EMAIL}. ${TEXTS.again}`,
      ),
    ).toBe(true)
    expect(button()).toBe(undefined)
  })

  it('coming back to a request still open: no form', () => {
    mount({ open: { requestedAt: AT, channel: 'phone' } })
    expect(text().includes(TEXTS.open)).toBe(true)
    expect(text().includes(`par téléphone, au ${PHONE}.`)).toBe(true)
    expect(button()).toBe(undefined)
  })

  it('without a phone: the sentence replaces a choice of one', () => {
    mount({ phone: null })
    expect(document.querySelectorAll('input[type="radio"]').length).toBe(0)
    expect(text().includes(`Vous serez contactée par e-mail, à ${EMAIL}.`)).toBe(true)
    expect(text().includes(TEXTS.how)).toBe(false)
  })

  it('with a phone: both ways, e-mail first and chosen', async () => {
    const ask = mount({})
    expect(radio(TEXTS.email)?.checked).toBe(true)
    expect(radio(TEXTS.phone)?.checked).toBe(false)
    await send()
    expect(ask).toHaveBeenCalledWith({ channel: 'email', message: '' })
  })

  it('a failure keeps the form and says so', async () => {
    mount({ ask: async () => ({ ok: false, error: 'no_phone' }) })
    await send()
    expect(text().includes(TEXTS.noPhone)).toBe(true)
    expect(button()?.textContent).toBe(TEXTS.ask)
  })
})

describe('maskedPhone', () => {
  it('keeps the country, the first digit and the last two', () => {
    expect(maskedPhone('06 12 34 56 42')).toBe('+33 6 •• •• •• 42')
    expect(maskedPhone('+33 6 12 34 56 42')).toBe('+33 6 •• •• •• 42')
    expect(maskedPhone('0033612345642')).toBe('+33 6 •• •• •• 42')
    expect(maskedPhone('+44 7700 900123')).toBe('+44 •• •• 23')
    expect(maskedPhone('12')).toBe('')
    // Five digits masked as « 123 •• •• 45 » would show them all.
    expect(maskedPhone('12345')).toBe('')
    expect(maskedPhone('+4412345')).toBe('')
    expect(maskedPhone('+44123456')).toBe('+44 •• •• 56')
  })
})
