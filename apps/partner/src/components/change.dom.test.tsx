// @vitest-environment happy-dom
// The change the client asked (INV-52), on the adviser's side as D2 v116 draws it: PAR-32 state 5
// (the thread at the head of the attestation, « Attester avec un code » locked until answered)
// and PAR-33 state 8 (« Répondre ou modifier »).
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

const { AttestForm } = await import('./attest-form')
const { ChangeDone, ChangeThread } = await import('./change-asked')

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
function mount(node: ReactNode) {
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}
const q = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)

const change = {
  reason: 'Nous avions parlé de 2 % en rendez-vous.',
  by: 'Léonie Barthès',
  at: '2026-11-24T17:12:00.000Z',
}
const none = async (_state: unknown, _form: FormData) => null

function attestation(locked: boolean, sendBack = vi.fn(none)) {
  mount(
    <AttestForm
      action={none}
      sendBack={sendBack}
      steps={[{ label: 'Attestation d’adéquation', state: 'current' }]}
      railTitle="Souscription de Léonie Barthès"
      id="o1"
      holderId="h1"
      name="Léonie Barthès"
      female
      canSendBack
      today="2026-11-25"
      order={[]}
      printed={[]}
      notice={
        locked && (
          <ChangeThread
            mode="attest"
            id="o1"
            change={change}
            name="Léonie Barthès"
            female
            at="24/11/2026 à 18:12"
            sendBack={sendBack}
            locale="fr"
          />
        )
      }
      locked={locked ? 'Répondez d’abord à la demande de Léonie Barthès' : undefined}
      locale="fr"
    />,
  )
  return sendBack
}

