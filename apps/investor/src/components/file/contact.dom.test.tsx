// INV-42 in a DOM (happy-dom): the proof first (D1 v203 `CoordonneesArrivee`), the fields it
// opens (v201 `CoordonneesNonLue`), the address proposed by the national address base, the host's
// three pieces, the tax address in its own block, and the account's mobile proposed.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { JourneyTexts } from '../journey'
import type { FoundAddress } from './actions'
import { SEARCH_DELAY } from './address'
import { Contact, type ContactReader, type ContactTexts } from './contact'
import type { PieceSend, PieceTexts } from './piece'
import { SAVE_DELAY, type Save } from './use-block'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }))

class FakeXhr {
  status = 200
  upload = { onprogress: null }
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  open() {}
  setRequestHeader() {}
  send() {
    queueMicrotask(() => this.onload?.())
  }
}

let root: Root | undefined
const realXhr = globalThis.XMLHttpRequest
beforeEach(() => {
  push.mockClear()
  globalThis.XMLHttpRequest = FakeXhr as unknown as typeof XMLHttpRequest
  vi.useFakeTimers()
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  globalThis.XMLHttpRequest = realXhr
  vi.useRealTimers()
})

const JOURNEY: JourneyTexts = {
  railTitle: 'Votre dossier',
  railLabel: 'Étapes',
  later: 'Reprendre plus tard',
  mobile: 'Continuer sur mobile',
  next: 'Continuer',
  handoverTitle: 'Sur votre téléphone',
  handoverBody: 'Scannez ce code.',
  close: 'Fermer',
}
const PIECE: PieceTexts = {
  drop: 'Glissez ici votre justificatif',
  over: 'Déposez le document',
  hint: 'PDF, JPEG, PNG ou HEIC, 20 Mo au plus par fichier',
  phone: 'Photo avec mon téléphone',
  camera: 'Prendre une photo',
  received: 'Bien reçu',
  kept: 'Ce document est conservé dans votre dossier d’investisseur.',
  failed: 'L’envoi n’a pas pu aboutir.',
  type: 'Ce format n’est pas accepté.',
  size: 'Ce fichier dépasse 20 Mo.',
}
const TEXTS: ContactTexts = {
  title: 'Coordonnées',
  lead: {
    arrival: 'Commencez par déposer votre justificatif de domicile.',
    received: 'Votre justificatif de domicile est bien reçu.',
    hosted: 'Vous êtes hébergée : trois documents remplacent votre justificatif de domicile.',
  },
  proofTitle: 'Votre justificatif de domicile',
  docsTitle: 'Vos documents',
  accepted: 'Justificatifs acceptés',
  acceptedBody: 'Facture d’électricité…',
  hosted: 'Je suis hébergée chez une autre personne',
  hostedHelp: 'Trois documents vous seront demandés à la place.',
  hostedOn: 'Décochez la case pour revenir à votre propre justificatif.',
  host: {
    attestationDocumentId: {
      title: 'L’attestation d’hébergement',
      help: 'Datée et signée.',
      drop: 'Glissez ici l’attestation',
    },
    idDocumentId: {
      title: 'Sa pièce d’identité',
      help: 'Carte nationale d’identité, passeport ou titre de séjour.',
      drop: 'Glissez ici sa pièce',
    },
    proofDocumentId: {
      title: 'Son justificatif de domicile',
      help: 'À son nom.',
      drop: 'Glissez ici son justificatif',
    },
  },
  keptAll: 'Ces documents sont conservés dans votre dossier d’investisseur.',
  cue: {
    proof: 'Déposez votre justificatif de domicile pour continuer.',
    host: 'Déposez l’attestation d’hébergement pour continuer.',
  },
  coords: 'Vos coordonnées',
  home: 'Adresse de résidence',
  homeHelp: 'Tapez le début de votre adresse : des adresses vous sont proposées.',
  address: {
    line1: 'Adresse',
    line2: 'Complément d’adresse',
    line2Help: 'Bâtiment, étage, lieu-dit. Facultatif.',
    postalCode: 'Code postal',
    city: 'Ville',
    country: 'Pays',
    countOne: '1 proposition.',
    countMany: '{{count}} propositions.',
  },
  proof: 'Le justificatif',
  proofType: 'Type de justificatif',
  proofTypes: [
    { value: 'energy_bill', label: 'Facture d’électricité ou de gaz' },
    { value: 'tax_notice', label: 'Avis d’imposition' },
  ],
  proofDate: 'Date du justificatif',
  proofDateHelp: 'De moins de trois mois à l’envoi de votre dossier.',
  dateError: 'Au format JJ/MM/AAAA.',
  tax: 'Adresse fiscale',
  same: 'Mon adresse fiscale est la même',
  sameHelp: 'C’est l’adresse de votre bulletin.',
  reach: 'Pour vous joindre',
  phone: 'Téléphone mobile',
  phoneHelp: 'Repris de votre compte.',
  email: 'E-mail',
  emailHelp: 'Elle se change dans Profil et préférences.',
  wait: { title: 'Déposez d’abord votre justificatif', body: 'Les champs s’ouvrent.' },
  waitHosted: { title: 'Déposez d’abord l’attestation d’hébergement', body: 'Les champs.' },
  piece: PIECE,
  hostPiece: { ...PIECE, drop: '', kept: '' },
}

