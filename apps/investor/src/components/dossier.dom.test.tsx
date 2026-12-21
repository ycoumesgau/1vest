// INV-101 in a DOM (happy-dom): the bank card opened in place (D1 v219 `DossierCompte`), the RIB
// read by `core`, the code (`DossierCompteCode`, v223 `DossierCompteCodeEtats`), the account
// sent for checking (`DossierCompteEnvoye`, v223 `DossierCompteSansPrelevement`), and « Tout est
// exact » over the cards.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DossierCard } from '../lib/dossier'
import { Dossier, type DossierActions, type DossierTexts } from './dossier'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const refresh = vi.fn()
const push = vi.fn()
const replace = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh, replace }) }))

class FakeXhr {
  status = 200
  upload: { onprogress: ((e: ProgressEvent) => void) | null } = { onprogress: null }
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  open() {}
  setRequestHeader() {}
  send() {
    queueMicrotask(() => this.onload?.())
  }
}

let root: Root | undefined
const rerender = { on: false }
const realXhr = globalThis.XMLHttpRequest
beforeEach(() => {
  refresh.mockClear()
  push.mockClear()
  globalThis.XMLHttpRequest = FakeXhr as unknown as typeof XMLHttpRequest
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  rerender.on = false
  document.body.innerHTML = ''
  globalThis.XMLHttpRequest = realXhr
})

const DOC = '3f2b8c1e-0d4a-4b7e-9a51-6c2d8e7f1a90'

const TEXTS: DossierTexts = {
  barTitle: 'Rien n’a changé ?',
  bar: '« Tout est exact » confirme de nouveau vos 2 blocs, ensemble.',
  barFailed: 'Votre confirmation n’a pas pu être enregistrée. Réessayez.',
  debit: {
    title: 'Un prélèvement est prévu sur votre compte actuel',
    body: '20 400,00 € le mardi 01/12/2026.',
  },
  read: 'IBAN et titulaire lus sur votre document',
  readPartly: 'Vérifiez les champs que nous n’avons pas pu lire',
  reading: 'Bien reçu',
  iban: 'Nouvel IBAN',
  ibanShown: 'Nouvel IBAN (fictif)',
  ibanHelp: 'IBAN fictif. Il remplace FR76 0000 DEMO 0000 0000 0000 017.',
  ibanShownPlain: 'Nouvel IBAN',
  ibanHelpPlain: 'Il remplace FR76 0000 DEMO 0000 0000 0000 017.',
  ibanError: 'Cet IBAN n’est pas valide.',
  bic: 'BIC',
  bicError: 'Un BIC compte 8 ou 11 caractères.',
  holder: 'Titulaire du compte',
  holderError: 'Saisissez le nom du titulaire.',
  replaces: 'Il remplace FR76 0000 DEMO 0000 0000 0000 017',
  lock: 'Ce changement est confirmé par un code.',
  ask: 'Recevoir le code par e-mail',
  askFailed: 'Le code n’a pas pu être envoyé.',
  codeLabel: 'Code reçu par e-mail',
  sent: 'Code envoyé à {{to}}, valable 10 minutes. Trois essais.',
  resend: 'Renvoyer le code',
  wrong: {
    one: 'Code incorrect. Il vous reste 1 essai.',
    other: 'Code incorrect. Il vous reste {{n}} essais.',
  },
  attempts: { title: 'Trois codes incorrects', body: 'Votre compte actuel ne change pas.' },
  expired: { title: 'Ce code n’est plus valable', body: 'Un code est valable 10 minutes.' },
  confirm: 'Confirmer le changement',
  back: 'Retour',
  cancel: 'Annuler',
  failed: 'Le changement n’a pas pu être enregistré.',
  edit: 'Modifier',
  done: {
    title: 'Votre nouveau compte est en cours de contrôle',
    body: 'Le prélèvement prévu le 01/12/2026 est suspendu.',
    plain: 'Nos équipes le vérifient avant de l’utiliser, et vous préviennent.',
    payment: 'Voir votre règlement',
  },
  piece: {
    drop: 'Glissez ici votre RIB',
    over: 'Déposez',
    hint: 'PDF, JPEG, PNG ou HEIC',
    phone: 'Photo avec mon téléphone',
    camera: 'Prendre une photo',
    received: 'Bien reçu',
    kept: 'Conservé',
    failed: 'L’envoi n’a pas pu aboutir.',
    type: 'Format refusé',
    size: 'Trop lourd',
  },
  entered: {
    action: 'Confirmer avec un code',
    note: 'Votre compte actuel reste utilisé tant que le nouveau n’est pas confirmé par vous.',
    confirm: 'Confirmer le nouveau compte',
    debit: 'Le mandat sur votre ancien compte a pris fin.',
    refused: {
      badge: 'Non confirmé',
      title: 'Ce compte ne peut pas être confirmé',
      body: 'Son IBAN n’a pas passé nos contrôles.',
      action: 'Saisir mon nouveau compte',
    },
    confirmed: {
      title: 'Votre nouveau compte est confirmé',
      body: 'Votre souscription vous attend.',
      resume: 'Reprendre ma souscription',
    },
  },
}

const CARDS: DossierCard[] = [
  {
    id: 'c-identity',
    title: 'Identité',
    blockIds: ['b-identity'],
    status: { tone: 'success', label: 'À jour' },
    confirmedOn: '12/03/2026',
    items: [{ label: 'Nom et prénoms', value: 'Madame Camille VASSEUR' }],
  },
  {
    id: 'c-bank',
    title: 'Coordonnées bancaires',
    blockIds: ['b-bank'],
    status: { tone: 'success', label: 'À jour' },
    confirmedOn: '12/03/2026',
    items: [{ label: 'IBAN (fictif)', value: 'FR76 0000 DEMO 0000 0000 0000 017' }],
    bank: true,
  },
]

