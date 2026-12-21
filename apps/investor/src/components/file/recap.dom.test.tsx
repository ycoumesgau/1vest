// INV-48 in a DOM (happy-dom), as D1 v208 draws it: a card per block, each confirmed by the
// holder, the bar that counts the blocks left and leads to the next; « Confirmer avec un code »
// held until « Je certifie… » is ticked; then the code (`RecapDossierCode`), its wrong tries, its
// three attempts and its expiry (`RecapDossierCodeEtats`), and the confirmed file's way out.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RecapCard } from '../../lib/recap'
import type { JourneyTexts } from '../journey'
import { Recap, type RecapTexts } from './recap'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }))

let root: Root | undefined
beforeEach(() => push.mockClear())
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})

const JOURNEY: JourneyTexts = {
  railTitle: 'Votre souscription',
  railLabel: 'Étapes du parcours',
  later: 'Reprendre plus tard',
  mobile: 'Continuer sur mobile',
  next: 'Continuer',
  handoverTitle: 'Sur votre téléphone',
  handoverBody: 'Scannez ce code.',
  close: 'Fermer',
}
const TEXTS: RecapTexts = {
  title: 'Récapitulatif du dossier',
  lead: 'Relisez chaque bloc et confirmez-le.',
  blocks: 'Vos informations',
  state: { done: 'À jour', confirm: 'À confirmer', complete: 'À compléter' },
  confirm: 'Confirmer votre dossier',
  privacyTitle: 'Vos données personnelles.',
  privacy: '1vest les traite pour votre souscription.',
  privacyMore: 'En savoir plus',
  commitTitle: 'Votre engagement.',
  commit: 'Vous nous prévenez de tout changement.',
  certify: 'Je certifie que ces informations sont exactes',
  certifyHelp: 'Une fausse déclaration engage votre responsabilité.',
  codeNote: 'Vous confirmez ensuite avec un code à six chiffres, reçu par e-mail.',
  ask: 'Confirmer avec un code',
  codeLabel: 'Code reçu par e-mail',
  sent: 'Code envoyé à {{to}}, valable 10 minutes. Trois essais.',
  resend: 'Renvoyer le code',
  send: 'Confirmer mon dossier',
  wrong: {
    one: 'Code incorrect. Il vous reste 1 essai.',
    other: 'Code incorrect. Il vous reste {{n}} essais.',
  },
  attempts: { title: 'Trois codes incorrects', body: 'Demandez un nouveau code.' },
  expired: { title: 'Ce code n’est plus valable', body: 'Un code est valable 10 minutes.' },
  failed: 'Votre confirmation n’a pas été enregistrée.',
}

const CARDS: RecapCard[] = [
  {
    id: 'c-identity',
    title: 'Identité',
    blockIds: ['b-identity'],
    state: 'done',
    confirmedOn: '25/11/2026',
    items: [{ label: 'Nom et prénoms', value: 'Madame Inès KERVELLA' }],
    step: 'identite',
  },
  {
    id: 'c-contact',
    title: 'Coordonnées',
    blockIds: ['b-contact'],
    state: 'confirm',
    items: [{ label: 'Téléphone mobile', value: '+33 6 12 34 56 78' }],
    step: 'coordonnees',
  },
  {
    id: 'c-tax',
    title: 'Résidence fiscale et statut',
    blockIds: ['b-tax', 'b-pep'],
    state: 'confirm',
    items: [{ label: 'Pays de résidence fiscale', value: 'France' }],
    step: 'residence-fiscale',
  },
]

type FileAnswer = { ok: true } | { ok: false; code?: string }
type Calls = {
  confirmBlocks: ReturnType<typeof vi.fn<(blockIds: string[]) => Promise<{ ok: boolean }>>>
  requestCode: ReturnType<typeof vi.fn<() => Promise<{ ok: boolean; to?: string }>>>
  confirmFile: ReturnType<typeof vi.fn<(code: string) => Promise<FileAnswer>>>
}