const PROOF = '3f2b8c1e-0d4a-4b7e-9a51-6c2d8e7f1a90'
const sender = (id: string): PieceSend => ({
  prepare: vi.fn(async () => ({ ok: true, key: `holders/h/${id}`, url: 'https://bucket/put' })),
  file: vi.fn(async ({ name }: { name: string }) => ({ ok: true, id, title: name })),
})
const FOUND: FoundAddress[] = [
  {
    label: '12 Rue de la Paix 75002 Paris',
    line1: '12 Rue de la Paix',
    postalCode: '75002',
    city: 'Paris',
  },
  {
    label: '12 Rue de la Paix 95240 Cormeilles-en-Parisis',
    line1: '12 Rue de la Paix',
    postalCode: '95240',
    city: 'Cormeilles-en-Parisis',
  },
]

type Mount = {
  contact?: Record<string, unknown>
  tax?: Record<string, unknown>
  proof?: boolean
  account?: { phone?: string; email?: string }
  reader?: ContactReader
}
function mount({ contact = {}, tax = {}, proof = false, account = {}, reader }: Mount = {}) {
  const saves = {
    contact: vi.fn<Save>(async () => ({ ok: true as const, at: '2026-11-30T09:52:00Z' })),
    tax: vi.fn<Save>(async () => ({ ok: true as const, at: '2026-11-30T09:52:00Z' })),
  }
  const search = vi.fn(async (_text: string) => FOUND)
  const send = {
    proof: sender(PROOF),
    attestationDocumentId: sender('11111111-1111-4111-8111-111111111111'),
    idDocumentId: sender('22222222-2222-4222-8222-222222222222'),
    proofDocumentId: sender('33333333-3333-4333-8333-333333333333'),
  }
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() =>
    root?.render(
      <Contact
        steps={[{ label: 'Coordonnées', state: 'current' }]}
        next="/dossier/situation"
        contact={{ initial: contact, savedAt: null, save: saves.contact }}
        account={account}
        tax={{ initial: tax, savedAt: null, save: saves.tax }}
        pieces={{
          proof: proof ? { id: PROOF, name: 'facture-novembre.pdf' } : null,
          attestationDocumentId: null,
          idDocumentId: null,
          proofDocumentId: null,
        }}
        send={send}
        search={search}
        countries={[
          { value: 'FR', label: 'France' },
          { value: 'BE', label: 'Belgique' },
        ]}
        texts={TEXTS}
        journey={JOURNEY}
        reader={reader}
        locale="fr"
      />,
    ),
  )
  return { saves, search, send }
}

const text = () => document.body.textContent ?? ''
const field = (id: string) => document.getElementById(id) as HTMLInputElement | null
const button = (name: string) =>
  [...document.querySelectorAll('button')].find(
    (b) => b.textContent === name || b.getAttribute('aria-label') === name,
  ) as HTMLButtonElement