// Visibly fictitious, as the demo's IBANs are (ADR `2026-11-30-file-fields.md`): « 00 » and zeros.
const NEW_IBAN = 'FR0000000000000000000000000'
const NEW_GROUPED = 'FR00 0000 0000 0000 0000 0000 000'
/** An IBAN whose check digits hold (the banks' published example): not labelled fictitious. */
const REAL_SHAPED = 'FR7630006000011234567890189'
const UPDATE = '/profil/dossier/mise-a-jour'

const actionsWith = (over: Partial<DossierActions> = {}): DossierActions => ({
  read: vi.fn(async () => ({
    ok: true as const,
    reading: { iban: NEW_IBAN, bic: 'DEMOFRPPXXX', accountHolder: 'Camille VASSEUR', read: 3 },
  })),
  ask: vi.fn(async () => ({ ok: true as const, to: 'c•••••@exemple.fr' })),
  change: vi.fn(async () => ({
    ok: true as const,
    suspended: [{ subscriptionId: 'sub-1', reference: 'SOUS-1', fundName: 'VCE 3' }],
  })),
  confirm: vi.fn(async () => ({ ok: true })),
  confirmEntered: vi.fn(async () => ({ ok: true as const })),
  send: {
    prepare: vi.fn(async () => ({ ok: true, key: `holders/h/${DOC}`, url: 'https://bucket/put' })),
    file: vi.fn(async ({ name }: { name: string }) => ({ ok: true, id: DOC, title: name })),
  },
  ...over,
})

/** A promise the test settles itself: a call of `core` still on its way. */
function later<T>() {
  let settle: (value: T) => void = () => undefined
  const promise = new Promise<T>((resolve) => {
    settle = resolve
  })
  return { promise, settle }
}

function mount(
  actions: DossierActions,
  debit = true,
  canConfirm = true,
  cards: DossierCard[] = CARDS,
  entered: { title: string; body: string } | null = null,
  askOnArrival = false,
  returnTo: string | null = null,
  renew: { open: () => Promise<{ ok: boolean }>; failed: string } | null = null,
  situation: {
    open: () => Promise<{ ok: boolean; status?: number }>
    href: string
    failed: string
  } | null = null,
  edits: Record<string, string> = {},
  held = false,
  frozen = false,
  tax: {
    open: () => Promise<{ ok: boolean; status?: number }>
    href: string
    failed: string
  } | null = null,
) {
  // `rerender`: the same page, its state kept, with new props (a refresh of the server's).
  if (!rerender.on) {
    document.body.innerHTML = '<div></div>'
    root = createRoot(document.body.lastElementChild as HTMLElement)
  }
  act(() =>
    root?.render(
      <Dossier
        head={<h2 id="h-blocs">Les blocs de votre dossier</h2>}
        entered={entered}
        askOnArrival={askOnArrival}
        returnTo={returnTo}
        cards={cards}
        canConfirm={canConfirm}
        bannerAction={false}
        updateHref={UPDATE}
        renew={renew}
        situation={situation}
        tax={tax}
        edits={edits}
        held={held}
        frozen={frozen}
        plannedDebitOn={debit ? { date: '2026-12-01', subscriptionId: 'sub-1' } : null}
        texts={debit ? TEXTS : { ...TEXTS, debit: null }}
        actions={actions}
        locale="fr"
      />,
    ),
  )
}

const text = () => document.body.textContent ?? ''
const field = (id: string) => document.getElementById(id) as HTMLInputElement | null
const button = (name: string) =>
  [...document.querySelectorAll('button')].find(
    (b) => b.textContent === name || b.getAttribute('aria-label') === name,
  ) as HTMLButtonElement | undefined
const click = async (name: string) => {
  await act(async () => button(name)?.click())
  for (let i = 0; i < 5; i += 1) await act(async () => undefined)
}
/** A button of one card, by the card's title id. */
const inCard = (id: string, name: string) =>
  [...(document.getElementById(id)?.closest('section')?.querySelectorAll('button') ?? [])].find(
    (b) => b.textContent === name,
  ) as HTMLButtonElement | undefined
const settle = async () => {
  for (let i = 0; i < 5; i += 1) await act(async () => undefined)
}
const openBank = async () => {
  await act(async () => inCard('c-bank', 'Modifier')?.click())
  await settle()
}
const offButton = (name: string) => button(name)?.getAttribute('aria-disabled') === 'true'
const chooseRib = async () => {
  const input = document.querySelector('.iv-drop > input[type=file]') as HTMLInputElement
  const file = new File(['%PDF-1.7'], 'rib-vasseur-2026.pdf', { type: 'application/pdf' })
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  for (let i = 0; i < 8; i += 1) await act(async () => undefined)
}
const toCode = async (actions: DossierActions) => {
  mount(actions)
  await openBank()
  await chooseRib()
  await click('Recevoir le code par e-mail')
}
const typeCode = (code: string) =>
  act(() => {
    const boxes = [...document.querySelectorAll('.iv-otp input')] as HTMLInputElement[]
    const first = boxes[0] as HTMLInputElement
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(first, code)
    first.dispatchEvent(new Event('input', { bubbles: true }))
  })