function mount(
  cards: RecapCard[] = CARDS,
  answers: {
    file?: FileAnswer[]
    blocks?: { ok: boolean }
    code?: { ok: boolean; to?: string }
  } = {},
): Calls {
  const files = [...(answers.file ?? [{ ok: true }])]
  const calls: Calls = {
    confirmBlocks: vi.fn(async (_ids: string[]) => answers.blocks ?? { ok: true }),
    requestCode: vi.fn(async () => answers.code ?? { ok: true, to: 'i•••@example.org' }),
    confirmFile: vi.fn(async (_code: string): Promise<FileAnswer> => files.shift() ?? { ok: true }),
  }
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() =>
    root?.render(
      <Recap
        steps={[{ label: 'Récapitulatif', state: 'current' }]}
        cards={cards}
        confirmBlocks={calls.confirmBlocks}
        requestCode={calls.requestCode}
        confirmFile={calls.confirmFile}
        base="/dossier"
        done="/?dossier=envoye"
        texts={TEXTS}
        journey={JOURNEY}
        locale="fr"
      />,
    ),
  )
  return calls
}

const text = () => document.body.textContent ?? ''
const buttons = (name: string) =>
  [...document.querySelectorAll('button')].filter((b) => b.textContent?.trim() === name)
const button = (name: string) => buttons(name)[0] as HTMLButtonElement
const inCard = (id: string, name: string) =>
  [...(document.getElementById(id)?.closest('section')?.querySelectorAll('button') ?? [])].find(
    (b) => b.textContent?.trim() === name,
  ) as HTMLButtonElement | undefined
const click = async (el: HTMLElement | undefined) => {
  if (!el) throw new Error('nothing to click')
  await act(async () => {
    el.click()
  })
}
const certify = () => document.getElementById('inv-recap-certify') as HTMLInputElement
const count = () => document.querySelector('.iv-actionbar__count')?.textContent ?? ''
const ask = () => button(TEXTS.ask)
const typeCode = (value: string) =>
  act(() => {
    const input = document.querySelector<HTMLInputElement>('.iv-sign__code input')
    if (!input) throw new Error('no code field')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })

/** Every block confirmed, the box ticked, the code asked. */
async function toCode(calls: Calls) {
  await click(inCard('c-contact', 'Confirmer'))
  await click(inCard('c-tax', 'Confirmer'))
  await click(certify())
  await click(ask())
  expect(calls.requestCode).toHaveBeenCalledTimes(1)
}

