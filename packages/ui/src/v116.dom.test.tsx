// D2 v116 (ticket 191, INV-52): the client's change request on the adviser's side. The
// RequestThread's foot (an action besides the reply, the reply's help) and a JourneyShell's foot
// locked by one sentence rather than a count (PAR-32 state 5).
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { JourneyShell, RequestThread } from './index'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

function mount(node: ReactNode) {
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}
const q = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)

const message = {
  id: 'm',
  who: 'Léonie Barthès',
  time: '24/11/2026 à 18:12',
  body: 'Nous avions parlé de 2 %.',
}

describe('RequestThread’s foot (D2 v116)', () => {
  it('puts the action, then the reply and its help, under one rule', () => {
    mount(
      <RequestThread
        id="t5"
        title="Modification demandée par Léonie Barthès"
        meta="Envoyée depuis son espace."
        messages={[message]}
        reply={{ value: '', onChange: () => undefined }}
        onReply={() => undefined}
        replyLabel="Ou répondre sans modifier"
        replyHelp="Votre réponse lui renvoie la souscription."
      >
        <a href="#montant">{'Modifier le montant ou les frais'}</a>
      </RequestThread>,
    )
    const foot = q('.iv-thread > .iv-thread__foot') as HTMLElement
    expect(Boolean(foot)).toBe(true)
    const parts = [...foot.children].map((c) =>
      c.matches('a') ? 'action' : c.matches('.iv-composer') ? 'reply' : c.textContent,
    )
    expect(parts).toEqual(['action', 'reply', 'Votre réponse lui renvoie la souscription.'])
  })

  it('keeps the action without a reply, and the plain composer without a foot', () => {
    mount(
      <RequestThread id="t8" title="Modification" meta="" messages={[message]}>
        <a href="#attestation">{'Répondre ou modifier'}</a>
      </RequestThread>,
    )
    expect(q('.iv-thread__foot a')?.textContent).toBe('Répondre ou modifier')
    expect(Boolean(q('.iv-composer'))).toBe(false)
    act(() => root?.unmount())
    mount(
      <RequestThread
        id="r"
        title="Justificatif"
        meta=""
        messages={[]}
        reply={{ value: '', onChange: () => undefined }}
        onReply={() => undefined}
      />,
    )
    expect(Boolean(q('.iv-thread > .iv-composer'))).toBe(true)
    expect(Boolean(q('.iv-thread__foot'))).toBe(false)
  })

  it('drops the help once the request is closed', () => {
    mount(
      <RequestThread
        id="t"
        title="Modification"
        meta=""
        messages={[message]}
        reply={{ value: '', onChange: () => undefined }}
        replyHelp="Votre réponse lui renvoie la souscription."
        closed="Demande close le 25/11/2026"
      >
        <a href="#x">{'Modifier'}</a>
      </RequestThread>,
    )
    expect(q('.iv-thread__foot')?.textContent).toBe('Modifier')
  })
})

describe('A JourneyShell locked by one sentence (D2 v116, PAR-32 state 5)', () => {
  it('says the sentence in place of the count, with no link, and the button leads to the thread', () => {
    const onClick = vi.fn()
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    mount(
      <JourneyShell
        railTitle="Souscription de Léonie Barthès"
        railLabel="Étapes"
        title="Attestation d'adéquation"
        steps={[{ label: 'Attestation', state: 'current' }]}
        next={{ label: 'Attester avec un code', onClick }}
        left={{
          left: 1,
          nature: 'points',
          say: 'Répondez d’abord à la demande de Léonie Barthès',
          next: { name: '', href: '#fil' },
        }}
      >
        <section>
          <h3 id="fil">{'Modification demandée'}</h3>
          <textarea aria-label="Réponse" />
        </section>
      </JourneyShell>,
    )
    const status = q('.iv-journey__foot .iv-actionbar__count') as HTMLElement
    expect(status.textContent).toBe('Répondez d’abord à la demande de Léonie Barthès')
    expect(Boolean(q('.iv-journey__foot .iv-actionbar__next'))).toBe(false)
    const button = q('.iv-journey__next') as HTMLButtonElement
    expect(button.getAttribute('aria-disabled')).toBe('true')
    expect(button.getAttribute('aria-describedby')).toBe(status.id)
    act(() => button.click())
    expect(onClick).not.toHaveBeenCalled()
    expect(document.activeElement?.matches('textarea')).toBe(true)
  })
})