describe('PAR-32 state 5: the change asked heads the attestation', () => {
  it('shows the message « À traiter », the way to change, and locks the attestation', () => {
    attestation(true)
    expect(q('.iv-thread__title')?.textContent).toBe('Modification demandée par Léonie Barthès')
    expect(q('.iv-thread__head .iv-badge')?.textContent).toBe('À traiter')
    expect(q('.iv-msg__body')?.textContent).toBe(change.reason)
    const edit = q<HTMLAnchorElement>('.iv-thread__foot a.iv-button--primary')
    expect(edit?.getAttribute('href')).toBe('/souscriptions/o1/montant')
    expect(q('.iv-journey__foot .iv-actionbar__count')?.textContent).toBe(
      'Répondez d’abord à la demande de Léonie Barthès',
    )
    expect(q('.iv-journey__next')?.getAttribute('aria-disabled')).toBe('true')
    // The reply takes the place of « Renvoyer à la cliente avec un commentaire ».
    const labels = [...document.querySelectorAll('button')].map((b) => b.textContent)
    expect(labels.includes('Renvoyer à la cliente avec un commentaire')).toBe(false)
  })

  it('sends the answer without a change back to the client, as `send_back` with it as reason', async () => {
    const sendBack = attestation(true)
    const field = q<HTMLTextAreaElement>(
      '.iv-thread__foot .iv-composer textarea',
    ) as HTMLTextAreaElement
    expect(document.querySelector(`label[for="${field.id}"]`)?.textContent).toBe(
      'Ou répondre sans modifier',
    )
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
    await act(async () => {
      set?.call(field, 'Les frais restent à 2,50 %, voir p. 2.')
      field.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const send = q<HTMLButtonElement>(
      '.iv-composer button[aria-label="Envoyer à Léonie Barthès"]',
    ) as HTMLButtonElement
    await act(async () => send.click())
    expect(sendBack).toHaveBeenCalledTimes(1)
    const form = sendBack.mock.calls[0]?.[1] as FormData
    expect([form.get('id'), form.get('reason')]).toEqual([
      'o1',
      'Les frais restent à 2,50 %, voir p. 2.',
    ])
  })

  it('says a refusal of core by its class, never « try again » (#897 lot E)', async () => {
    attestation(true, vi.fn(none).mockResolvedValue({ error: 'changed' } as never))
    const field = q<HTMLTextAreaElement>(
      '.iv-thread__foot .iv-composer textarea',
    ) as HTMLTextAreaElement
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
    await act(async () => {
      set?.call(field, 'Les frais restent à 2,50 %.')
      field.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () =>
      q<HTMLButtonElement>('.iv-composer button[aria-label="Envoyer à Léonie Barthès"]')?.click(),
    )
    const said = document.body.textContent ?? ''
    expect(said.includes('pas possible dans la situation actuelle')).toBe(true)
    expect(said.includes('Réessayez')).toBe(false)
  })

  it('leaves the attestation as it was when no change is open', () => {
    attestation(false)
    expect(Boolean(q('.iv-thread'))).toBe(false)
    expect(q('.iv-journey__foot .iv-actionbar__count')?.textContent?.startsWith('Encore')).toBe(
      true,
    )
    const labels = [...document.querySelectorAll('button')].map((b) => b.textContent)
    expect(labels.includes('Renvoyer à la cliente avec un commentaire')).toBe(true)
  })
})

describe('PAR-32 state 5: what the lock and the reply do', () => {
  it('leads the locked « Attester avec un code » to the thread', () => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    attestation(true)
    const button = q('.iv-journey__next') as HTMLButtonElement
    act(() => button.click())
    const edit = q('.iv-thread__foot a.iv-button--primary')
    expect(document.activeElement === edit).toBe(true)
  })

  it('sends one answer at a time: the button waits while `send_back` runs', async () => {
    let finish: (v: null) => void = () => undefined
    const slow = vi.fn(
      (_state: unknown, _form: FormData) => new Promise<null>((done) => (finish = done)),
    )
    attestation(true, slow)
    const field = q<HTMLTextAreaElement>('.iv-composer textarea') as HTMLTextAreaElement
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
    await act(async () => {
      set?.call(field, 'Les frais restent à 2,50 %.')
      field.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const send = () => q('.iv-composer button.iv-iconbtn--filled') as HTMLButtonElement
    await act(async () => send().click())
    expect(send().getAttribute('aria-busy')).toBe('true')
    await act(async () => send().click())
    expect(slow).toHaveBeenCalledTimes(1)
    await act(async () => finish(null))
  })
})

describe('PAR-33 state 8: the change asked heads the order', () => {
  it('offers no « Répondre ou modifier » to a reader who may not attest', () => {
    mount(
      <ChangeThread
        mode="track"
        id="o1"
        change={change}
        name="Léonie Barthès"
        female
        at="24/11/2026 à 18:12"
        canAnswer={false}
        locale="fr"
      />,
    )
    expect(q('.iv-msg__body')?.textContent).toBe(change.reason)
    expect(Boolean(q('.iv-thread__foot'))).toBe(false)
  })

  it('opens the attestation with « Répondre ou modifier », with no reply here', () => {
    mount(
      <ChangeThread
        mode="track"
        id="o 1"
        change={change}
        name="Léonie Barthès"
        female
        at="24/11/2026 à 18:12"
        locale="fr"
      />,
    )
    const open = q<HTMLAnchorElement>('.iv-thread__foot a.iv-button--primary')
    expect([open?.textContent, open?.getAttribute('href')]).toEqual([
      'Répondre ou modifier',
      '/souscriptions/o%201/attestation',
    ])
    expect(Boolean(q('.iv-composer'))).toBe(false)
  })
})

describe('PAR-33 state 11: the change asked, once handled', () => {
  it('stays readable, « Traitée », with the answer and what was done, and no reply', () => {
    mount(
      <ChangeDone
        name="Léonie Barthès"
        writer="Léonie Barthès"
        message={{ at: change.at, time: '24/11/2026 à 18:12', text: change.reason }}
        answer={{
          by: 'Vous',
          at: change.at,
          time: '24/11/2026 à 18:40',
          text: 'Les frais restent.',
        }}
        closed="Demande traitée le 24/11/2026 à 18:40 par Julien Abadie."
        locale="fr"
      />,
    )
    expect(q('.iv-thread__head .iv-badge')?.textContent).toBe('Traitée')
    const bodies = [...document.querySelectorAll('.iv-msg')].map((m) => [
      m.classList.contains('iv-msg--mine'),
      m.querySelector('.iv-msg__body')?.textContent,
    ])
    expect(bodies).toEqual([
      [false, change.reason],
      [true, 'Les frais restent.'],
    ])
    expect(q('.iv-thread__closed')?.textContent).toBe(
      'Demande traitée le 24/11/2026 à 18:40 par Julien Abadie.',
    )
    expect(Boolean(q('.iv-composer'))).toBe(false)
  })
})
