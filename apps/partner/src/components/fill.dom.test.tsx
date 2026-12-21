// @vitest-environment happy-dom
// #183 (D2 PAR-33-remplir and PAR-33 state 9): the adviser fills the origin of the funds for the
// client, the document first, then sends the answers to the client, who accepts them alone.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

const push = vi.hoisted(() => vi.fn())
vi.mock('../lib/upload-actions', () => ({
  prepareDocument: vi.fn(async () => ({ error: 'unavailable' })),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

const { FillForm } = await import('./fill-form')
const { TrackActions } = await import('./tracking')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  push.mockClear()
})

type Act = ReturnType<typeof vi.fn<(state: unknown, form: FormData) => Promise<unknown>>>

function mount(
  over: Omit<Partial<Parameters<typeof FillForm>[0]>, 'action' | 'send'> & {
    action?: Act
    send?: Act
  } = {},
) {
  // A second call draws again in the same root, as the server's new render after a redirect.
  if (!root) {
    document.body.innerHTML = '<div class="iv-app"></div>'
    root = createRoot(document.body.lastElementChild as HTMLElement)
  }
  const { action, send, ...rest } = over
  const props = {
    steps: [{ label: 'Déclarations', state: 'current' as const }],
    railTitle: 'Parcours de Florent Vételay',
    id: 'o1',
    holderId: 'h1',
    name: 'Florent Vételay',
    female: false,
    initial: { sources: [], detail: '' },
    saved: null,
    saveId: null,
    canSend: true,
    footnote: 'Note',
    today: '2026-11-26',
    locale: 'fr' as const,
    ...rest,
    action: (action ?? vi.fn(async () => null)) as never,
    send: (send ?? vi.fn(async () => null)) as never,
    drop: rest.drop ?? vi.fn(async () => ({ ok: false as const, error: 'plain' as const })),
  }
  act(() => root?.render(<FillForm {...props} />))
}
const q = (s: string) => document.querySelector(s)
const text = (s: string) => q(s)?.textContent ?? ''
const settle = () =>
  act(async () => {
    await new Promise((done) => setTimeout(done, 0))
  })
async function click(selector: string) {
  await act(async () => {
    ;(q(selector) as HTMLElement).click()
  })
  await settle()
}
const button = (label: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)

describe('PAR-33-remplir, the group to fill', () => {
  it('lists what the client fills alone, each « Réservé au client »', () => {
    mount()
    const rows = [...document.querySelectorAll('.par-alone li')].map((li) => li.textContent)
    expect(rows).toEqual([
      '1. Risques et duréeRéservé au client',
      '2. DocumentsRéservé au client',
      '3. FraisRéservé au client',
      '4. FiscalitéRéservé au client',
      '6. Conseil reçuRéservé au client',
    ])
    expect(text('.iv-banner')).toContain('Vous préparez pour Florent Vételay')
  })

  it('asks the origin of the document and its date only once a document is dropped', async () => {
    mount()
    expect(q('select[name="origin"]')).toBe(null)
    const input = q('.iv-drop input[type="file"]') as HTMLInputElement
    const file = new File(['%PDF'], 'attestation.pdf', { type: 'application/pdf' })
    Object.defineProperty(input, 'files', { value: [file], configurable: true })
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    const origins = [...document.querySelectorAll('select[name="origin"] option')].map(
      (o) => o.textContent,
    )
    expect(origins).toEqual([
      'Choisissez',
      'Remise en rendez-vous',
      'Reçue par e-mail',
      'Reçue par courrier',
      'Déposée par le client',
    ])
    expect((q('input[name="receivedOn"]') as HTMLInputElement).max).toBe('2026-11-26')
  })

  it('keeps the send locked while the group is not saved', () => {
    mount()
    expect(text('.iv-actionbar__count')).toBe('Encore 1 groupe à enregistrer')
    expect(text('.iv-actionbar__next')).toBe('Suivant\u00a0: Origine des fonds')
    expect(q('.iv-actionbar__next')?.getAttribute('href')).toBe('#origine-des-fonds')
    expect(q('.iv-journey__next')?.getAttribute('aria-disabled')).toBe('true')
  })

  it('saves the origins ticked and the details, without a document', async () => {
    const action: Act = vi.fn(async () => null)
    mount({ action })
    await click('input[value="property_sale"]')
    await act(async () => {
      ;(q('form') as HTMLFormElement).dispatchEvent(
        new Event('submit', { bubbles: true, cancelable: true }),
      )
    })
    await settle()
    const sent = action.mock.calls.at(-1)?.[1]
    expect(sent?.getAll('sourceOfFunds')).toEqual(['property_sale'])
    expect(sent?.get('evidenceId')).toBe(null)
  })

  it('goes back to the order on « Annuler » when nothing was saved', async () => {
    mount()
    await act(async () => button('Annuler')?.click())
    expect(push).toHaveBeenCalledWith('/souscriptions/o1')
  })
})

describe('PAR-33 state 9, the answers saved', () => {
  const saved = {
    saveId: 'f1',
    initial: { sources: ['property_sale'], detail: 'Vente d’un bien, le 15/10/2026.' },
    saved: {
      by: 'Saisi par vous le 26/11/2026, d’après attestation.pdf reçue par e-mail. À accepter par Florent Vételay.',
    },
  }

  it('reads as a card « À confirmer », with who entered it', () => {
    mount(saved)
    expect(text('.iv-confirm .iv-badge')).toBe('À confirmer')
    expect(text('.iv-confirm__by')).toContain('reçue par e-mail')
    expect(text('.iv-confirm .iv-kv')).toContain('Cession immobilière')
    expect(q('select[name="origin"]')).toBe(null)
  })

  it('says all is ready, and sends to the client', async () => {
    const send: Act = vi.fn(async () => null)
    mount({ ...saved, send })
    expect(text('.iv-actionbar__count')).toBe('Tout est prêt')
    expect(text('.iv-actionbar__status')).toContain(
      'Florent Vételay vérifie ces réponses et les accepte lui-même',
    )
    expect(q('.iv-journey__next')?.getAttribute('aria-disabled')).toBe(null)
    await click('.iv-journey__next')
    expect(send.mock.calls.at(-1)?.[1]?.get('id')).toBe('o1')
  })

  it('shows the card once the page is drawn again after « Enregistrer »', () => {
    mount()
    expect(text('.iv-actionbar__count')).toBe('Encore 1 groupe à enregistrer')
    mount(saved)
    expect(text('.iv-actionbar__count')).toBe('Tout est prêt')
    expect(text('.iv-confirm .iv-badge')).toBe('À confirmer')
  })

  it('opens the form again on « Modifier », and « Annuler » closes it', async () => {
    mount(saved)
    await act(async () => button('Modifier')?.click())
    expect((q('input[value="property_sale"]') as HTMLInputElement).checked).toBe(true)
    expect(text('.iv-actionbar__count')).toBe('Encore 1 groupe à enregistrer')
    await act(async () => button('Annuler')?.click())
    expect(text('.iv-confirm .iv-badge')).toBe('À confirmer')
    expect(push.mock.calls.length).toBe(0)
  })

  it('shows the card again after a second saving of the same day', async () => {
    mount(saved)
    await act(async () => button('Modifier')?.click())
    expect(text('.iv-actionbar__count')).toBe('Encore 1 groupe à enregistrer')
    mount({ ...saved, saveId: 'f2', initial: { sources: ['savings'], detail: '' } })
    expect(text('.iv-actionbar__count')).toBe('Tout est prêt')
    expect(text('.iv-confirm .iv-kv')).toContain('Épargne')
  })

  it('lets go of the document filed once saved: « Modifier » offers the drop zone again', async () => {
    mount()
    const input = q('.iv-drop input[type="file"]') as HTMLInputElement
    const file = new File(['%PDF'], 'attestation.pdf', { type: 'application/pdf' })
    Object.defineProperty(input, 'files', { value: [file], configurable: true })
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(q('.iv-drop')).toBe(null)
    mount(saved)
    await act(async () => button('Modifier')?.click())
    expect(q('.iv-drop') === null).toBe(false)
    expect(q('select[name="origin"]')).toBe(null)
  })

  it('« Annuler » after « Modifier » forgets the ticks changed meanwhile', async () => {
    mount(saved)
    await act(async () => button('Modifier')?.click())
    await click('input[value="property_sale"]')
    expect((q('input[value="property_sale"]') as HTMLInputElement).checked).toBe(false)
    await act(async () => button('Annuler')?.click())
    await act(async () => button('Modifier')?.click())
    expect((q('input[value="property_sale"]') as HTMLInputElement).checked).toBe(true)
  })

  it('says when it was sent, and offers no send core does not offer', () => {
    mount({ ...saved, canSend: false, sentLine: 'Envoyé à Florent Vételay le 26/11/2026 à 11:26' })
    expect(text('.iv-actionbar__status')).toContain('Envoyé à Florent Vételay le 26/11/2026')
    expect(q('.iv-journey__next')).toBe(null)
  })
})

describe('PAR-33 state 1, « Autres actions »', () => {
  function menu(fillHref: string | null, female = false) {
    document.body.innerHTML = '<div class="iv-app"></div>'
    root = createRoot(document.body.lastElementChild as HTMLElement)
    act(() =>
      root?.render(
        <TrackActions
          id="o1"
          name="Camille Vasseur"
          female={female}
          summary=""
          answerHref={null}
          fillHref={fillHref}
          canSendBack
          canCancel
          sendBack={async () => null}
          cancel={async () => null}
          locale="fr"
        />,
      ),
    )
  }
  const entries = () =>
    [...document.querySelectorAll('[role="menuitem"]')].map((e) => e.textContent?.trim())

  it('offers « Remplir pour la cliente » first, and opens the journey', async () => {
    menu('/souscriptions/o1/remplir', true)
    await click('.par-more button')
    expect(entries()).toEqual([
      'Remplir pour la cliente',
      'Renvoyer avec un message',
      'Annuler la souscription',
    ])
    await click('[role="menuitem"]')
    expect(push).toHaveBeenCalledWith('/souscriptions/o1/remplir')
  })

  it('does not offer it when the order does not allow it', async () => {
    menu(null)
    await click('.par-more button')
    expect(entries().includes('Remplir pour le client')).toBe(false)
  })
})