describe('Recap (INV-48)', () => {
  it('shows each card with its state, and confirms a card with all its blocks', async () => {
    const calls = mount()
    expect(text().includes('Confirmé par vous le 25/11/2026')).toBe(true)
    expect(inCard('c-identity', 'Confirmer') === undefined).toBe(true)
    expect(count().includes('2')).toBe(true)
    await click(inCard('c-tax', 'Confirmer'))
    expect(calls.confirmBlocks).toHaveBeenCalledWith(['b-tax', 'b-pep'])
    expect(text().includes('Confirmé par vous à l’instant')).toBe(true)
    expect(inCard('c-tax', 'Confirmer') === undefined).toBe(true)
    expect(count().includes('1')).toBe(true)
  })

  it('keeps « Saisi par vous » under each value of a card confirmed (D1 v208 `RecapDossierSaisi`)', () => {
    const marked = CARDS.map((card) => ({
      ...card,
      items: card.items.map((item) => ({
        ...item,
        from: { icon: 'edit' as const, text: 'Saisi par vous' },
      })),
    }))
    mount(marked)
    const card = document.querySelector('[aria-labelledby="c-identity"]')
    expect(card?.textContent?.includes('Confirmé par vous le 25/11/2026')).toBe(true)
    expect(card?.textContent?.includes('Saisi par vous')).toBe(true)
  })

  it('keeps a card to confirm when core refuses, and says so', async () => {
    const calls = mount(CARDS, { blocks: { ok: false } })
    await click(inCard('c-contact', 'Confirmer'))
    expect(calls.confirmBlocks).toHaveBeenCalledTimes(1)
    expect(text().includes(TEXTS.failed)).toBe(true)
    expect(inCard('c-contact', 'Confirmer') === undefined).toBe(false)
  })

  it('leads to the next block left, and never asks the code while one is left', async () => {
    const calls = mount()
    const next = document.querySelector<HTMLAnchorElement>('.iv-actionbar__next')
    expect(next?.getAttribute('href')).toBe('#c-contact')
    await click(certify())
    expect(ask().getAttribute('aria-disabled')).toBe('true')
    await click(ask())
    expect(calls.requestCode).not.toHaveBeenCalled()
    await click(inCard('c-contact', 'Confirmer'))
    expect(document.querySelector('.iv-actionbar__next')?.getAttribute('href')).toBe('#c-tax')
  })

  it('holds « Confirmer avec un code » until « Je certifie… » is ticked', async () => {
    const calls = mount()
    await click(inCard('c-contact', 'Confirmer'))
    await click(inCard('c-tax', 'Confirmer'))
    // The kit's Button holds a disabled button by `aria-disabled`, and names the box it waits for.
    expect(ask().getAttribute('aria-disabled')).toBe('true')
    expect(ask().getAttribute('aria-describedby')).toBe('inv-recap-certify')
    await click(ask())
    expect(calls.requestCode).not.toHaveBeenCalled()
    await click(certify())
    expect(ask().hasAttribute('aria-disabled')).toBe(false)
    await click(ask())
    expect(calls.requestCode).toHaveBeenCalledTimes(1)
  })

  it('opens the code box, names where it went, and sends the file once six digits are in', async () => {
    const calls = mount()
    await toCode(calls)
    // The box now holds the only action: the bar's button is gone, the box is locked.
    expect(buttons(TEXTS.ask).length).toBe(0)
    // « Modifier » stays on every card (D1 v208 `RecapDossierCode`).
    expect(inCard('c-identity', 'Modifier') === undefined).toBe(false)
    expect(text().includes('Code envoyé à i•••@example.org')).toBe(true)
    expect(button(TEXTS.send).getAttribute('aria-disabled')).toBe('true')
    typeCode('12345')
    expect(button(TEXTS.send).getAttribute('aria-disabled')).toBe('true')
    typeCode('123456')
    expect(button(TEXTS.send).hasAttribute('aria-disabled')).toBe(false)
    // The box stays open (D1 v208): unticked, the file is not sent.
    await click(certify())
    expect(button(TEXTS.send).getAttribute('aria-disabled')).toBe('true')
    await click(certify())
    localStorage.setItem('iv-investor-appcard-hidden', String(Date.now()))
    await click(button(TEXTS.send))
    expect(calls.confirmFile).toHaveBeenCalledWith('123456')
    expect(push).toHaveBeenCalledWith('/?dossier=envoye')
    // The file sent brings a closed app card back (PRD 1.13 rule 1).
    expect(localStorage.getItem('iv-investor-appcard-hidden')).toBe(null)
  })

  // The guide's way through this page (`RECAP`, core's `steps.ts`, held there in this order):
  // the first of its alternatives the page shows (J2, J3, the replay after #1032).
  it('shows the guide its way: each block’s « Confirmer », « Je certifie… », « Confirmer avec un code », the code, « Envoyer »', async () => {
    const WAY = [
      '.inv-recap .iv-confirm .iv-box__foot > .iv-button:first-child',
      '.inv-recap .iv-confirm:has(.iv-badge--info) .iv-box__foot > .iv-button',
      '#inv-recap-certify:not(:checked)',
      'body:has(#inv-recap-certify:checked) .iv-journey__next:not([aria-disabled="true"])',
      '.iv-sign__code + div > .iv-button:not([aria-disabled="true"])',
      '.iv-sign__code input',
    ] as const
    const first = () => WAY.find((s) => document.querySelector(s) !== null)
    mount()
    // A block left to confirm first: its « Confirmer », card after card.
    for (const card of ['c-contact', 'c-tax']) {
      expect([first(), document.querySelector(WAY[0]) === inCard(card, 'Confirmer')]).toEqual([
        WAY[0],
        true,
      ])
      await click(inCard(card, 'Confirmer'))
    }
    expect(first()).toBe(WAY[2])
    await click(certify())
    expect([first(), document.querySelector(WAY[3]) === ask()]).toEqual([WAY[3], true])
    await click(ask())
    expect(first()).toBe(WAY[5])
    typeCode('123456')
    expect([first(), document.querySelector(WAY[4]) === button(TEXTS.send)]).toEqual([WAY[4], true])
  })

  // A block confirmed but still lacking a field (J3's account, its IBAN not read off the RIB): its
  // « Modifier », to the page that completes it, before « Je certifie… », which sends nothing.
  it('shows the guide a confirmed block left to complete: its « Modifier »', async () => {
    const WAY = [
      '.inv-recap .iv-confirm .iv-box__foot > .iv-button:first-child',
      '.inv-recap .iv-confirm:has(.iv-badge--info) .iv-box__foot > .iv-button',
      '#inv-recap-certify:not(:checked)',
    ] as const
    const first = () => WAY.find((s) => document.querySelector(s) !== null)
    mount([
      CARDS[0] as RecapCard,
      { ...(CARDS[1] as RecapCard), state: 'complete', confirmedOn: '25/11/2026' },
    ])
    expect([first(), document.querySelector(WAY[1]) === inCard('c-contact', 'Modifier')]).toEqual([
      WAY[1],
      true,
    ])
    await click(inCard('c-contact', 'Modifier'))
    expect(push).toHaveBeenLastCalledWith('/dossier/coordonnees')
  })

  it('counts the wrong codes down, then stops at three', async () => {
    const wrong = { ok: false as const, code: 'invalid' }
    const calls = mount(CARDS, { file: [wrong, wrong, wrong] })
    await toCode(calls)
    typeCode('111111')
    await click(button(TEXTS.send))
    expect(text().includes('Il vous reste 2 essais')).toBe(true)
    // The refused code holds « Confirmer mon dossier » until another is typed (D1 v208).
    expect(button(TEXTS.send).getAttribute('aria-disabled')).toBe('true')
    await click(button(TEXTS.send))
    expect(calls.confirmFile).toHaveBeenCalledTimes(1)
    typeCode('222222')
    await click(button(TEXTS.send))
    expect(text().includes('Il vous reste 1 essai.')).toBe(true)
    typeCode('333333')
    await click(button(TEXTS.send))
    expect(text().includes(TEXTS.attempts.title)).toBe(true)
    expect(button(TEXTS.send).getAttribute('aria-disabled')).toBe('true')
    expect(push).not.toHaveBeenCalled()
  })

  it('takes core’s word on the attempts', async () => {
    const calls = mount(CARDS, { file: [{ ok: false, code: 'attempts' }] })
    await toCode(calls)
    typeCode('111111')
    await click(button(TEXTS.send))
    expect(text().includes(TEXTS.attempts.title)).toBe(true)
    expect(text().includes(TEXTS.codeLabel)).toBe(true)
  })

  it('says when the code has expired, and sends a new one', async () => {
    const calls = mount(CARDS, { file: [{ ok: false, code: 'expired' }, { ok: true }] })
    await toCode(calls)
    typeCode('111111')
    await click(button(TEXTS.send))
    expect(text().includes(TEXTS.expired.title)).toBe(true)
    await click(button(TEXTS.resend))
    expect(calls.requestCode).toHaveBeenCalledTimes(2)
    expect(text().includes(TEXTS.expired.title)).toBe(false)
    // The new code starts empty.
    expect(button(TEXTS.send).getAttribute('aria-disabled')).toBe('true')
  })

  it('says a failure that is not about the code', async () => {
    const calls = mount(CARDS, { file: [{ ok: false }] })
    await toCode(calls)
    typeCode('123456')
    await click(button(TEXTS.send))
    expect(text().includes(TEXTS.failed)).toBe(true)
    expect(push).not.toHaveBeenCalled()
  })

  it('opens a card’s step with « Modifier », and « Compléter » for a card that lacks a field', async () => {
    mount([CARDS[0] as RecapCard, { ...(CARDS[1] as RecapCard), state: 'complete' }])
    await click(inCard('c-identity', 'Modifier'))
    expect(push).toHaveBeenLastCalledWith('/dossier/identite')
    expect(inCard('c-contact', 'Confirmer') === undefined).toBe(true)
    await click(inCard('c-contact', 'Compléter'))
    expect(push).toHaveBeenLastCalledWith('/dossier/coordonnees')
  })
})
