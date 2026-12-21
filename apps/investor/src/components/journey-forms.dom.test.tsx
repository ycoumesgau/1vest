// Two of the journey's client forms in a DOM (happy-dom): INV-53's boxes when `core` answers a
// changed answer, and INV-52's message to the adviser, where it leads once `core` answered.

import { type DictationEngine, type DictationEvents, DictationProvider } from '@1vest/ui'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Done } from '@/lib/done'
import { type DeclarationGroup, Declarations, type DeclarationTexts } from './declarations'
import { ReasonDialog, type ReasonTexts } from './reason-dialog'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const push = vi.fn()
const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }))

let root: Root | undefined
beforeEach(() => {
  push.mockClear()
  refresh.mockClear()
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})

function mount(node: React.ReactNode) {
  act(() => root?.unmount())
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}

/** A promise the test settles when it chooses. */
function held<T>() {
  let settle: (value: T) => void = () => {}
  const promise = new Promise<T>((resolve) => {
    settle = resolve
  })
  return { promise, settle }
}

const typeIn = (field: HTMLTextAreaElement, text: string) =>
  act(() => {
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
    set?.call(field, text)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
const section = (key: string) => document.getElementById(`decl-${key}`) as HTMLElement
const badge = (key: string) => section(key).querySelector('.iv-box__head .iv-badge')?.textContent
const box = (key: string) =>
  [...section(key).querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].at(-1)

const TEXTS: DeclarationTexts = {
  title: 'Déclarations',
  intro: 'intro',
  risk: 'risque',
  progress: { one: '{{n}} groupe', other: '{{n}} groupes' },
  progressLabel: 'progression',
  state: { accepted: 'Accepté', next: 'À faire', todo: 'À venir', confirm: 'À confirmer' },
  accept: 'J’accepte',
  acceptFilled: 'J’ai vérifié ces réponses et j’accepte',
  more: 'Voir le détail',
  less: 'Masquer',
  failed: 'Échec',
  continueFailed: 'Échec',
  sof: {
    question: 'Origine',
    options: [{ code: 'savings', label: 'Épargne' }],
    detail: 'Détail',
    pick: 'Choisissez',
  },
  solicited: { question: 'Sollicité ?', yes: 'Oui', no: 'Non', answer: 'Répondez' },
}
const group = (key: string, accepted: boolean): DeclarationGroup => ({
  key,
  title: key,
  summary: key,
  statements: [],
  accepted,
})
const journey = {
  railTitle: 'Étapes',
  railLabel: 'Étapes',
  later: 'Plus tard',
  mobile: 'Mobile',
  next: 'Continuer',
  handoverTitle: 'Mobile',
  handoverBody: 'Mobile',
  close: 'Fermer',
}
const declarations = (
  groups: DeclarationGroup[],
  save: (answers: Record<string, unknown>) => Promise<Done & { accepted?: string[] }>,
  accept: (groups: string[]) => Promise<Done> = async () => ({ ok: true }),
) =>
  mount(
    <Declarations
      steps={[]}
      groups={groups}
      answers={{ sourceOfFunds: ['savings'], sourceOfFundsDetail: '', solicited: true }}
      next="/suite"
      accept={accept}
      save={save}
      texts={TEXTS}
      journey={journey}
      locale="fr"
    />,
  )

describe('INV-53 when core answers a changed answer', () => {
  it('unticks the group core withdrew, and only it', async () => {
    const saved = held<Done & { accepted?: string[] }>()
    declarations([group('tax', true), group('advice', true)], () => saved.promise)
    const no = [...section('advice').querySelectorAll<HTMLInputElement>('input[type="radio"]')][1]
    act(() => no?.click())
    await act(async () => saved.settle({ ok: true, accepted: ['tax'] }))
    expect(badge('advice')).toBe('À faire')
    expect(badge('tax')).toBe('Accepté')
  })

  it('keeps a tick made while the answer was saving', async () => {
    const saved = held<Done & { accepted?: string[] }>()
    declarations([group('source_of_funds', false)], () => saved.promise)
    const detail = section('source_of_funds').querySelector('textarea') as HTMLTextAreaElement
    typeIn(detail, 'Vente d’un appartement')
    act(() => detail.dispatchEvent(new FocusEvent('focusout', { bubbles: true })))
    await act(async () => box('source_of_funds')?.click())
    expect(badge('source_of_funds')).toBe('Accepté')
    // The save was asked before the tick: core's answer does not hold it yet.
    await act(async () => saved.settle({ ok: true, accepted: [] }))
    expect(badge('source_of_funds')).toBe('Accepté')
  })
})

describe('INV-53 a group the adviser filled for the client (D1 `DeclarationsConseiller`, #240)', () => {
  const filled = {
    ...group('source_of_funds', false),
    filledBy: 'Votre conseiller, Julien Abadie, a rempli ces réponses pour vous le 26/11/2026.',
  }

  it('reads « À confirmer », names the adviser and the day, and asks the client to check them', () => {
    declarations([group('risks', false), filled], async () => ({ ok: true }))
    expect(badge('source_of_funds')).toBe('À confirmer')
    expect(section('source_of_funds').querySelector('.iv-confirm__by')?.textContent).toBe(
      filled.filledBy,
    )
    // One group is the current one: the first left to accept, here group 1 (one outline).
    expect(section('source_of_funds').classList.contains('inv-decl--next')).toBe(false)
    expect(section('risks').classList.contains('inv-decl--next')).toBe(true)
    expect(section('source_of_funds').textContent?.includes('J’ai vérifié ces réponses')).toBe(true)
    expect(section('risks').querySelector('.iv-confirm__by')).toBe(null)
  })

  it('lists the piece the adviser filed, opening it in the documents', () => {
    declarations(
      [
        {
          ...filled,
          pieces: [
            {
              id: 'd-1',
              title: 'Attestation de vente',
              type: 'PDF',
              meta: 'Déposée le 26/11/2026 · PDF',
            },
          ],
        },
      ],
      async () => ({ ok: true }),
    )
    const row = section('source_of_funds').querySelector('a[href="/documents/d-1"]')
    expect(row?.textContent?.includes('Attestation de vente')).toBe(true)
    expect(row?.textContent?.includes('Déposée le 26/11/2026')).toBe(true)
  })

  it('shows no piece on a group not sent to confirm', () => {
    const piece = { id: 'd-1', title: 'Attestation de vente', type: 'PDF', meta: 'PDF' }
    declarations([{ ...group('source_of_funds', false), pieces: [piece] }], async () => ({
      ok: true,
    }))
    expect(section('source_of_funds').querySelector('a[href="/documents/d-1"]')).toBe(null)
  })

  it('reads the mark in a warning badge, and ties the tick to the line that names the adviser', () => {
    // Not the first group left: the tone comes from the mark alone.
    declarations([group('risks', false), filled], async () => ({ ok: true }))
    const tag = section('source_of_funds').querySelector('.iv-badge')
    expect(tag?.classList.contains('iv-badge--warning')).toBe(true)
    const by = section('source_of_funds').querySelector('.iv-confirm__by')
    const tick = box('source_of_funds')
    expect(
      Boolean(by?.id) &&
        (tick?.getAttribute('aria-describedby') ?? '').split(' ').includes(by?.id ?? ''),
    ).toBe(true)
  })

  it('is the client’s own once ticked: « Accepté », with no mark left', async () => {
    declarations([filled], async () => ({ ok: true }))
    await act(async () => box('source_of_funds')?.click())
    expect(badge('source_of_funds')).toBe('Accepté')
    expect(section('source_of_funds').querySelector('.iv-confirm__by')).toBe(null)
    expect(section('source_of_funds').textContent?.includes('J’ai vérifié ces réponses')).toBe(
      false,
    )
  })
})

const ASK: ReasonTexts = {
  ask: 'Demander une modification',
  title: 'Demander une modification',
  body: 'Dites à votre conseiller, Julien Abadie, ce que vous souhaitez changer.',
  message: 'Votre message à Julien Abadie',
  count: '{{n}} caractères sur 1 000',
  most: '1 000 caractères au plus',
  missing: 'Écrivez votre message avant de l’envoyer.',
  long: 'Votre message dépasse 1 000 caractères. Raccourcissez-le de {{n}} caractères.',
  note: 'En attendant, votre souscription n’est plus à signer.',
  send: 'Envoyer ma demande',
  retry: 'Réessayer l’envoi',
  cancel: 'Annuler',
  failedTitle: 'Votre demande n’est pas partie',
  failed: 'La connexion a été interrompue.',
}
const button = (name: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === name)

async function askWith(answer: Done, text = 'Le montant est 30 000 €.') {
  const send = vi.fn(async (_: string) => answer)
  mount(<ReasonDialog send={send} next="/souscriptions/o1" texts={ASK} locale="fr" />)
  act(() => button(ASK.ask)?.click())
  typeIn(document.querySelector('textarea') as HTMLTextAreaElement, text)
  await act(async () => button(ASK.send)?.click())
  return send
}
const shown = (text: string) => document.body.textContent?.includes(text) === true

describe('INV-52 « Demander une modification »', () => {
  it('sends the message and leads to the tracking', async () => {
    const send = await askWith({ ok: true })
    expect(send.mock.calls[0]?.[0]).toBe('Le montant est 30 000 €.')
    expect(push.mock.calls).toEqual([['/souscriptions/o1']])
  })

  it('leads to the tracking when the order is no longer open to it, never « Réessayez »', async () => {
    for (const status of [409, 403, 404, 401]) {
      push.mockClear()
      await askWith({ ok: false, status, error: 'wrong_status' })
      expect(push.mock.calls).toEqual([['/souscriptions/o1']])
      expect(shown(ASK.failed)).toBe(false)
    }
  })

  it('stays open on a failure, keeps the message, and offers to send it again', async () => {
    const send = await askWith({ ok: false, status: 502 })
    expect(push.mock.calls.length).toBe(0)
    expect(shown(ASK.failedTitle)).toBe(true)
    expect((document.querySelector('textarea') as HTMLTextAreaElement).value).toBe(
      'Le montant est 30 000 €.',
    )
    await act(async () => button(ASK.retry)?.click())
    expect(send.mock.calls.length).toBe(2)
  })

  it('says the field core refused', async () => {
    await askWith({ ok: false, status: 400, fields: { reason: 'required' } })
    expect(shown(ASK.missing)).toBe(true)
    await askWith({ ok: false, status: 400, fields: { reason: 'too_long' } })
    expect(shown('Votre message dépasse 1 000 caractères.')).toBe(true)
    expect(push.mock.calls.length).toBe(0)
  })

  it('never sends an empty message (D1 `MontantModificationVide`)', async () => {
    const send = await askWith({ ok: true }, '   ')
    expect(send.mock.calls.length).toBe(0)
    expect(shown(ASK.missing)).toBe(true)
    expect(shown(ASK.most)).toBe(true)
  })

  it('never sends a message over 1 000 characters, and says by how much (`Long`)', async () => {
    const send = await askWith({ ok: true }, 'a'.repeat(1028))
    expect(send.mock.calls.length).toBe(0)
    expect(shown('Raccourcissez-le de 28 caractères.')).toBe(true)
    // The count stays under the error (D0 v94 « erreur avec aide »).
    const under = [...document.querySelectorAll('.iv-textarea > p')].map((p) =>
      p.textContent?.replace(/\s/g, ' '),
    )
    expect(under).toEqual([
      'Votre message dépasse 1 000 caractères. Raccourcissez-le de 28 caractères.',
      '1 028 caractères sur 1 000',
    ])
  })

  it('counts the characters as the message is written', async () => {
    mount(<ReasonDialog send={vi.fn()} next="/souscriptions/o1" texts={ASK} locale="fr" />)
    act(() => button(ASK.ask)?.click())
    expect(shown(ASK.most)).toBe(true)
    typeIn(document.querySelector('textarea') as HTMLTextAreaElement, 'Bonjour')
    expect(shown('7 caractères sur 1 000')).toBe(true)
  })
})

describe('INV-52 the dialog again, and the dictation', () => {
  it('reopens with no error left from the last try', async () => {
    await askWith({ ok: false, status: 502 })
    expect(shown(ASK.failed)).toBe(true)
    act(() => button(ASK.cancel)?.click())
    act(() => button(ASK.ask)?.click())
    expect(shown(ASK.failed)).toBe(false)
    expect(button(ASK.send)).toBeDefined()
  })

  it('sends the dictation’s last words with the message (D0 v90)', async () => {
    const heard: { on?: DictationEvents } = {}
    const engine: DictationEngine = (on) => {
      heard.on = on
      // Stopped, the recognition still gives its last phrase, then ends.
      return () =>
        setTimeout(() => {
          on.words('et la date.')
          on.end()
        }, 0)
    }
    const send = vi.fn(async (_: string) => ({ ok: true }) as Done)
    mount(
      <DictationProvider engine={engine}>
        <ReasonDialog send={send} next="/souscriptions/o1" texts={ASK} locale="fr" />
      </DictationProvider>,
    )
    act(() => button(ASK.ask)?.click())
    typeIn(document.querySelector('textarea') as HTMLTextAreaElement, 'Le montant')
    act(() => (document.querySelector('button.iv-dictate') as HTMLButtonElement).click())
    expect(heard.on).toBeDefined()
    await act(async () => button(ASK.send)?.click())
    await act(async () => new Promise((r) => setTimeout(r, 10)))
    expect(send.mock.calls[0]?.[0]).toBe('Le montant et la date.')
  })
})

describe('INV-34 « Annuler ma souscription » before the signature (D1 v174 `SuiviAnnuler`)', () => {
  const CANCEL: ReasonTexts = {
    ...ASK,
    ask: 'Annuler ma souscription',
    title: 'Annuler votre souscription ?',
    send: 'Annuler ma souscription',
    cancel: 'Garder ma souscription',
    retry: 'Réessayer',
    missing: 'Dites-nous pourquoi vous annulez votre souscription.',
  }
  const open = (send: (reason: string) => Promise<Done>) => {
    mount(
      <ReasonDialog
        send={send}
        next="/souscriptions/o1"
        texts={CANCEL}
        trigger="link"
        danger
        rows={4}
        locale="fr"
      />,
    )
    const link = button(CANCEL.ask)
    expect(link?.className).toBe('iv-link iv-t-footnote')
    act(() => link?.click())
  }
  const write = () =>
    [...document.querySelectorAll<HTMLButtonElement>('[role="alertdialog"] button')].find(
      (b) => b.textContent?.trim() === CANCEL.send,
    )

  it('opens from a link, writes as « danger », and asks for a reason first', async () => {
    const send = vi.fn(async (_: string) => ({ ok: true }) as Done)
    open(send)
    // A destructive confirmation: an alert dialog (the kit's `Dialog`).
    expect(document.querySelector('[role="dialog"]')).toBe(null)
    expect(write()?.className.includes('iv-button--danger')).toBe(true)
    expect(document.querySelector('textarea')?.getAttribute('rows')).toBe('4')
    await act(async () => write()?.click())
    expect(send.mock.calls.length).toBe(0)
    expect(shown(CANCEL.missing)).toBe(true)
    typeIn(document.querySelector('textarea') as HTMLTextAreaElement, 'Je préfère attendre.')
    await act(async () => write()?.click())
    expect(send.mock.calls[0]?.[0]).toBe('Je préfère attendre.')
    expect(push.mock.calls).toEqual([['/souscriptions/o1']])
  })

  it('keeps the reason on a failure and offers « Réessayer » (`SuiviAnnulerEchec`)', async () => {
    open(vi.fn(async () => ({ ok: false, status: 502 }) as Done))
    typeIn(document.querySelector('textarea') as HTMLTextAreaElement, 'Je préfère attendre.')
    await act(async () => write()?.click())
    expect(shown(CANCEL.failedTitle)).toBe(true)
    expect(button(CANCEL.retry)?.className.includes('iv-button--danger')).toBe(true)
  })
})