const check = (label: string) =>
  [...document.querySelectorAll('label.iv-check')]
    .find((l) => l.textContent?.startsWith(label))
    ?.querySelector('input') as HTMLInputElement
const wait = async (ms = SAVE_DELAY) => {
  await act(async () => {
    vi.advanceTimersByTime(ms)
  })
}
const type = (id: string, value: string) =>
  act(() => {
    const input = field(id) as HTMLInputElement
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
const key = (id: string, name: string) =>
  act(() => {
    field(id)?.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }))
  })
const choose = async (file: File, at = 0) => {
  const input = document.querySelectorAll('.iv-drop > input[type=file]')[at] as HTMLInputElement
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  for (let i = 0; i < 5; i += 1) await act(async () => undefined)
}
const pdf = (name: string) => new File(['%PDF-1.7'], name, { type: 'application/pdf' })
const off = () => button('Continuer').getAttribute('aria-disabled') === 'true'

describe('INV-42 the proof first (D1 v203 `CoordonneesArrivee`)', () => {
  it('shows no field before the proof, then opens them on « Adresse » once it is received', async () => {
    const { saves, send } = mount({ contact: { phone: '+33600000042' } })
    expect(text().includes(TEXTS.lead.arrival)).toBe(true)
    expect(text().includes('Déposez d’abord votre justificatif')).toBe(true)
    expect(field('inv-ctc-home-line1')).toBeNull()
    expect(off()).toBe(true)
    await choose(pdf('facture-novembre.pdf'))
    expect(send.proof.file).toHaveBeenCalledTimes(1)
    expect(text().includes(TEXTS.lead.received)).toBe(true)
    expect(document.activeElement?.id).toBe('inv-ctc-home-line1')
    expect(off()).toBe(false)
    await wait()
    expect(saves.contact).toHaveBeenLastCalledWith({
      phone: '+33600000042',
      proof: { documentId: PROOF },
    })
  })

  it('« Retirer le document » closes the fields again and keeps the proof’s kind and date', async () => {
    const { saves } = mount({
      contact: { proof: { documentId: PROOF, type: 'energy_bill', date: '2026-11-02' } },
      proof: true,
    })
    act(() => button('Retirer le document').click())
    expect(field('inv-ctc-home-line1')).toBeNull()
    expect(off()).toBe(true)
    await wait()
    expect(saves.contact).toHaveBeenLastCalledWith({
      proof: { type: 'energy_bill', date: '2026-11-02' },
    })
  })
})

describe('INV-42 « Continuer » points at the proof (D0 v150 ActionCue)', () => {
  // The pieces rung; « Continuer » has its own (`…-next`), for once it is free.
  const ringed = () =>
    [...document.querySelectorAll('.iv-cue[data-cue]')]
      .map((c) => c.getAttribute('data-cue'))
      .filter((name) => !name?.endsWith('-next'))
  const reason = () => document.querySelector('.iv-cue-reason')?.textContent ?? null
  it('rings the proof until it is received', async () => {
    mount()
    expect(ringed()).toEqual(['proof'])
    expect(reason()).toBe(TEXTS.cue?.proof)
    await choose(pdf('facture-novembre.pdf'))
    expect(ringed()).toEqual([])
    expect(reason()).toBeNull()
  })

  it('hosted, rings the attestation alone, the piece that opens the fields', async () => {
    mount()
    act(() => check('Je suis hébergée').click())
    expect(ringed()).toEqual(['proof'])
    expect(document.querySelector('[data-cue="proof"]')?.closest('section')?.textContent).toContain(
      'L’attestation d’hébergement',
    )
    expect(reason()).toBe(TEXTS.cue?.host)
    await choose(pdf('attestation.pdf'), 0)
    expect(ringed()).toEqual([])
  })
})