describe('INV-101 the change of bank account (D1 v219 `DossierCompte`)', () => {
  it('opens the bank card only, with the debit it suspends and the RIB first', async () => {
    mount(actionsWith())
    expect(button('Tout est exact')?.className.includes('iv-button--primary')).toBe(true)
    // Every other card's « Modifier » leads to INV-106 « Mise à jour » (lot 9), as drawn.
    await act(async () => inCard('c-identity', 'Modifier')?.click())
    expect(push).toHaveBeenCalledWith(UPDATE)
    expect(inCard('c-identity', 'Modifier')?.className.includes('iv-button--tertiary')).toBe(true)
    await openBank()
    expect(text().includes('Un prélèvement est prévu sur votre compte actuel')).toBe(true)
    expect(text().includes('Glissez ici votre RIB')).toBe(true)
    // At the desk outside a journey, no handover to the phone.
    expect(button('Photo avec mon téléphone')).toBe(undefined)
    expect(field('inv-dossier-iban')).toBe(null)
    expect(offButton('Recevoir le code par e-mail')).toBe(true)
    // « Tout est exact » stays, second to the open card's own button (v223 `DossierCompte`).
    expect(button('Tout est exact')?.className.includes('iv-button--secondary')).toBe(true)
  })

  it('opens without the warning when no debit is planned (v223 `DossierCompteSansPrelevement`)', async () => {
    mount(actionsWith(), false)
    await openBank()
    expect(text().includes('Un prélèvement est prévu')).toBe(false)
  })

  it('reads the RIB, fills the fields, and asks the code once they hold', async () => {
    const actions = actionsWith()
    mount(actions)
    await openBank()
    await chooseRib()
    expect(actions.read).toHaveBeenCalledWith(DOC)
    expect(text().includes('IBAN et titulaire lus sur votre document')).toBe(true)
    expect(field('inv-dossier-iban')?.value).toBe(NEW_GROUPED)
    expect(field('inv-dossier-bic')?.readOnly).toBe(true)
    expect(field('inv-dossier-holder')?.value).toBe('Camille VASSEUR')
    expect(offButton('Recevoir le code par e-mail')).toBe(false)
    await click('Recevoir le code par e-mail')
    expect(actions.ask).toHaveBeenCalledTimes(1)
    expect(text().includes('Code envoyé à c•••••@exemple.fr')).toBe(true)
    expect(text().includes('Il remplace FR76 0000 DEMO 0000 0000 0000 017')).toBe(true)
    expect(offButton('Confirmer le changement')).toBe(true)
  })

  it('says « fictif » only of a fictitious IBAN: one she typed is named as it is', async () => {
    mount(
      actionsWith({
        read: vi.fn(async () => ({
          ok: true as const,
          reading: {
            iban: REAL_SHAPED,
            bic: 'BNPAFRPPXXX',
            accountHolder: 'Camille VASSEUR',
            read: 3,
          },
        })),
      }),
    )
    await openBank()
    await chooseRib()
    expect(text().includes('IBAN fictif')).toBe(false)
    expect(text().includes('Il remplace FR76 0000 DEMO 0000 0000 0000 017')).toBe(true)
    await click('Recevoir le code par e-mail')
    const terms = [...document.querySelectorAll('dt')].map((d) => d.textContent)
    expect(terms.includes('Nouvel IBAN')).toBe(true)
    expect(terms.includes('Nouvel IBAN (fictif)')).toBe(false)
  })

  it('leaves a field it could not read to her, and holds the code until it is whole', async () => {
    mount(
      actionsWith({
        read: vi.fn(async () => ({
          ok: true as const,
          reading: { iban: NEW_IBAN, bic: null, accountHolder: null, read: 1 },
        })),
      }),
    )
    await openBank()
    await chooseRib()
    expect(text().includes('Vérifiez les champs que nous n’avons pas pu lire')).toBe(true)
    expect(field('inv-dossier-bic')?.readOnly).toBe(false)
    expect(offButton('Recevoir le code par e-mail')).toBe(true)
  })

  it('says a wrong code and what is left, then the account sent for checking', async () => {
    let calls = 0
    const change = vi.fn(async () => {
      calls += 1
      return calls === 1
        ? { ok: false as const, code: 'invalid' }
        : {
            ok: true as const,
            suspended: [{ subscriptionId: 'sub-1', reference: 'SOUS-1', fundName: 'VCE 3' }],
          }
    })
    mount(actionsWith({ change }))
    await openBank()
    await chooseRib()
    await click('Recevoir le code par e-mail')
    typeCode('471903')
    await click('Confirmer le changement')
    expect(change).toHaveBeenCalledWith({
      iban: NEW_GROUPED,
      bic: 'DEMOFRPPXXX',
      accountHolder: 'Camille VASSEUR',
      documentId: DOC,
      code: '471903',
    })
    expect(text().includes('Code incorrect. Il vous reste 2 essais.')).toBe(true)
    // The same code again is held (v223): a new one must be typed.
    expect(offButton('Confirmer le changement')).toBe(true)
    typeCode('471904')
    await click('Confirmer le changement')
    expect(text().includes('Votre nouveau compte est en cours de contrôle')).toBe(true)
    expect(text().includes('Le prélèvement prévu le 01/12/2026 est suspendu.')).toBe(true)
    const link = [...document.querySelectorAll('a')].find(
      (a) => a.textContent === 'Voir votre règlement',
    )
    expect(link?.getAttribute('href')).toBe('/souscriptions/sub-1/reglement')
    expect(refresh).toHaveBeenCalled()
    expect(field('inv-dossier-iban')).toBe(null)
  })

  it('says three wrong codes and an expired one, with the button held (v223 `DossierCompteCodeEtats`)', async () => {
    for (const refused of ['attempts', 'expired'] as const) {
      mount(actionsWith({ change: vi.fn(async () => ({ ok: false as const, code: refused })) }))
      await openBank()
      await chooseRib()
      await click('Recevoir le code par e-mail')
      typeCode('471903')
      await click('Confirmer le changement')
      expect(
        text().includes(
          refused === 'attempts' ? 'Trois codes incorrects' : 'Ce code n’est plus valable',
        ),
      ).toBe(true)
      expect(offButton('Confirmer le changement')).toBe(true)
      act(() => root?.unmount())
      root = undefined
    }
  })

  it('without a debit suspended, the banner says only the check', async () => {
    // A debit planned that `core` did not suspend is not said to be.
    mount(actionsWith({ change: vi.fn(async () => ({ ok: true as const, suspended: [] })) }))
    await openBank()
    await chooseRib()
    await click('Recevoir le code par e-mail')
    typeCode('471903')
    await click('Confirmer le changement')
    expect(
      text().includes('Nos équipes le vérifient avant de l’utiliser, et vous préviennent.'),
    ).toBe(true)
    expect(text().includes('Voir votre règlement')).toBe(false)
  })
  it('asks a new code after an expired one: the code field comes back, three tries again', async () => {
    const actions = actionsWith({
      change: vi.fn(async () => ({ ok: false as const, code: 'expired' })),
    })
    await toCode(actions)
    typeCode('471903')
    await click('Confirmer le changement')
    expect(text().includes('Ce code n’est plus valable')).toBe(true)
    expect(document.querySelector('.iv-otp')).toBe(null)
    await click('Renvoyer le code')
    expect(actions.ask).toHaveBeenCalledTimes(2)
    expect(text().includes('Ce code n’est plus valable')).toBe(false)
    expect(document.querySelector('.iv-otp') !== null).toBe(true)
    expect(text().includes('Code incorrect')).toBe(false)
  })

  it('says the last try in the singular', async () => {
    await toCode(
      actionsWith({ change: vi.fn(async () => ({ ok: false as const, code: 'invalid' })) }),
    )
    for (const typed of ['471903', '471904']) {
      typeCode(typed)
      await click('Confirmer le changement')
    }
    expect(text().includes('Code incorrect. Il vous reste 1 essai.')).toBe(true)
  })

  it('holds « Renvoyer le code » and « Retour » while the change is on its way', async () => {
    const answer = later<{ ok: false; code: string }>()
    const actions = actionsWith({ change: vi.fn(() => answer.promise) })
    await toCode(actions)
    typeCode('471903')
    await act(async () => button('Confirmer le changement')?.click())
    expect(button('Renvoyer le code')?.disabled).toBe(true)
    expect(offButton('Retour')).toBe(true)
    await act(async () => button('Retour')?.click())
    expect(document.querySelector('.iv-otp') !== null).toBe(true)
    await act(async () => answer.settle({ ok: false, code: 'invalid' }))
    await settle()
    expect(text().includes('Code incorrect. Il vous reste 2 essais.')).toBe(true)
    expect(button('Renvoyer le code')?.disabled).toBe(false)
  })

  it('says a code that could not be sent, and a change that could not be made', async () => {
    mount(actionsWith({ ask: vi.fn(async () => ({ ok: false as const })) }))
    await openBank()
    await chooseRib()
    await click('Recevoir le code par e-mail')
    expect(text().includes('Le code n’a pas pu être envoyé.')).toBe(true)
    expect(document.querySelector('.iv-otp')).toBe(null)
    act(() => root?.unmount())
    root = undefined
    await toCode(actionsWith({ change: vi.fn(async () => ({ ok: false as const })) }))
    typeCode('471903')
    await click('Confirmer le changement')
    expect(text().includes('Le changement n’a pas pu être enregistré.')).toBe(true)
    expect(text().includes('Code incorrect')).toBe(false)
  })

  it('leaves every field to her when the RIB could not be read', async () => {
    mount(actionsWith({ read: vi.fn(async () => ({ ok: false as const })) }))
    await openBank()
    await chooseRib()
    expect(text().includes('Vérifiez les champs que nous n’avons pas pu lire')).toBe(true)
    expect([field('inv-dossier-iban')?.value, field('inv-dossier-holder')?.value]).toEqual(['', ''])
    expect(field('inv-dossier-bic')?.readOnly).toBe(false)
  })

  it('leaves a misread BIC to her to type again', async () => {
    mount(
      actionsWith({
        read: vi.fn(async () => ({
          ok: true as const,
          reading: { iban: NEW_IBAN, bic: 'DEMO-FR', accountHolder: 'Camille VASSEUR', read: 3 },
        })),
      }),
    )
    await openBank()
    await chooseRib()
    expect(field('inv-dossier-bic')?.readOnly).toBe(false)
  })
})

