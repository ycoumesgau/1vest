// « Écrire à mon conseiller » in a DOM (happy-dom), INV-105's form addressed to the adviser (D1
// suite v66, #1258): the button names the adviser, « Souscription concernée » is required and can
// come chosen, the sent summary says « À », and the states of 4 a: gone (nothing leaves, the
// message kept for INV-105) or changed (the new name, the new adviser sent next).

import { CARRIED, type SendAnswer } from '@1vest/portal/contact-form'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { texts } from '@/lib/text'
import { ContactForm } from '../../aide/contact-form'
import { textsOf } from './texts'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const x = texts('fr')
const T = textsOf(x, { name: 'Julien Abadie', firm: 'Hélianthe Patrimoine' }, '15/12/2026')
const ABOUT = {
  subscription: {
    label: x.say('inv.adv.msg.about'),
    help: x.say('inv.adv.msg.about.help', { name: 'Julien Abadie' }),
    placeholder: x.say('inv.adv.msg.about.placeholder'),
    gone: x.say('inv.adv.msg.about.gone'),
    required: x.say('inv.adv.msg.about.required'),
    needed: true,
    entries: [
      {
        value: 's1',
        label: '1vest Capital Europe 3, part A',
        meta: 'À signer · préparée le 24/11/2026',
      },
    ],
  },
}
const SENT: SendAnswer = {
  ok: true,
  sent: {
    reference: 'DEM-2026-00021',
    createdAt: '2026-12-15T15:05:00.000Z',
    subject: 'subscription',
    message: 'Bonjour Julien',
    attachment: null,
  },
}

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  sessionStorage.clear()
})

function mount(
  send: (input: unknown) => Promise<SendAnswer>,
  arrival: { subject?: string; about?: string } = {},
  onChanged?: () => void,
) {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() =>
    root?.render(
      <ContactForm
        texts={T}
        about={ABOUT}
        subject={arrival.subject}
        aboutOnArrival={arrival.about}
        prepare={async () => ({ ok: false })}
        send={send as never}
        locale="fr"
        adviser="Julien Abadie"
        adviserId="a-1"
        recipient="Hélianthe Patrimoine"
        aboutApart
        onChanged={onChanged}
      />,
    ),
  )
}
const text = () => (document.body.textContent ?? '').replace(/[  ]/g, ' ')
const radio = (label: string) =>
  [...document.querySelectorAll('label.iv-radiocard')]
    .find((l) => l.querySelector('.iv-radiocard__title')?.textContent === label)
    ?.querySelector('input') as HTMLInputElement
const button = (label: string) =>
  [...document.querySelectorAll('button')].find((b) =>
    b.textContent?.includes(label),
  ) as HTMLButtonElement