describe('INV-42 the fields (D1 v201 `CoordonneesNonLue`)', () => {
  it('proposes the addresses of the national base, and a choice fills the code and the city', async () => {
    const { saves, search } = mount({ contact: { proof: { documentId: PROOF } }, proof: true })
    type('inv-ctc-home-line1', '12 ')
    await wait(SEARCH_DELAY)
    expect(search).not.toHaveBeenCalled()
    type('inv-ctc-home-line1', '12 rue de la pa')
    await wait(SEARCH_DELAY - 1)
    expect(search).not.toHaveBeenCalled()
    await wait(1)
    expect(search).toHaveBeenCalledWith('12 rue de la pa')
    const options = document.querySelectorAll('#inv-ctc-home-line1-list [role=option]')
    expect(options.length).toBe(2)
    expect(field('inv-ctc-home-line1')?.getAttribute('aria-expanded')).toBe('true')
    key('inv-ctc-home-line1', 'ArrowDown')
    key('inv-ctc-home-line1', 'ArrowDown')
    expect(field('inv-ctc-home-line1')?.getAttribute('aria-activedescendant')).toBe(
      'inv-ctc-home-line1-list-1',
    )
    key('inv-ctc-home-line1', 'Enter')
    expect(field('inv-ctc-home-line1')?.value).toBe('12 Rue de la Paix')
    expect(field('inv-ctc-home-postal')?.value).toBe('95240')
    expect(field('inv-ctc-home-city')?.value).toBe('Cormeilles-en-Parisis')
    expect(document.querySelectorAll('#inv-ctc-home-line1-list [role=option]').length).toBe(0)
    await wait()
    expect(saves.contact).toHaveBeenLastCalledWith({
      proof: { documentId: PROOF },
      address: {
        line1: '12 Rue de la Paix',
        postalCode: '95240',
        city: 'Cormeilles-en-Parisis',
        country: 'FR',
      },
    })
  })

  it('drops an answer that comes after a newer text’s: the list follows the field', async () => {
    const { search } = mount({ contact: { proof: { documentId: PROOF } }, proof: true })
    const answers: ((list: FoundAddress[]) => void)[] = []
    search.mockImplementation(() => new Promise<FoundAddress[]>((resolve) => answers.push(resolve)))
    type('inv-ctc-home-line1', '12 rue de la pa')
    await wait(SEARCH_DELAY)
    type('inv-ctc-home-line1', '12 rue de la paix 75')
    await wait(SEARCH_DELAY)
    expect(search).toHaveBeenCalledTimes(2)
    await act(async () => answers[1]?.([FOUND[0] as FoundAddress]))
    await act(async () => answers[0]?.(FOUND))
    expect(document.querySelectorAll('#inv-ctc-home-line1-list [role=option]').length).toBe(1)
  })

  it('asks nothing for an address outside France: it is typed whole', async () => {
    const { search } = mount({
      contact: { proof: { documentId: PROOF }, address: { country: 'BE' } },
      proof: true,
    })
    type('inv-ctc-home-line1', 'Rue Royale 10')
    await wait(SEARCH_DELAY)
    expect(search).not.toHaveBeenCalled()
  })

  it('keeps the tax address in its own block, asked once the box is unticked', async () => {
    const { saves } = mount({
      contact: { proof: { documentId: PROOF } },
      tax: { residences: [{ country: 'FR' }] },
      proof: true,
    })
    expect(field('inv-ctc-tax-line1')).toBeNull()
    act(() => check('Mon adresse fiscale est la même').click())
    type('inv-ctc-tax-city', 'Bruxelles')
    await wait()
    expect(saves.tax).toHaveBeenLastCalledWith({
      residences: [{ country: 'FR' }],
      sameAddress: false,
      taxAddress: { city: 'Bruxelles' },
    })
    act(() => check('Mon adresse fiscale est la même').click())
    expect(field('inv-ctc-tax-line1')).toBeNull()
    await wait()
    expect(saves.tax).toHaveBeenLastCalledWith({
      residences: [{ country: 'FR' }],
      sameAddress: true,
    })
    expect(saves.contact).not.toHaveBeenCalled()
  })

  it('proposes the account’s mobile, and « Continuer » saves it', async () => {
    const { saves } = mount({
      contact: { proof: { documentId: PROOF } },
      proof: true,
      account: { phone: '+33600000042', email: 'ines.kervella@exemple.fr' },
    })
    // The number as people read it, its code on the button beside it.
    expect(field('inv-ctc-phone')?.value).toBe('6 00 00 00 42')
    expect(document.getElementById('inv-ctc-phone-help')?.textContent).toBe(
      'Repris de votre compte.',
    )
    expect(field('inv-ctc-email')?.readOnly).toBe(true)
    await act(async () => button('Continuer').click())
    for (let i = 0; i < 3; i += 1) await act(async () => undefined)
    expect(saves.contact).toHaveBeenCalledWith({
      proof: { documentId: PROOF },
      phone: '+33600000042',
    })
    expect(push).toHaveBeenCalledWith('/dossier/situation')
  })

  it('does not go on with a number that is no mobile of its country, and says why', async () => {
    const { saves } = mount({
      contact: { proof: { documentId: PROOF } },
      proof: true,
      account: { phone: '+33600000042' },
    })
    type('inv-ctc-phone', '01 23 45 67 89')
    await act(async () => button('Continuer').click())
    for (let i = 0; i < 3; i += 1) await act(async () => undefined)
    expect(push).not.toHaveBeenCalled()
    expect(text().includes('ne correspond pas à un mobile de France (+33)')).toBe(true)
    // Typing again lets the message go.
    type('inv-ctc-phone', '06 12 34 56 78')
    expect(text().includes('ne correspond pas à un mobile')).toBe(false)
    expect(saves.contact).not.toHaveBeenCalledWith(
      expect.objectContaining({ phone: '+33123456789' }),
    )
  })

  it.each([
    ['07 98 76 54 32', '+33798765432'],
    ['+32 475 12 34 56', '+32475123456'],
  ])('saves « %s » as core takes it: %s', async (typed, saved) => {
    const { saves } = mount({
      contact: { proof: { documentId: PROOF } },
      proof: true,
      account: { phone: '+33600000042' },
    })
    type('inv-ctc-phone', typed)
    await act(async () => button('Continuer').click())
    for (let i = 0; i < 3; i += 1) await act(async () => undefined)
    expect(saves.contact).toHaveBeenCalledWith({ proof: { documentId: PROOF }, phone: saved })
  })
})