describe('INV-101 « Tout est exact » (D1 v219 `Dossier`)', () => {
  it('confirms every card again in one gesture, and says it on each', async () => {
    const actions = actionsWith()
    mount(actions)
    await click('Tout est exact')
    expect(actions.confirm).toHaveBeenCalledTimes(1)
    expect(text().split('Confirmé par vous à l’instant').length - 1).toBe(2)
    expect(refresh).toHaveBeenCalled()
  })

  it('takes one click while it is on its way, and none once made', async () => {
    const answer = later<{ ok: boolean }>()
    const confirm = vi.fn(() => answer.promise)
    mount(actionsWith({ confirm }))
    await act(async () => button('Tout est exact')?.click())
    await act(async () => button('Tout est exact')?.click())
    expect(confirm).toHaveBeenCalledTimes(1)
    await act(async () => answer.settle({ ok: true }))
    await settle()
    await act(async () => button('Tout est exact')?.click())
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(offButton('Tout est exact')).toBe(true)
  })

  it('says a confirmation that could not be made, and lets her try again', async () => {
    const confirm = vi.fn(async () => ({ ok: false }))
    mount(actionsWith({ confirm }))
    await click('Tout est exact')
    expect(text().includes('Votre confirmation n’a pas pu être enregistrée. Réessayez.')).toBe(true)
    expect(text().includes('Confirmé par vous à l’instant')).toBe(false)
    expect(offButton('Tout est exact')).toBe(false)
  })

  it('names a card’s button as the frame does: « Remplacer la pièce » secondary', () => {
    const [identity, ...rest] = CARDS
    mount(actionsWith(), true, true, [
      { ...(identity as DossierCard), edit: { label: 'Remplacer la pièce', variant: 'secondary' } },
      ...rest,
    ])
    expect(
      inCard('c-identity', 'Remplacer la pièce')?.className.includes('iv-button--secondary'),
    ).toBe(true)
  })

  it('opens the update of a piece that ends, then INV-106, in one click (D1 v228)', async () => {
    const [identity, ...rest] = CARDS
    const cards = [
      { ...(identity as DossierCard), edit: { label: 'Remplacer la pièce', variant: 'secondary' } },
      { ...(identity as DossierCard), id: 'c-situation', title: 'Situation', blockIds: ['b-s'] },
      ...rest,
    ] as DossierCard[]
    const open = vi.fn(async () => ({ ok: true }))
    const failed = 'La mise à jour de votre dossier n’a pas pu s’ouvrir.'
    mount(actionsWith(), true, true, cards, null, false, null, { open, failed })
    await act(async () => inCard('c-identity', 'Remplacer la pièce')?.click())
    await settle()
    expect(open).toHaveBeenCalledTimes(1)
    expect(push.mock.calls).toEqual([[UPDATE]])
    // Another card's « Modifier » still leads to INV-106, with nothing opened.
    push.mockClear()
    await act(async () => inCard('c-situation', 'Modifier')?.click())
    await settle()
    expect(open).toHaveBeenCalledTimes(1)
    expect(push.mock.calls).toEqual([[UPDATE]])
  })

  it('says so, and stays, when the update could not be opened', async () => {
    const [identity, ...rest] = CARDS
    const cards = [
      { ...(identity as DossierCard), edit: { label: 'Remplacer la pièce', variant: 'secondary' } },
      ...rest,
    ] as DossierCard[]
    const failed = 'La mise à jour de votre dossier n’a pas pu s’ouvrir.'
    mount(actionsWith(), true, true, cards, null, false, null, {
      open: async () => ({ ok: false }),
      failed,
    })
    await act(async () => inCard('c-identity', 'Remplacer la pièce')?.click())
    await settle()
    expect(push).not.toHaveBeenCalled()
    expect(text().includes(failed)).toBe(true)
  })

  it('is not offered on a file that is not up to date', () => {
    mount(actionsWith(), true, false)
    expect(button('Tout est exact')).toBe(undefined)
  })
})