async function type(value: string) {
  const area = document.querySelector('textarea') as HTMLTextAreaElement
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
  await act(async () => {
    setter?.call(area, value)
    area.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
async function click(el: HTMLElement) {
  await act(async () => {
    el.click()
  })
}

describe('« Écrire à mon conseiller » (D1 suite v66)', () => {
  it('names the adviser on the button, and requires the subscription its subject brings', async () => {
    const send = vi.fn(async () => SENT)
    mount(send)
    expect(button('Envoyer à Julien Abadie')).toBeTruthy()
    await click(radio('Une souscription'))
    await type('Bonjour Julien')
    await click(button('Envoyer à Julien Abadie'))
    expect(send).not.toHaveBeenCalled()
    expect(text().includes('Choisissez la souscription concernée.')).toBe(true)
  })

  it('comes with its subscription chosen, sends it with the adviser, and sums up « À »', async () => {
    const send = vi.fn(async (_: unknown) => SENT)
    mount(send, { subject: 'subscription', about: 's1' })
    await type('Bonjour Julien')
    await click(button('Envoyer à Julien Abadie'))
    expect(send).toHaveBeenCalledWith({
      subject: 'subscription',
      message: 'Bonjour Julien',
      onBehalfOf: null,
      about: 's1',
      adviserId: 'a-1',
      attachment: null,
    })
    expect(text().includes('Votre message est envoyé')).toBe(true)
    expect(text().includes('ÀJulien Abadie, Hélianthe Patrimoine')).toBe(true)
    // The subscription on its own line, under its field's label (D1 v66 2 a).
    expect(text().includes('Souscription concernée1vest Capital Europe 3, part A')).toBe(true)
    const seeAll = document.querySelector('a[href="/profil/conseiller"]')
    expect(seeAll?.textContent?.includes('Voir mes messages')).toBe(true)
    // D1 v66 2 a: « Voir mes messages » secondary, « Écrire un autre message » tertiary.
    expect(seeAll?.classList.contains('iv-button--secondary')).toBe(true)
    expect(button('Écrire un autre message').classList.contains('iv-button--tertiary')).toBe(true)
    expect(text().includes('Julien Abadie le voit dans son espace')).toBe(true)
  })

  it('says the subscription is no longer found, not that it is missing, when core refuses it', async () => {
    const send = vi.fn(
      async (): Promise<SendAnswer> => ({
        ok: false,
        error: 'fields',
        fields: { subscriptionId: 'unknown' },
      }),
    )
    mount(send, { subject: 'subscription', about: 's1' })
    await type('Bonjour Julien')
    await click(button('Envoyer à Julien Abadie'))
    expect(send).toHaveBeenCalledTimes(1)
    expect(text().includes(ABOUT.subscription.gone)).toBe(true)
    expect(text().includes(ABOUT.subscription.required)).toBe(false)
  })

  it('when the adviser is gone, sends nothing more and keeps the message for 1vest (4 a)', async () => {
    const send = vi.fn(async (): Promise<SendAnswer> => ({ ok: false, error: 'gone' }))
    mount(send, { subject: 'other' })
    await type('Bonjour Julien')
    await click(button('Envoyer à Julien Abadie'))
    expect(text().includes('Julien Abadie ne vous suit plus')).toBe(true)
    expect(text().includes('depuis le 15/12/2026')).toBe(true)
    const sendButton = button('Envoyer à Julien Abadie')
    expect(sendButton.disabled || sendButton.getAttribute('aria-disabled') === 'true').toBe(true)
    const reason = document.getElementById(sendButton.getAttribute('aria-describedby') ?? '')
    expect(reason?.textContent?.includes('Plus de conseiller')).toBe(true)
    // The message stays on the page; nothing left, nothing carried before her click.
    expect((document.querySelector('textarea') as HTMLTextAreaElement).value).toBe('Bonjour Julien')
    await click(sendButton)
    expect(send).toHaveBeenCalledTimes(1)
    expect(sessionStorage.getItem(CARRIED)).toBe(null)
    // Edited after the refusal, then carried as it is at the click.
    await type('Bonjour, relu')
    const toOnevest = document.querySelector('a[href="/profil/aide"]') as HTMLAnchorElement
    expect(toOnevest.textContent).toBe('Écrire à 1vest avec ce message')
    toOnevest.addEventListener('click', (e) => e.preventDefault())
    await click(toOnevest)
    expect(JSON.parse(sessionStorage.getItem(CARRIED) ?? 'null')).toEqual({
      message: 'Bonjour, relu',
      attachment: null,
    })
  })

  it('when another adviser follows her, names them and sends to them on a new click', async () => {
    const send = vi
      .fn(async (_: unknown): Promise<SendAnswer> => SENT)
      .mockResolvedValueOnce({
        ok: false,
        error: 'changed',
        name: 'Nadia Ferrand',
        id: 'a-2',
        firm: 'Cabinet Morel',
      })
    const onChanged = vi.fn()
    mount(send, { subject: 'other' }, onChanged)
    await type('Bonjour')
    await click(button('Envoyer à Julien Abadie'))
    // D1 suite v67 4 b: the new firm in the title, who left in the body, the page read again.
    expect(text().includes('Nadia Ferrand, de Cabinet Morel, suit désormais votre dossier')).toBe(
      true,
    )
    expect(
      text().includes(
        'Julien Abadie ne vous suit plus. Votre message n’est pas parti : relisez-le, il partira vers Nadia Ferrand',
      ),
    ).toBe(true)
    expect(onChanged).toHaveBeenCalledTimes(1)
    expect(send).toHaveBeenCalledTimes(1)
    await click(button('Envoyer à Nadia Ferrand'))
    expect(send).toHaveBeenCalledTimes(2)
    expect((send.mock.calls[1]?.[0] as { adviserId?: string } | undefined)?.adviserId).toBe('a-2')
    // The summary names whom it went to: the new adviser, their firm, in the banner too.
    expect(text().includes('ÀNadia Ferrand, Cabinet Morel')).toBe(true)
    expect(text().includes('Nadia Ferrand le voit dans son espace')).toBe(true)
    expect(text().includes('Julien Abadie')).toBe(false)
  })
})

describe('D1 suite v67 4 b, the same firm', () => {
  it('names the new adviser alone in the title, the firm unchanged', async () => {
    const send = vi.fn(
      async (): Promise<SendAnswer> => ({
        ok: false,
        error: 'changed',
        name: 'Nadia Ferrand',
        id: 'a-2',
        firm: 'Hélianthe Patrimoine',
      }),
    )
    mount(send, { subject: 'other' })
    await type('Bonjour')
    await click(button('Envoyer à Julien Abadie'))
    expect(text().includes('Nadia Ferrand suit désormais votre dossier')).toBe(true)
    expect(text().includes('Nadia Ferrand, d’')).toBe(false)
  })
})

describe('INV-105 after « Écrire à 1vest avec ce message »', () => {
  it('takes up the message carried, once', async () => {
    sessionStorage.setItem(CARRIED, JSON.stringify({ message: 'Bonjour Julien', attachment: null }))
    document.body.innerHTML = '<div></div>'
    root = createRoot(document.body.lastElementChild as HTMLElement)
    await act(async () =>
      root?.render(
        <ContactForm
          texts={{ ...T, sendTo: undefined }}
          prepare={async () => ({ ok: false })}
          send={async () => SENT}
          locale="fr"
        />,
      ),
    )
    expect((document.querySelector('textarea') as HTMLTextAreaElement).value).toBe('Bonjour Julien')
    expect(sessionStorage.getItem(CARRIED)).toBe(null)
  })
})

describe('D1 v66 3 c, an LP team writes « Au nom de » an entity', () => {
  const ENTITIES = [
    { id: 'e-a', name: 'Santerre Participations' },
    { id: 'e-b', name: 'Holding Ferrazane' },
  ]
  const LP_ABOUT = {
    subscription: {
      ...ABOUT.subscription,
      entries: [
        {
          value: 's-a',
          label: '1vest Capital Europe 3, part A',
          meta: 'À signer · préparée le 24/11/2026',
          for: 'e-a',
        },
        { value: 's-b', label: '1vest Founders Club 3, part A', meta: '', for: 'e-b' },
      ],
    },
  }
  function mountLp(send: (input: unknown) => Promise<SendAnswer>) {
    document.body.innerHTML = '<div></div>'
    root = createRoot(document.body.lastElementChild as HTMLElement)
    act(() =>
      root?.render(
        <ContactForm
          texts={T}
          about={LP_ABOUT}
          subject="subscription"
          aboutOnArrival="s-a"
          onBehalf={ENTITIES}
          onBehalfOnArrival="e-b"
          prepare={async () => ({ ok: false })}
          send={send as never}
          locale="fr"
          adviser="Julien Abadie"
          adviserId="a-1"
          recipient="Hélianthe Patrimoine"
          aboutApart
        />,
      ),
    )
  }

  it('starts on the entity it came from, and lists only that entity’s subscriptions', async () => {
    const send = vi.fn(async (_: unknown) => SENT)
    mountLp(send)
    expect(radio('Holding Ferrazane').checked).toBe(true)
    expect(radio('Santerre Participations').checked).toBe(false)
    const finder = document.querySelector('input[role="combobox"]') as HTMLInputElement
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    await act(async () => {
      finder.focus()
      setter?.call(finder, '1vest')
      finder.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const offered = [...document.querySelectorAll('[role="option"]')].map((o) => o.textContent)
    expect(offered.some((o) => o?.includes('Founders Club 3'))).toBe(true)
    expect(offered.some((o) => o?.includes('Capital Europe 3'))).toBe(false)
    // The other entity's subscription named on arrival is not this entity's: required again.
    await type('Bonjour Julien')
    await click(button('Envoyer à Julien Abadie'))
    expect(send).not.toHaveBeenCalled()
    expect(text().includes(x.say('inv.adv.msg.about.required'))).toBe(true)
  })

  it('sends for the entity chosen, with its own subscription', async () => {
    const send = vi.fn(async (_: unknown) => SENT)
    mountLp(send)
    await click(radio('Santerre Participations'))
    await type('Bonjour Julien')
    await click(button('Envoyer à Julien Abadie'))
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ onBehalfOf: 'e-a', about: 's-a', subject: 'subscription' }),
    )
  })

  it('drops a subscription named for one entity when another is chosen', async () => {
    const send = vi.fn(async (_: unknown) => SENT)
    mountLp(send)
    await click(radio('Santerre Participations'))
    await click(radio('Holding Ferrazane'))
    await click(radio('Santerre Participations'))
    await type('Bonjour Julien')
    await click(button('Envoyer à Julien Abadie'))
    expect(send).not.toHaveBeenCalled()
  })
})