describe('INV-42 a person hosted (rule 4, D1 `CoordonneesHeberge` without the reading)', () => {
  it('asks the host’s three pieces, opens the fields with the attestation, and dates the host’s proof', async () => {
    const { saves, send } = mount({ contact: { proof: { documentId: PROOF } }, proof: true })
    act(() => check('Je suis hébergée').click())
    expect(text().includes(TEXTS.lead.hosted)).toBe(true)
    expect(text().includes('1. L’attestation d’hébergement')).toBe(true)
    expect(text().includes('3. Son justificatif de domicile')).toBe(true)
    expect(document.querySelectorAll('.iv-drop').length).toBe(3)
    // D1 v206: each drop names its document.
    expect(text().includes('Glissez ici l’attestation')).toBe(true)
    expect(text().includes('Glissez ici sa pièce')).toBe(true)
    expect(text().includes('Glissez ici son justificatif')).toBe(true)
    expect(field('inv-ctc-home-line1')).toBeNull()
    expect(off()).toBe(true)
    await choose(pdf('justificatif-hebergeant.pdf'), 2)
    expect(send.proofDocumentId.file).toHaveBeenCalledTimes(1)
    expect(field('inv-ctc-home-line1')).toBeNull()
    // Its date too opens with the fields (D1 v206 `CoordonneesHebergeArrivee`).
    expect(field('inv-ctc-host-date')).toBeNull()
    await choose(pdf('attestation.pdf'), 0)
    expect(field('inv-ctc-home-line1')).not.toBeNull()
    expect(field('inv-ctc-proof-type')).toBeNull()
    type('inv-ctc-host-date', '02/11/2026')
    await wait()
    expect(saves.contact).toHaveBeenLastCalledWith({
      proof: { documentId: PROOF },
      hosted: true,
      host: {
        proofDocumentId: '33333333-3333-4333-8333-333333333333',
        attestationDocumentId: '11111111-1111-4111-8111-111111111111',
        proofDate: '2026-11-02',
      },
    })
    // Back to one's own proof: it was kept.
    act(() => check('Je suis hébergée').click())
    expect(text().includes('facture-novembre.pdf')).toBe(true)
    expect(field('inv-ctc-proof-type')).not.toBeNull()
  })
})