describe('#920 lot 5: « Modifier » on a file « À jour » (the owner, 8 December 2026)', () => {
  const SITUATION = '/profil/dossier/mise-a-jour?modifier=situation#u-situation'
  const CONTACT = '/profil?coordonnees=1'
  const FAILED = 'La mise à jour de votre dossier n’a pas pu s’ouvrir.'
  const [identity, ...rest] = CARDS
  const card = (id: string, title: string) =>
    ({ ...(identity as DossierCard), id, title, blockIds: [`b-${id}`] }) as DossierCard
  const cards = [
    card('c-situation', 'Situation'),
    card('c-suitability', 'Profil'),
    card('c-test', 'Test'),
    card('c-contact', 'Coordonnées'),
    card('c-tax', 'Fiscalité'),
    ...rest,
  ]
  // The tax card opens the update since #954 (below): the address alone goes to INV-100.
  const edits = { 'c-contact': CONTACT }

  it('opens the update, then INV-106 at the situation’s editor, in one click', async () => {
    const open = vi.fn(async () => ({ ok: true }))
    mount(actionsWith(), true, true, cards, null, false, null, null, {
      open,
      href: SITUATION,
      failed: FAILED,
    })
    await act(async () => inCard('c-situation', 'Modifier')?.click())
    await settle()
    expect(open).toHaveBeenCalledTimes(1)
    expect(push.mock.calls).toEqual([[SITUATION]])
    // « Ma situation a changé » on the suitability card does the same.
    push.mockClear()
    await act(async () => inCard('c-suitability', 'Modifier')?.click())
    await settle()
    expect(open).toHaveBeenCalledTimes(2)
    expect(push.mock.calls).toEqual([[SITUATION]])
    // And under her own appropriateness test (D1 v225 `DossierDirect`).
    push.mockClear()
    await act(async () => inCard('c-test', 'Modifier')?.click())
    await settle()
    expect(open).toHaveBeenCalledTimes(3)
    expect(push.mock.calls).toEqual([[SITUATION]])
  })

  it('#954 « Modifier » on the tax card opens the update for it, then INV-106 at its editor', async () => {
    const TAX = '/profil/dossier/mise-a-jour?modifier=fiscalite#u-tax'
    const situation = vi.fn(async () => ({ ok: true }))
    const open = vi.fn(async () => ({ ok: true }))
    mount(
      actionsWith(),
      true,
      true,
      cards,
      null,
      false,
      null,
      null,
      { open: situation, href: SITUATION, failed: FAILED },
      { 'c-contact': CONTACT },
      false,
      false,
      { open, href: TAX, failed: FAILED },
    )
    await act(async () => inCard('c-tax', 'Modifier')?.click())
    await settle()
    expect([open.mock.calls.length, situation.mock.calls.length]).toEqual([1, 0])
    expect(push.mock.calls).toEqual([[TAX]])
  })

  it('says why a refused opening is refused, and reads the file again on a 409', async () => {
    mount(actionsWith(), true, true, cards, null, false, null, null, {
      open: async () => ({ ok: false, status: 409 }),
      href: SITUATION,
      failed: FAILED,
    })
    await act(async () => inCard('c-situation', 'Modifier')?.click())
    await settle()
    expect(push).not.toHaveBeenCalled()
    expect(text().includes('Cette action n’est pas possible dans la situation actuelle.')).toBe(
      true,
    )
    expect(text().includes(FAILED)).toBe(false)
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('keeps the screen’s own text for a fault, with nothing read again', async () => {
    mount(actionsWith(), true, true, cards, null, false, null, null, {
      open: async () => ({ ok: false, status: 500 }),
      href: SITUATION,
      failed: FAILED,
    })
    await act(async () => inCard('c-situation', 'Modifier')?.click())
    await settle()
    expect(push).not.toHaveBeenCalled()
    expect(text().includes(FAILED)).toBe(true)
    expect(refresh).not.toHaveBeenCalled()
  })

  it('leads the address and the country to « Modifier vos coordonnées », nothing opened', async () => {
    const open = vi.fn(async () => ({ ok: true }))
    mount(
      actionsWith(),
      true,
      true,
      cards,
      null,
      false,
      null,
      null,
      { open, href: SITUATION, failed: FAILED },
      edits,
    )
    await act(async () => inCard('c-contact', 'Modifier')?.click())
    await settle()
    expect(open).not.toHaveBeenCalled()
    expect(push.mock.calls).toEqual([[CONTACT]])
  })

  it('while the update opens, « Tout est exact » is not what shows busy, and a second click waits', async () => {
    const call = later<{ ok: boolean }>()
    const open = vi.fn(() => call.promise)
    mount(actionsWith(), true, true, cards, null, false, null, null, {
      open,
      href: SITUATION,
      failed: FAILED,
    })
    await act(async () => inCard('c-situation', 'Modifier')?.click())
    await act(async () => inCard('c-situation', 'Modifier')?.click())
    // Another card's button waits too: one opening at a time.
    await act(async () => inCard('c-suitability', 'Modifier')?.click())
    expect(button('Tout est exact')?.getAttribute('aria-busy')).toBe(null)
    // The card's own button says it is working; another card's does not.
    expect(inCard('c-situation', 'Modifier')?.getAttribute('aria-busy')).toBe('true')
    expect(inCard('c-suitability', 'Modifier')?.getAttribute('aria-busy')).toBe(null)
    expect(open).toHaveBeenCalledTimes(1)
    await act(async () => call.settle({ ok: true }))
    await settle()
    expect(push.mock.calls).toEqual([[SITUATION]])
  })

  it('offers no « Modifier » but the bank’s to a session `core` would refuse', () => {
    mount(actionsWith(), true, true, cards, null, false, null, null, null, {}, true)
    for (const id of ['c-situation', 'c-suitability', 'c-test', 'c-contact', 'c-tax', 'c-identity'])
      expect(inCard(id, 'Modifier')).toBe(undefined)
    expect(inCard('c-bank', 'Modifier')).not.toBe(undefined)
  })

  it('leads every other card to INV-106 itself when no situation is given', async () => {
    mount(actionsWith(), true, true, cards)
    await act(async () => inCard('c-situation', 'Modifier')?.click())
    await settle()
    expect(push.mock.calls).toEqual([[UPDATE]])
  })
})

describe('#938 a file 1vest holds (D1 suite v11 `DossierEnRevue`)', () => {
  it('offers not a button, the bank’s included, and keeps each card’s foot', () => {
    const held = CARDS.map((c) => ({
      ...c,
      status: { tone: 'info' as const, label: 'En revue' },
      confirmedOn: '01/12/2026',
      doneText: 'Envoyé pour revue le 01/12/2026',
    }))
    mount(actionsWith(), true, false, held, null, false, null, null, null, {}, true, true)
    expect(document.querySelectorAll('button').length).toBe(0)
    expect(document.querySelectorAll('.iv-confirm__done').length).toBe(CARDS.length)
    expect(document.querySelectorAll('.iv-badge').length).toBe(CARDS.length)
  })

  it('refused: no badge on a card whose status has no label', () => {
    const refused = CARDS.map((c) => ({ ...c, status: { tone: 'info' as const, label: '' } }))
    mount(actionsWith(), true, false, refused, null, false, null, null, null, {}, true, true)
    expect(document.querySelectorAll('.iv-badge').length).toBe(0)
    expect(document.querySelectorAll('button').length).toBe(0)
  })
})

describe('#345 an account 1vest entered, confirmed by her code (D1 v233)', () => {
  const ENTERED_CARD: DossierCard = {
    id: 'c-bank',
    title: 'Coordonnées bancaires',
    blockIds: ['b-entered'],
    status: { tone: 'warning', label: 'À confirmer par un code' },
    items: [
      {
        label: 'IBAN (fictif)',
        value: 'FR51 0000 0000 0000 0000 0000 741',
        from: {
          icon: 'mail',
          text: 'Saisi par 1vest le 01/12/2026, d’après le RIB reçu par courrier',
        },
      },
    ],
    bank: true,
    entered: { blockId: 'b-entered' },
  }
  const BANNER = { title: 'Un nouveau compte bancaire attend votre confirmation', body: 'Saisi.' }
  const cards = [CARDS[0] as DossierCard, ENTERED_CARD]

  it('#938 held by 1vest: no banner, no code asked, the card plain with no button', () => {
    const held = cards.map((c) => ({ ...c, status: { tone: 'info' as const, label: 'En revue' } }))
    const actions = actionsWith()
    mount(actions, false, false, held, BANNER, true, null, null, null, {}, true, true)
    expect(text().includes(BANNER.title)).toBe(false)
    expect(document.querySelectorAll('button').length).toBe(0)
    expect(actions.ask).not.toHaveBeenCalled()
    expect(document.querySelectorAll('.iv-badge').length).toBe(2)
  })

  it('marks the account, says its note, and asks the code from the card or the banner', async () => {
    const actions = actionsWith()
    mount(actions, false, true, cards, BANNER)
    expect(text().includes('Un nouveau compte bancaire attend votre confirmation')).toBe(true)
    expect(text().includes('À confirmer par un code')).toBe(true)
    expect(text().includes('Saisi par 1vest le 01/12/2026')).toBe(true)
    expect(text().includes('Votre compte actuel reste utilisé')).toBe(true)
    // No « Modifier » on that card: its one action is the code.
    expect(inCard('c-bank', 'Modifier')).toBe(undefined)
    expect(
      inCard('c-bank', 'Confirmer avec un code')?.className.includes('iv-button--primary'),
    ).toBe(true)
    await act(async () => inCard('c-bank', 'Confirmer avec un code')?.click())
    for (let i = 0; i < 5; i += 1) await act(async () => undefined)
    expect(actions.ask).toHaveBeenCalledTimes(1)
    expect(document.querySelector('.iv-otp') !== null).toBe(true)
    expect(text().includes('Code envoyé à c•••••@exemple.fr')).toBe(true)
    // D1 v233 `DossierCompteSaisiCode`: the card holds the code, the banner is gone.
    expect(text().includes('Un nouveau compte bancaire attend votre confirmation')).toBe(false)
    expect(offButton('Confirmer le nouveau compte')).toBe(true)
    typeCode('123456')
    await click('Confirmer le nouveau compte')
    expect(actions.confirmEntered).toHaveBeenCalledWith('b-entered', '123456')
    expect(refresh).toHaveBeenCalled()
    expect(document.querySelector('.iv-otp')).toBe(null)
  })

  it('says a wrong code, and how many tries are left', async () => {
    const actions = actionsWith({
      confirmEntered: vi.fn(async () => ({ ok: false as const, code: 'invalid' })),
    })
    mount(actions, false, true, cards, BANNER)
    await click('Confirmer avec un code')
    typeCode('111111')
    await click('Confirmer le nouveau compte')
    expect(text().includes('Il vous reste 2 essais')).toBe(true)
    expect(offButton('Confirmer le nouveau compte')).toBe(true)
    await click('Retour')
    expect(document.querySelector('.iv-otp')).toBe(null)
    // Back from the code, the banner asks again.
    expect(text().includes('Un nouveau compte bancaire attend votre confirmation')).toBe(true)
  })

  it('sent from INV-106 or INV-50, asks the code once on arrival', async () => {
    const actions = actionsWith()
    replace.mockClear()
    mount(actions, false, true, cards, BANNER, true)
    for (let i = 0; i < 5; i += 1) await act(async () => undefined)
    expect(actions.ask).toHaveBeenCalledTimes(1)
    expect(replace).toHaveBeenCalledTimes(1)
    expect(document.querySelector('.iv-otp') !== null).toBe(true)
  })

  it('a stale link, once the account is confirmed, drops its query and sends no code', async () => {
    const actions = actionsWith()
    replace.mockClear()
    mount(actions, false, true, CARDS, null, true)
    for (let i = 0; i < 5; i += 1) await act(async () => undefined)
    expect(replace).toHaveBeenCalledTimes(1)
    expect(actions.ask).not.toHaveBeenCalled()
  })

  it('« Retour » then a new code: the field starts empty, not with the refused code', async () => {
    const actions = actionsWith({
      confirmEntered: vi.fn(async () => ({ ok: false as const, code: 'invalid' })),
    })
    mount(actions, false, true, cards, BANNER)
    await click('Confirmer avec un code')
    typeCode('111111')
    await click('Confirmer le nouveau compte')
    await click('Retour')
    await click('Confirmer avec un code')
    expect(actions.ask).toHaveBeenCalledTimes(2)
    const digits = [...document.querySelectorAll<HTMLInputElement>('.iv-otp input')]
      .map((i) => i.value)
      .join('')
    expect(digits).toBe('')
    expect(text().includes('Il vous reste')).toBe(false)
  })

  it('reached from INV-50, says it is confirmed and leads back to the order (v235)', async () => {
    const actions = actionsWith()
    mount(actions, true, true, cards, BANNER, true, '/souscrire/sub-9/informations')
    await settle()
    typeCode('123456')
    await click('Confirmer le nouveau compte')
    expect(text().includes('Votre nouveau compte est confirmé')).toBe(true)
    const resume = [...document.querySelectorAll('a')].find(
      (a) => a.textContent === 'Reprendre ma souscription',
    )
    expect(resume?.getAttribute('href')).toBe('/souscrire/sub-9/informations')
    // The order's banner, not the debit's.
    expect(text().includes('Le mandat sur votre ancien compte a pris fin')).toBe(false)
  })

  it('with a debit planned, says the mandate ended and links the payment (v235)', async () => {
    const actions = actionsWith()
    mount(actions, true, true, cards, BANNER)
    await click('Confirmer avec un code')
    typeCode('123456')
    await click('Confirmer le nouveau compte')
    expect(text().includes('Le mandat sur votre ancien compte a pris fin')).toBe(true)
    const link = [...document.querySelectorAll('a')].find(
      (a) => a.textContent === 'Voir votre règlement',
    )
    expect(link?.getAttribute('href')).toBe('/souscriptions/sub-1/reglement')
    expect(text().includes('Reprendre ma souscription')).toBe(false)
  })

  it('from INV-101 alone, no debit: no banner after the code (`DossierCompteSaisiConfirme`)', async () => {
    const actions = actionsWith()
    mount(actions, false, true, cards, BANNER)
    await click('Confirmer avec un code')
    typeCode('123456')
    await click('Confirmer le nouveau compte')
    expect(text().includes('Votre nouveau compte est confirmé')).toBe(false)
    expect(text().includes('Le mandat sur votre ancien compte a pris fin')).toBe(false)
  })

  it('an account core refuses: « Non confirmé », why, and her own change instead (v235)', async () => {
    const actions = actionsWith({
      confirmEntered: vi.fn(async () => ({ ok: false as const, refused: true as const })),
    })
    mount(actions, false, true, cards, BANNER)
    await click('Confirmer avec un code')
    typeCode('123456')
    await click('Confirmer le nouveau compte')
    expect(text().includes('Non confirmé')).toBe(true)
    expect(text().includes('Ce compte ne peut pas être confirmé')).toBe(true)
    expect(document.querySelector('.iv-otp')).toBe(null)
    expect(text().includes('Votre compte actuel reste utilisé')).toBe(false)
    expect(text().includes('Réessayez')).toBe(false)
    // The refused IBAN stays shown with its source.
    expect(text().includes('Saisi par 1vest le 01/12/2026')).toBe(true)
    await click('Saisir mon nouveau compte')
    // INV-101's change of account, its RIB first (`DossierCompte`).
    expect(text().includes('Glissez ici votre RIB')).toBe(true)
  })
})

describe('#934 what 1vest asks on a block (D1 suite v11 `DossierDemande`)', () => {
  const ASK = {
    text: 'Un élément vous est demandé sur ce bloc',
    icon: 'mail' as const,
    href: '/profil/dossier/demandes/r-1',
    label: 'Répondre',
    variant: 'secondary' as const,
  }
  const asked = (id: string) =>
    CARDS.map((c) =>
      c.id === id
        ? {
            ...c,
            status: { tone: 'warning' as const, label: 'Demandé' },
            doneText: ASK.text,
            ask: ASK,
          }
        : { ...c, status: { tone: 'info' as const, label: 'En revue' } },
    )
  const foot = (id: string) =>
    document.getElementById(id)?.closest('section')?.querySelector('.iv-confirm__done')

  it('held by 1vest, the block asked keeps its one button, to its answer page', async () => {
    mount(
      actionsWith(),
      true,
      false,
      asked('c-identity'),
      null,
      false,
      null,
      null,
      null,
      {},
      true,
      true,
    )
    expect(document.querySelectorAll('button').length).toBe(1)
    expect(inCard('c-identity', 'Répondre')?.className.includes('secondary')).toBe(true)
    // The foot says it, under the mail's icon, not the check's.
    expect(foot('c-identity')?.textContent).toBe(ASK.text)
    const icon = foot('c-identity')?.querySelector('.iv-i') as HTMLElement | null
    expect(icon?.style.getPropertyValue('--i')).toBe('var(--iv-icon-mail)')
    await act(async () => inCard('c-identity', 'Répondre')?.click())
    expect(push).toHaveBeenCalledWith(ASK.href)
  })

  it('on the bank card, it leads to its page instead of opening the change in place', async () => {
    mount(
      actionsWith(),
      true,
      false,
      asked('c-bank'),
      null,
      false,
      null,
      null,
      null,
      {},
      true,
      true,
    )
    await act(async () => inCard('c-bank', 'Répondre')?.click())
    await settle()
    expect(push).toHaveBeenCalledWith(ASK.href)
    expect(text().includes('Glissez ici votre RIB')).toBe(false)
  })

  it('an ask arriving while she changes her account closes the change for its button', async () => {
    mount(actionsWith(), true, true)
    await openBank()
    expect(text().includes('Glissez ici votre RIB')).toBe(true)
    rerender.on = true
    mount(actionsWith(), true, false, asked('c-bank'))
    expect(text().includes('Glissez ici votre RIB')).toBe(false)
    expect(inCard('c-bank', 'Répondre')).not.toBe(undefined)
  })

  it('on an account entered for her, the ask wins over its code', () => {
    const entered = asked('c-bank').map((c) =>
      c.id === 'c-bank' ? { ...c, entered: { blockId: 'b-entered' } } : c,
    )
    const actions = actionsWith()
    const banner = { title: 'Un nouveau compte bancaire attend votre confirmation', body: 'Saisi.' }
    mount(actions, false, true, entered, banner, true)
    // No code asked on arrival, no banner to ask one: the card leads to what is asked.
    expect(actions.ask).not.toHaveBeenCalled()
    expect(text().includes(banner.title)).toBe(false)
    expect(inCard('c-bank', 'Répondre')).not.toBe(undefined)
    expect(button('Confirmer avec un code')).toBe(undefined)
  })
})