// #933: the rail reads the proof (D1 `Coordonnees`): its address, kind and day proposed.
describe('INV-42 the automatic reading in the rail (#933, D1 `Coordonnees`)', () => {
  const readerOf = (read: ContactReader['read']): ContactReader => ({
    read,
    store: `file-${Math.random()}:contact`,
    texts: {
      arrival: 'Commencez par déposer votre justificatif. Nous y lisons votre adresse.',
      reading: 'Nous lisons votre justificatif.',
      read: 'Votre justificatif de domicile est lu.',
      row: 'Lecture du document…',
      count: {
        one: '1 information lue, à accepter',
        many: '{{count}} informations lues, à accepter une par une',
        failed: 'Lecture impossible pour le moment : saisissez les informations vous-même.',
      },
      note: 'La lecture prend quelques secondes : {{skip}}.',
      skip: 'saisir les informations moi-même',
      source: 'Lu sur votre document',
      sr: 'Lecture de votre pièce en cours',
    },
  })
  const READ = {
    type: 'energy_bill',
    date: '2026-11-03',
    line1: '12 allée des Tulipes',
    line2: null,
    postalCode: '69002',
    city: 'Lyon',
    country: 'FR',
    read: 6,
  }
  const tagOf = (id: string) =>
    field(id)?.closest('.iv-proposed')?.querySelector('.iv-proposed__tag')?.textContent ?? null
  const acceptOn = (id: string) =>
    act(() =>
      (
        [...(field(id)?.closest('.iv-proposed')?.querySelectorAll('button') ?? [])].find(
          (b) => b.textContent === 'Accepter',
        ) as HTMLButtonElement
      ).click(),
    )

  it('proposes the address, kind and day read; each accepted goes into the block', async () => {
    const read = vi.fn<ContactReader['read']>(async () => ({ ok: true as const, reading: READ }))
    const { saves } = mount({ reader: readerOf(read) })
    expect(text().includes('Nous y lisons votre adresse.')).toBe(true)
    await choose(pdf('facture-novembre.pdf'))
    expect(read).toHaveBeenCalledWith(PROOF)
    expect(text().includes('6 informations lues, à accepter une par une')).toBe(true)
    expect(text().includes('Votre justificatif de domicile est lu.')).toBe(true)
    expect(field('inv-ctc-home-line1')?.value).toBe('12 allée des Tulipes')
    expect(field('inv-ctc-proof-date')?.value).toBe('03/11/2026')
    expect(tagOf('inv-ctc-home-postal')?.includes('Lu sur votre document')).toBe(true)
    // « Complément d'adresse » is optional: not read, it says nothing.
    expect(field('inv-ctc-home-line2')?.closest('.iv-proposed')).toBeNull()
    expect(off()).toBe(true)
    for (const id of [
      'inv-ctc-home-line1',
      'inv-ctc-home-postal',
      'inv-ctc-home-city',
      'inv-ctc-home-country',
      'inv-ctc-proof-type',
      'inv-ctc-proof-date',
    ])
      acceptOn(id)
    await wait()
    expect(saves.contact.mock.lastCall).toEqual([
      {
        proof: { documentId: PROOF, type: 'energy_bill', date: '2026-11-03' },
        address: {
          line1: '12 allée des Tulipes',
          postalCode: '69002',
          city: 'Lyon',
          country: 'FR',
        },
      },
      { readingOf: PROOF },
    ])
    expect(off()).toBe(false)
  })

  it('a city typed over is hers; the others stay proposed, unsaved', async () => {
    const { saves } = mount({
      reader: readerOf(async () => ({ ok: true as const, reading: READ })),
    })
    await choose(pdf('facture-novembre.pdf'))
    type('inv-ctc-home-city', 'Lyon 2e')
    await wait()
    expect(saves.contact.mock.lastCall?.[0]).toEqual({
      proof: { documentId: PROOF },
      address: { city: 'Lyon 2e' },
    })
    expect(tagOf('inv-ctc-home-city')).toBe('Corrigé par vous. Lu sur le document : « Lyon »')
    expect(field('inv-ctc-home-postal')?.value).toBe('69002')
  })
})
