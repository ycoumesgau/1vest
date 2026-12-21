// INV-41 in a DOM (happy-dom): the identity document first (D1 v203 `IdentiteArrivee`), its two
// sides for a card, one for a passport, then the fields copied from it (v201 `IdentiteNonLue`):
// the birth name that follows the name, the birth place from the official list, a second
// nationality, and « Retirer le document », which closes the fields again.

import { PROPOSED } from '@1vest/portal/guide/marks'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { IdentityReading } from '@/app/(espace)/profil/dossier/mise-a-jour/actions'
import type { ContactTexts } from '../contact-request'
import type { JourneyTexts } from '../journey'
import {
  birthOf,
  Identity,
  type IdentityReader,
  type IdentityTexts,
  keptAsRead,
  underAge,
} from './identity'
import { type PieceCapture, POLL_MS } from './phone-code'
import type { Piece, PieceSend, PieceTexts } from './piece'
import type { StepContactProps } from './step-contact'
import { SAVE_DELAY, type Save } from './use-block'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }))
// Two communes stand for the official list, which weighs a megabyte.
vi.mock('@1vest/places', async (actual) => ({
  ...(await actual<typeof import('@1vest/places')>()),
  loadCommunes: async () => [
    { code: '29232', name: 'Quimper', department: { code: '29', name: 'Finistère' } },
    { code: '69123', name: 'Lyon', department: { code: '69', name: 'Rhône' } },
  ],
}))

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
  railTitle: 'Votre souscription',
  railLabel: 'Étapes du parcours',
  later: 'Reprendre plus tard',
  mobile: 'Continuer sur mobile',
  next: 'Continuer',
  handoverTitle: 'Sur votre téléphone',
  handoverBody: 'Scannez ce code.',
  close: 'Fermer',
}
const PIECE: PieceTexts = {
  drop: 'Glissez ici votre pièce',
  over: 'Déposez le document pour l’envoyer',
  hint: 'PDF, JPEG, PNG ou HEIC, 20 Mo au plus par fichier',
  phone: 'Photo avec mon téléphone',
  camera: 'Prendre une photo',
  received: 'Bien reçu',
  kept: 'Cette pièce est conservée dans votre dossier d’investisseur.',
  failed: 'L’envoi n’a pas pu aboutir. Réessayez dans un instant.',
  type: 'Ce format n’est pas accepté.',
  size: 'Ce fichier dépasse 20 Mo.',
}
const TEXTS: IdentityTexts = {
  title: 'Identité',
  lead: {
    arrival: 'Commencez par déposer votre pièce d’identité.',
    received: 'Votre pièce est bien reçue.',
    front: 'Le recto est bien reçu. Ajoutez le verso.',
  },
  piece: 'Votre pièce',
  pieceHelp: 'Carte nationale d’identité, passeport ou titre de séjour.',
  backHelp: 'Pour une carte d’identité ou un titre de séjour, ajoutez aussi le verso.',
  bothSides: 'Ce fichier montre le recto et le verso : la pièce est complète.',
  bothLabel: 'Recto et verso',
  bothScanned: 'Recto et verso, scanné',
  sideRow: '{{side}} · {{read}}',
  cue: {
    front: 'Déposez votre pièce d’identité pour continuer.',
    back: 'Déposez le verso de votre pièce d’identité pour continuer.',
  },
  fields: 'Vos informations',
  issuedOn: 'Date de délivrance',
  expiresOn: 'Date d’expiration',
  type: 'Type de pièce',
  types: [
    { value: 'identity_card', label: 'Carte nationale d’identité' },
    { value: 'passport', label: 'Passeport' },
    { value: 'residence_permit', label: 'Titre de séjour' },
  ],
  number: 'Numéro',
  issuingCountry: 'Pays de délivrance',
  civility: 'Civilité',
  civilities: [
    { value: 'Mme', label: 'Madame' },
    { value: 'M.', label: 'Monsieur' },
  ],
  lastName: 'Nom',
  birthName: 'Nom de naissance',
  sameName: 'Identique au nom',
  firstNames: 'Prénoms',
  firstNamesHelp: 'Dans l’ordre de votre pièce.',
  birthDate: 'Date de naissance',
  nationality: 'Nationalité',
  other: 'Avez-vous une autre nationalité ?',
  otherNationality: 'Autre nationalité',
  yes: 'Oui',
  no: 'Non',
  dateError: 'Au format JJ/MM/AAAA, par exemple 14/07/1975.',
  wait: {
    title: 'Déposez d’abord votre pièce',
    body: 'Les champs s’ouvrent dès qu’elle est reçue.',
  },
  minor: {
    title: 'Cette situation est prévue',
    body: 'D’après cette date, vous avez moins de 18 ans.',
  },
  usNationality: {
    title: 'Cette situation est prévue',
    body: 'Avec la nationalité américaine, la souscription ne peut pas se poursuivre en ligne.',
  },
  front: PIECE,
  back: { ...PIECE, drop: 'Glissez ici le verso' },
}
const COUNTRIES = [
  { value: 'FR', label: 'France' },
  { value: 'BE', label: 'Belgique' },
]
const NATIONALITIES = [
  { value: 'FR', label: 'Française', aliases: ['Français'] },
  { value: 'BE', label: 'Belge' },
  { value: 'IT', label: 'Italienne', aliases: ['Italien'] },
  { value: 'US', label: 'Américaine', aliases: ['Américain'] },
]

const FRONT = '3f2b8c1e-0d4a-4b7e-9a51-6c2d8e7f1a90'
const BACK = '7a1c2d3e-4f50-4617-8829-3a4b5c6d7e8f'
const OLD = '11111111-2222-4333-8444-555555555555'

const sender = (): PieceSend => {
  let n = 0
  return {
    prepare: vi.fn(async () => ({ ok: true, key: 'holders/h/k', url: 'https://bucket/put' })),
    file: vi.fn(async ({ name }: { name: string }) => {
      n += 1
      return { ok: true, id: n === 1 ? FRONT : BACK, title: name }
    }),
  }
}

function mount(
  initial: Record<string, unknown> = {},
  pieces: { front: Piece | null; back: Piece | null } = { front: null, back: null },
  contact?: { minor?: StepContactProps; us?: StepContactProps },
  capture?: PieceCapture,
  reader?: IdentityReader,
) {
  const save = vi.fn<Save>(async () => ({ ok: true as const, at: '2026-11-30T10:02:00Z' }))
  const send: PieceSend = { ...sender(), ...(capture ? { capture } : {}) }
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() =>
    root?.render(
      <Identity
        steps={[{ label: 'Identité', state: 'current' }]}
        next="/dossier/coordonnees"
        initial={initial}
        savedAt={null}
        save={save}
        pieces={pieces}
        send={send}
        countries={COUNTRIES}
        nationalities={NATIONALITIES}
        texts={TEXTS}
        journey={JOURNEY}
        contact={contact}
        reader={reader}
        locale="fr"
      />,
    ),
  )
  return { save, send }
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
const leave = (id: string) =>
  act(() => {
    field(id)?.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
  })
/** Types an entry's exact name in a list field and leaves it, which chooses it. */
const pick = (id: string, name: string) => {
  type(id, name)
  leave(id)
}
const choose = async (file: File, at = 0) => {
  const input = document.querySelectorAll('.iv-drop > input[type=file]')[at] as HTMLInputElement
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  for (let i = 0; i < 5; i += 1) await act(async () => undefined)
}
const jpeg = (name: string) => new File(['jpeg'], name, { type: 'image/jpeg' })
const off = () => {
  act(() => button('Continuer').click())
  return (
    button('Continuer').getAttribute('aria-disabled') === 'true' && push.mock.calls.length === 0
  )
}
const drops = () => document.querySelectorAll('.iv-drop').length

describe('INV-41 the document first (D1 v203 `IdentiteArrivee`)', () => {
  it('shows no field before the document, and « Continuer » is off', () => {
    mount()
    expect(text().includes(TEXTS.lead.arrival)).toBe(true)
    expect(text().includes('Déposez d’abord votre pièce')).toBe(true)
    expect(text().includes('Glissez ici votre pièce')).toBe(true)
    expect(text().includes(TEXTS.pieceHelp)).toBe(true)
    expect(document.querySelector('.inv-file-head .iv-illu')?.getAttribute('data-state')).toBe(
      'idle',
    )
    expect(field('inv-id-issued')).toBeNull()
    expect(off()).toBe(true)
  })

  it('files the front, opens the fields on the first date, then asks for the back', async () => {
    // An origin left from an earlier document is not this one's: `core` writes the new one's.
    const { save, send } = mount({ idDocument: { source: 'meeting', receivedOn: '2026-10-02' } })
    await choose(jpeg('cni-recto.jpg'))
    expect(send.file).toHaveBeenCalledWith({
      key: 'holders/h/k',
      mimeType: 'image/jpeg',
      name: 'cni-recto.jpg',
    })
    expect(text().includes('cni-recto.jpg')).toBe(true)
    expect(document.activeElement?.id).toBe('inv-id-issued')
    // D1 v207 `IdentiteRecto`: no type yet, a card has two sides: the back is asked, the fields
    // are open, and « Continuer » waits for it.
    expect(text().includes(TEXTS.lead.front)).toBe(true)
    expect(text().includes(TEXTS.backHelp)).toBe(true)
    expect(text().includes('Glissez ici le verso')).toBe(true)
    expect(off()).toBe(true)
    await choose(jpeg('cni-verso.jpg'))
    expect(text().includes('cni-verso.jpg')).toBe(true)
    expect(text().includes(TEXTS.lead.received)).toBe(true)
    expect(text().includes(TEXTS.backHelp)).toBe(false)
    expect(drops()).toBe(0)
    expect(off()).toBe(false)
    await wait()
    expect(save).toHaveBeenLastCalledWith({
      idDocument: { documentId: FRONT, backDocumentId: BACK },
    })
  })

  it('asks no back for a passport, and the caption follows the last piece', () => {
    mount(
      { idDocument: { documentId: OLD, type: 'passport' } },
      {
        front: { id: OLD, name: 'passeport.pdf' },
        back: null,
      },
    )
    expect(drops()).toBe(0)
    expect(text().includes(PIECE.kept)).toBe(true)
    expect(text().includes(TEXTS.backHelp)).toBe(false)
    expect(off()).toBe(false)
    push.mockClear()
    pick('inv-id-type', 'Carte nationale d’identité')
    expect(text().includes(TEXTS.backHelp)).toBe(true)
    expect(off()).toBe(true)
    expect(drops()).toBe(1)
    expect(text().includes('Glissez ici le verso')).toBe(true)
  })

  it('« Retirer le document » closes the fields, keeps what was typed, and focuses the drop', async () => {
    const { save } = mount(
      { lastName: 'Kervella', idDocument: { documentId: OLD, type: 'passport' } },
      { front: { id: OLD, name: 'passeport.pdf' }, back: null },
    )
    act(() => button('Retirer le document').click())
    expect(field('inv-id-issued')).toBeNull()
    expect(text().includes('Déposez d’abord votre pièce')).toBe(true)
    expect(document.activeElement?.textContent).toBe('Choisir un fichier')
    expect(off()).toBe(true)
    await wait()
    expect(save).toHaveBeenLastCalledWith({
      lastName: 'Kervella',
      idDocument: { type: 'passport' },
    })
  })
})

describe('INV-41 « Continuer » points at the piece (D0 v150 ActionCue)', () => {
  // The pieces rung; « Continuer » has its own (`…-next`), for once it is free.
  const ringed = () =>
    [...document.querySelectorAll('.iv-cue[data-cue]')]
      .map((c) => c.getAttribute('data-cue'))
      .filter((name) => !name?.endsWith('-next'))
  const reason = () => document.querySelector('.iv-cue-reason')?.textContent ?? null
  it('rings the front, then the back, then nothing', async () => {
    mount()
    expect(ringed()).toEqual(['id-front'])
    expect(reason()).toBe(TEXTS.cue?.front)
    await choose(jpeg('cni-recto.jpg'))
    expect(ringed()).toEqual(['id-back'])
    expect(reason()).toBe(TEXTS.cue?.back)
    await choose(jpeg('cni-verso.jpg'))
    expect(ringed()).toEqual([])
    expect(reason()).toBeNull()
  })
})

describe('INV-41 from the phone (MOB-06)', () => {
  it('files the phone’s first photo as the front and its second, « l’autre face », as the back', async () => {
    const answers = [
      { state: 'received' as const, documentId: FRONT, documentIds: [FRONT] },
      { state: 'received' as const, documentId: BACK, documentIds: [FRONT, BACK] },
    ]
    const capture: PieceCapture = {
      open: vi.fn(async () => ({
        ok: true as const,
        id: OLD,
        path: `/capture/${'f'.repeat(43)}`,
      })),
      state: vi.fn(
        async () =>
          answers.shift() ?? {
            state: 'received' as const,
            documentId: BACK,
            documentIds: [FRONT, BACK],
          },
      ),
      texts: {
        title: 'Prendre la photo avec mon téléphone',
        text: 'Scannez ce code.',
        qr: 'Code QR',
        waiting: 'En attente…',
        connected: 'Connecté.',
        expired: 'Expiré.',
        failed: 'Échec.',
        again: 'Nouveau code',
        photo: 'Photo prise avec le téléphone',
      },
    }
    mount({}, { front: null, back: null }, undefined, capture)
    await act(async () => button(TEXTS.front.phone).click())
    await act(async () => vi.advanceTimersByTimeAsync(POLL_MS))
    expect(text().includes(TEXTS.backHelp)).toBe(true)
    await act(async () => vi.advanceTimersByTimeAsync(POLL_MS))
    const rows = [...document.querySelectorAll('.iv-file__name')].filter(
      (n) => n.textContent === 'Photo prise avec le téléphone',
    )
    expect(rows.length).toBe(2)
    expect(text().includes(TEXTS.backHelp)).toBe(false)
    expect(drops()).toBe(0)
  })
})

describe('INV-41 the fields (D1 v201 `IdentiteNonLue`)', () => {
  const held = {
    front: { id: OLD, name: 'cni-recto.jpg' },
    back: { id: BACK, name: 'cni-verso.jpg' },
  }
  const doc = { documentId: OLD, backDocumentId: BACK }

  it('says what to drop only before the piece: the received frames draw the files alone', () => {
    mount({ idDocument: doc }, held)
    expect(field('inv-id-issued')).not.toBeNull()
    expect(text().includes(TEXTS.pieceHelp)).toBe(false)
    // The head's illustration takes its check once the piece is in (D1 v201).
    expect(document.querySelector('.inv-file-head .iv-illu')?.getAttribute('data-state')).toBe(
      'resolved',
    )
  })

  it('saves the document’s fields and the dates as days, and says a date that is none', async () => {
    const { save } = mount({ idDocument: doc }, held)
    type('inv-id-issued', '02/03/2021')
    type('inv-id-expires', '01/03/2031')
    pick('inv-id-type', 'Carte nationale d’identité')
    type('inv-id-number', 'X4RTBPFW4')
    pick('inv-id-country', 'France')
    pick('inv-id-civility', 'Madame')
    await wait()
    expect(save).toHaveBeenLastCalledWith({
      idDocument: {
        ...doc,
        issuedOn: '2021-03-02',
        expiresOn: '2031-03-01',
        type: 'identity_card',
        number: 'X4RTBPFW4',
        issuingCountry: 'FR',
      },
      civility: 'Mme',
    })
    type('inv-id-born', '31/02/1985')
    expect(text().includes(TEXTS.dateError)).toBe(false)
    leave('inv-id-born')
    expect(text().includes(TEXTS.dateError)).toBe(true)
  })

  it('keeps the birth name on the name while « Identique au nom » is ticked', async () => {
    const { save } = mount({ idDocument: doc }, held)
    expect(check('Identique au nom').checked).toBe(true)
    type('inv-id-last', 'Kervella')
    expect(field('inv-id-birthname')?.value).toBe('Kervella')
    await wait()
    expect(save).toHaveBeenLastCalledWith({
      idDocument: doc,
      lastName: 'Kervella',
      birthName: 'Kervella',
    })
    // Typing another birth name unticks the box.
    type('inv-id-birthname', 'Le Goff')
    expect(check('Identique au nom').checked).toBe(false)
    type('inv-id-last', 'Kervella-Le Goff')
    type('inv-id-first', 'Inès Marie')
    await wait()
    expect(save).toHaveBeenLastCalledWith({
      idDocument: doc,
      lastName: 'Kervella-Le Goff',
      birthName: 'Le Goff',
      firstNames: 'Inès Marie',
    })
    // Ticked again, the birth name is the name.
    act(() => check('Identique au nom').click())
    expect(field('inv-id-birthname')?.value).toBe('Kervella-Le Goff')
    await wait()
    expect(save).toHaveBeenLastCalledWith(
      expect.objectContaining({ birthName: 'Kervella-Le Goff' }),
    )
  })

  it('opens with « Identique au nom » off when the birth name differs', () => {
    mount({ idDocument: doc, lastName: 'Kervella', birthName: 'Le Goff' }, held)
    expect(check('Identique au nom').checked).toBe(false)
    expect(field('inv-id-birthname')?.value).toBe('Le Goff')
  })

  it('keeps a commune of birth by its official code, its name and its department', async () => {
    const { save } = mount({ idDocument: doc }, held)
    await act(async () => undefined)
    pick('inv-id-birth-country', 'France')
    pick('inv-id-birth-commune', 'Quimper')
    await wait()
    expect(save).toHaveBeenLastCalledWith({
      idDocument: doc,
      birthCountry: 'FR',
      birthCommune: '29232',
      birthDepartment: '29',
      birthPlace: 'Quimper',
    })
    // Abroad, the city is typed.
    pick('inv-id-birth-country', 'Belgique')
    type('inv-id-birth-city', 'Liège')
    await wait()
    expect(save).toHaveBeenLastCalledWith({
      idDocument: doc,
      birthCountry: 'BE',
      birthPlace: 'Liège',
    })
  })

  it('adds a second nationality on « Oui », found by its masculine too, and drops it on « Non »', async () => {
    const { save } = mount({ idDocument: doc }, held)
    pick('inv-id-nationality', 'Français')
    expect(field('inv-id-nationality')?.value).toBe('Française')
    expect(field('inv-id-nationality-2')).toBeNull()
    act(() => check('Oui').click())
    pick('inv-id-nationality-2', 'Italien')
    await wait()
    expect(save).toHaveBeenLastCalledWith({ idDocument: doc, nationalities: ['FR', 'IT'] })
    // Each answer carries its own value, which the guide's example ticks (J10, step 3).
    const answers = [...document.querySelectorAll<HTMLInputElement>('[name="inv-id-other"]')]
    expect(answers.map((a) => a.value)).toEqual(['yes', 'no'])
    act(() => check('Non').click())
    expect(field('inv-id-nationality-2')).toBeNull()
    await wait()
    expect(save).toHaveBeenLastCalledWith({ idDocument: doc, nationalities: ['FR'] })
  })

  it('opens « Oui » on a file that already holds two nationalities', () => {
    mount({ idDocument: doc, nationalities: ['FR', 'BE'] }, held)
    expect(check('Oui').checked).toBe(true)
    expect(field('inv-id-nationality-2')?.value).toBe('Belge')
  })
})

const CONTACT: ContactTexts = {
  title: 'Être contactée',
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
const asker = (open: StepContactProps['open'] = null): StepContactProps => ({
  email: 'i•••••@exemple.fr',
  phone: '+33 6 •• •• •• 42',
  open,
  ask: vi.fn(async () => ({ ok: true as const, at: '2026-11-30T10:20:00.000Z' })),
  texts: CONTACT,
})

describe('INV-41 rule 5: under 18 (D1 v214 `IdentiteMineure`)', () => {
  const held = {
    front: { id: OLD, name: 'cni-recto.jpg' },
    back: { id: BACK, name: 'cni-verso.jpg' },
  }
  const doc = { documentId: OLD, backDocumentId: BACK }
  const next = () =>
    [...document.querySelectorAll('a, button')].find((b) => b.textContent === 'Continuer')

  it("counts 18 years to the day, on Paris's day, as core does", () => {
    // 23:30 in UTC is already 1 December in Paris: born on 1 December 2008, she is 18.
    const today = new Date('2026-11-30T23:30:00Z')
    expect(underAge('2008-12-01', today)).toBe(false)
    expect(underAge('2008-12-02', today)).toBe(true)
    // Born on 29 February: 18 on 1 March, not on 28 February (core's `yearsBetween`).
    expect(underAge('2008-02-29', new Date('2026-02-28T12:00:00Z'))).toBe(true)
    expect(underAge('2008-02-29', new Date('2026-03-01T12:00:00Z'))).toBe(false)
    expect(underAge('1985-07-14', today)).toBe(false)
    expect(underAge('', today)).toBe(false)
    expect(underAge('30/11/2010', today)).toBe(false)
  })

  it('says the situation under the birth date and holds « Continuer », named by the box', () => {
    vi.setSystemTime(new Date('2026-11-30T10:00:00Z'))
    mount({ idDocument: doc, birthDate: '1985-07-14' }, held, { minor: asker() })
    expect(document.getElementById('inv-id-minor')).toBeNull()
    expect(next()?.getAttribute('aria-disabled')).not.toBe('true')
    type('inv-id-born', '22/07/2011')
    const box = document.getElementById('inv-id-minor')
    expect(box?.textContent?.includes(TEXTS.minor.body)).toBe(true)
    expect(box?.parentElement?.classList.contains('inv-span-all')).toBe(true)
    expect(next()?.getAttribute('aria-disabled')).toBe('true')
    expect(next()?.getAttribute('aria-describedby')).toBe('inv-id-minor')
    // A date corrected: the journey resumes.
    type('inv-id-born', '22/07/1981')
    expect(document.getElementById('inv-id-minor')).toBeNull()
    expect(next()?.getAttribute('aria-disabled')).not.toBe('true')
  })

  it('opens her request in place on « Demander à être contactée »', () => {
    vi.setSystemTime(new Date('2026-11-30T10:00:00Z'))
    mount({ idDocument: doc, birthDate: '2011-07-22' }, held, { minor: asker() })
    expect(document.querySelector('.inv-contact, form')).toBeNull()
    act(() => button(CONTACT.ask).click())
    const box = document.getElementById('inv-id-minor')
    expect(box?.textContent?.includes(CONTACT.how)).toBe(true)
    // The Outcome's button gives way to the form: one « Demander à être contactée », the form's.
    expect(box?.querySelector('.inv-outcome-act')).toBeNull()
    expect(
      [...(box?.querySelectorAll('button') ?? [])].filter((b) => b.textContent === CONTACT.ask)
        .length,
    ).toBe(1)
  })
})

describe('INV-41 rule 6: a United States nationality (D1 v214 `IdentiteEtatsUnis`)', () => {
  const held = {
    front: { id: OLD, name: 'cni-recto.jpg' },
    back: { id: BACK, name: 'cni-verso.jpg' },
  }
  const doc = { documentId: OLD, backDocumentId: BACK }
  const next = () =>
    [...document.querySelectorAll('a, button')].find((b) => b.textContent === 'Continuer')

  it('says it under « Autre nationalité », and « Continuer » stays active', () => {
    mount({ idDocument: doc, nationalities: ['FR'] }, held, { us: asker() })
    expect(document.getElementById('inv-id-us')).toBeNull()
    act(() => check('Oui').click())
    pick('inv-id-nationality-2', 'Américaine')
    const box = document.getElementById('inv-id-us')
    expect(box?.textContent?.includes(TEXTS.usNationality.body)).toBe(true)
    expect(next()?.getAttribute('aria-disabled')).not.toBe('true')
  })

  it('says it for a first nationality too', () => {
    mount({ idDocument: doc, nationalities: ['US'] }, held, { us: asker() })
    expect(document.getElementById('inv-id-us')).not.toBeNull()
  })

  it('shows a request already sent, never a second form', () => {
    const open = { requestedAt: '2026-11-29T09:00:00.000Z', channel: 'email' as const }
    mount({ idDocument: doc, nationalities: ['US'] }, held, { us: asker(open) })
    const box = document.getElementById('inv-id-us')
    expect(box?.textContent?.includes(CONTACT.open)).toBe(true)
    expect(box?.textContent?.includes(CONTACT.how)).toBe(false)
    expect(
      [...(box?.querySelectorAll('button') ?? [])].some((b) => b.textContent === CONTACT.ask),
    ).toBe(false)
  })
})

describe('INV-106 a new piece in place, read (D1 v228 `MiseAJourRevue`)', () => {
  // The piece that expires, as the block holds it: nothing of it may stay under the new front.
  const EXPIRING = {
    civility: 'Mme',
    lastName: 'Morvan',
    birthName: 'Morvan',
    firstNames: 'Élise',
    birthDate: '1971-06-02',
    birthCountry: 'FR',
    birthCommune: '29232',
    birthPlace: 'Quimper',
    nationalities: ['FR'],
    idDocument: {
      type: 'identity_card',
      number: 'OLD000001',
      issuedOn: '2012-02-15',
      expiresOn: '2027-02-14',
      issuingCountry: 'FR',
      documentId: OLD,
      backDocumentId: OLD,
    },
  }
  const READ = {
    type: 'passport',
    number: 'DEMO00123',
    issuedOn: '2026-11-02',
    expiresOn: '2036-11-01',
    issuingCountry: 'FR',
    civility: 'Mme',
    lastName: 'MORVAN',
    firstNames: 'Élise Anne',
    birthDate: '1971-06-02',
    birthPlace: 'Quimper',
    birthCountry: 'FR',
    nationality: 'FR',
    read: 12,
  }

  function mountInline() {
    const save = vi.fn<Save>(async () => ({ ok: true as const, at: '2026-11-30T10:02:00Z' }))
    let answer: (r: { ok: true; reading: typeof READ }) => void = () => undefined
    const read = vi.fn(
      () =>
        new Promise<{ ok: true; reading: typeof READ }>((resolve) => {
          answer = resolve
        }),
    )
    document.body.innerHTML = '<div></div>'
    root = createRoot(document.body.lastElementChild as HTMLElement)
    act(() =>
      root?.render(
        <Identity
          initial={EXPIRING}
          savedAt="2026-03-12T10:00:00Z"
          save={save}
          pieces={{ front: null, back: null }}
          send={sender()}
          countries={COUNTRIES}
          nationalities={NATIONALITIES}
          texts={TEXTS}
          inline={{
            read,
            readTexts: {
              doing: 'Nous lisons votre pièce…',
              check: 'Vérifiez les informations lues',
              unread: 'Nous n’avons pas pu lire votre pièce.',
              save: 'Enregistrer',
            },
          }}
          locale="fr"
        />,
      ),
    )
    return { save, read, answer: (r = READ) => answer({ ok: true, reading: r }) }
  }

  it('saves nothing of the piece or of its reading before « Enregistrer », then what she checked', async () => {
    const { save, read, answer } = mountInline()
    await choose(jpeg('passeport.jpg'))
    expect(read).toHaveBeenCalledWith(FRONT)
    // Read for longer than a save's delay: nothing goes out, the fields wait for the reading.
    await wait(3000)
    expect(save).not.toHaveBeenCalled()
    expect(text().includes('Nous lisons votre pièce…')).toBe(true)
    expect(field('inv-id-number')).toBeNull()
    await act(async () => answer())
    await wait(3000)
    expect(save).not.toHaveBeenCalled()
    expect(field('inv-id-number')?.value).toBe('DEMO00123')
    expect(text().includes('Vérifiez les informations lues')).toBe(true)
    // What she corrects is kept with what was read.
    type('inv-id-first', 'Élise')
    await wait(3000)
    expect(save).not.toHaveBeenCalled()
    const accept = button('Enregistrer')
    expect(accept.getAttribute('aria-disabled')).toBe(null)
    await act(async () => accept.click())
    for (let i = 0; i < 5; i += 1) await act(async () => undefined)
    expect(save).toHaveBeenCalledTimes(1)
    const saved = save.mock.calls[0]?.[0] as typeof EXPIRING
    expect(saved.idDocument).toEqual({
      documentId: FRONT,
      type: 'passport',
      number: 'DEMO00123',
      issuedOn: '2026-11-02',
      expiresOn: '2036-11-01',
      issuingCountry: 'FR',
    })
    expect([saved.lastName, saved.birthName, saved.firstNames]).toEqual([
      'MORVAN',
      'MORVAN',
      'Élise',
    ])
    expect(JSON.stringify(saved).includes(OLD)).toBe(false)
    // #335: a value read and changed by her: the save accepts no reading.
    expect(save.mock.calls[0]?.length).toBe(1)
  })

  it('#335: saved as read, the save names the piece whose reading she accepts', async () => {
    const { save, answer } = mountInline()
    await choose(jpeg('passeport.jpg'))
    await act(async () => answer())
    await act(async () => button('Enregistrer').click())
    for (let i = 0; i < 5; i += 1) await act(async () => undefined)
    expect(save).toHaveBeenCalledTimes(1)
    expect(save.mock.calls[0]?.[1]).toEqual({ readingOf: FRONT })
    // What she edits next is hers: the following save names no reading.
    type('inv-id-first', 'Élise')
    await wait(3000)
    expect(save).toHaveBeenCalledTimes(2)
    expect(save.mock.calls[1]?.length).toBe(1)
  })

  it('#335: the accepting save failed, a value she changes next names no reading', async () => {
    const { save, answer } = mountInline()
    save.mockResolvedValueOnce({ ok: false, status: 503 })
    await choose(jpeg('passeport.jpg'))
    await act(async () => answer())
    await act(async () => button('Enregistrer').click())
    for (let i = 0; i < 5; i += 1) await act(async () => undefined)
    expect(save.mock.calls[0]?.[1]).toEqual({ readingOf: FRONT })
    type('inv-id-first', 'Élise')
    await wait(3000)
    expect(save).toHaveBeenCalledTimes(2)
    expect(save.mock.calls[1]?.length).toBe(1)
  })

  it('keeps « Enregistrer » off while the new piece misses a field or its back', async () => {
    const { save, answer } = mountInline()
    await choose(jpeg('cni-recto.jpg'))
    await act(async () =>
      answer({ ...READ, type: 'identity_card', number: null as unknown as string, read: 10 }),
    )
    expect(button('Enregistrer').getAttribute('aria-disabled')).toBe('true')
    type('inv-id-number', 'DEMO00124')
    expect(button('Enregistrer').getAttribute('aria-disabled')).toBe('true')
    await choose(jpeg('cni-verso.jpg'))
    expect(button('Enregistrer').getAttribute('aria-disabled')).toBe(null)
    await wait(3000)
    expect(save).not.toHaveBeenCalled()
  })
})

describe('#335 keptAsRead: the block saved is the one the reading filled', () => {
  const FILLED = {
    civility: 'Mme',
    lastName: 'MORVAN',
    birthName: 'MORVAN',
    firstNames: 'Élise Anne',
    birthDate: '1971-06-02',
    birthCountry: 'FR',
    nationalities: ['FR'],
    idDocument: {
      documentId: 'front',
      type: 'identity_card',
      number: 'DEMO00123',
      issuedOn: '2026-11-02',
      expiresOn: '2036-11-01',
      issuingCountry: 'FR',
    },
  }
  const doc = (more: Record<string, unknown>) => ({
    ...FILLED,
    idDocument: { ...FILLED.idDocument, ...more },
  })

  it('a commune picked for a birth in France, or the back dropped, keeps it', () => {
    expect(keptAsRead(FILLED, FILLED)).toBe(true)
    const picked = {
      ...FILLED,
      birthCommune: '29232',
      birthDepartment: '29',
      birthPlace: 'Quimper',
    }
    expect(keptAsRead(picked, FILLED)).toBe(true)
    expect(keptAsRead(doc({ backDocumentId: 'back' }), FILLED)).toBe(true)
  })

  it('a value changed or added by her undoes it: the number, a nationality, a city abroad', () => {
    expect(keptAsRead(doc({ number: 'DEMO00124' }), FILLED)).toBe(false)
    expect(keptAsRead({ ...FILLED, nationalities: ['FR', 'BE'] }, FILLED)).toBe(false)
    expect(keptAsRead(without(FILLED, 'civility'), FILLED)).toBe(false)
    const abroad = { ...FILLED, birthCountry: 'BE', birthPlace: 'Liège' }
    expect(keptAsRead({ ...abroad, birthPlace: 'Namur' }, abroad)).toBe(false)
    expect(keptAsRead(doc({ source: 'client_upload' }), FILLED)).toBe(false)
  })
})

function without(data: Record<string, unknown>, key: string) {
  const { [key]: _, ...rest } = data
  return rest
}

// #933: the rail reads each face dropped (D1 `Identite`, `IdentiteChamps`): each value proposed
// on its field, nothing kept until she accepts it or types over it.
const READ: IdentityReading = {
  type: 'identity_card',
  number: 'DEMO00042',
  issuedOn: null,
  expiresOn: '2032-05-11',
  issuingCountry: 'FR',
  civility: 'Mme',
  lastName: 'KERVELLA',
  firstNames: 'Ines, Marie',
  birthDate: '1991-07-22',
  birthPlace: 'Liège',
  birthCountry: 'BE',
  nationality: 'FR',
  read: 10,
}
const READER_TEXTS: IdentityReader['texts'] = {
  arrival: 'Commencez par déposer votre pièce d’identité. Nous y lisons vos informations.',
  reading: 'Nous lisons votre pièce pour remplir les champs à votre place.',
  read: 'Votre pièce est lue. Vérifiez chaque information.',
  row: 'Lecture du document…',
  count: {
    one: '1 information lue, à accepter',
    many: '{{count}} informations lues, à accepter une par une',
    failed: 'Lecture impossible pour le moment : saisissez les informations vous-même.',
  },
  note: 'La lecture prend quelques secondes. Vous n’êtes pas obligée d’attendre : {{skip}}.',
  skip: 'saisir les informations moi-même',
  source: 'Lu sur votre document',
  sr: 'Lecture de votre pièce en cours',
}
/** A reader whose answers wait until `answer` gives them, face by face. */
function reader() {
  const pending: ((r: Awaited<ReturnType<IdentityReader['read']>>) => void)[] = []
  const read = vi.fn(
    (_id: string) =>
      new Promise<Awaited<ReturnType<IdentityReader['read']>>>((resolve) => pending.push(resolve)),
  )
  return {
    reader: { read, store: `file-${Math.random()}:identity`, texts: READER_TEXTS },
    read,
    answer: async (r: Awaited<ReturnType<IdentityReader['read']>>) => {
      await act(async () => pending.shift()?.(r))
      for (let i = 0; i < 3; i += 1) await act(async () => undefined)
    },
  }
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

describe('INV-41 the automatic reading in the rail (#933, D1 `IdentiteChamps`)', () => {
  it('reads the front: the row and the fields wait, « Continuer » too, nothing read is saved', async () => {
    const r = reader()
    const { save } = mount({}, undefined, undefined, undefined, r.reader)
    expect(text().includes('Nous y lisons vos informations.')).toBe(true)
    await choose(jpeg('cni-recto.jpg'))
    expect(r.read).toHaveBeenCalledWith(FRONT)
    expect(text().includes('Lecture du document…')).toBe(true)
    expect(text().includes('Nous lisons votre pièce')).toBe(true)
    expect(text().includes('saisir les informations moi-même')).toBe(true)
    expect(field('inv-id-number')).toBeNull()
    expect(off()).toBe(true)
    await r.answer({ ok: true, reading: READ })
    expect(text().includes('10 informations lues, à accepter une par une')).toBe(true)
    expect(text().includes('Votre pièce est lue.')).toBe(true)
    expect(field('inv-id-number')?.value).toBe('DEMO00042')
    expect(field('inv-id-expires')?.value).toBe('11/05/2032')
    expect(tagOf('inv-id-number')?.includes('Lu sur votre document')).toBe(true)
    // The engine gives no confidence: the tag claims none.
    expect(tagOf('inv-id-number')?.includes('Lecture nette')).toBe(false)
    // Not read on the piece: the field says so while it is empty.
    expect(tagOf('inv-id-issued')).toBe('Non lu sur votre document. À saisir.')
    expect(off()).toBe(true)
    await wait()
    expect(save).toHaveBeenLastCalledWith({ idDocument: { documentId: FRONT } })
  })

  it('one file read as both faces is the back too: no back is asked, removing it takes both', async () => {
    const r = reader()
    const { save } = mount({}, undefined, undefined, undefined, r.reader)
    await choose(jpeg('cni-recto-verso.jpg'))
    expect(text().includes('Glissez ici le verso')).toBe(true)
    await r.answer({ ok: true, reading: { ...READ, sides: 'both' } })
    expect(text().includes(TEXTS.bothSides)).toBe(true)
    expect(text().includes('Recto et verso · 10 informations lues')).toBe(true)
    expect(text().includes('Glissez ici le verso')).toBe(false)
    expect(text().includes(TEXTS.backHelp)).toBe(false)
    await wait()
    expect(save).toHaveBeenLastCalledWith({
      idDocument: { documentId: FRONT, backDocumentId: FRONT },
    })
    act(() => button('Retirer le document').click())
    await wait()
    expect(text().includes(TEXTS.bothSides)).toBe(false)
    expect(JSON.stringify(save.mock.lastCall?.[0]).includes('backDocumentId')).toBe(false)
  })

  it('never takes a passport read as both faces for a back', async () => {
    const r = reader()
    const { save } = mount({}, undefined, undefined, undefined, r.reader)
    await choose(jpeg('passeport.jpg'))
    await r.answer({ ok: true, reading: { ...READ, type: 'passport', sides: 'both' } })
    expect(text().includes(TEXTS.bothSides)).toBe(false)
    await wait()
    expect(JSON.stringify(save.mock.lastCall?.[0]).includes('backDocumentId')).toBe(false)
  })

  it('one face read as the front still asks for the back', async () => {
    const r = reader()
    mount({}, undefined, undefined, undefined, r.reader)
    await choose(jpeg('cni-recto.jpg'))
    await r.answer({ ok: true, reading: { ...READ, sides: 'front' } })
    expect(text().includes(TEXTS.bothSides)).toBe(false)
    expect(text().includes('Glissez ici le verso')).toBe(true)
  })

  it('« Accepter » saves the value read, « Annuler » takes it back to its proposal', async () => {
    const r = reader()
    const { save } = mount({}, undefined, undefined, undefined, r.reader)
    await choose(jpeg('cni-recto.jpg'))
    await r.answer({ ok: true, reading: READ })
    acceptOn('inv-id-number')
    await wait()
    expect(save).toHaveBeenLastCalledWith({
      idDocument: { documentId: FRONT, number: 'DEMO00042' },
    })
    expect(tagOf('inv-id-number')?.startsWith('Accepté, lu sur votre document')).toBe(true)
    // The guide points at each « Accepter » left, and at none once accepted (`PROPOSED`).
    const pointed = [...document.querySelectorAll(PROPOSED)]
    expect(pointed.length > 0 && pointed.every((b) => b.textContent === 'Accepter')).toBe(true)
    expect(
      pointed.some((b) => b.closest('.iv-proposed')?.contains(field('inv-id-number') ?? null)),
    ).toBe(false)
    act(() => button('Annuler').click())
    await wait()
    expect(save).toHaveBeenLastCalledWith({ idDocument: { documentId: FRONT } })
    expect(field('inv-id-number')?.value).toBe('DEMO00042')
    expect(tagOf('inv-id-number')?.startsWith('Lu sur votre document')).toBe(true)
  })

  it('a value typed over is hers, and the field says what the piece gave', async () => {
    const r = reader()
    const { save } = mount({}, undefined, undefined, undefined, r.reader)
    await choose(jpeg('cni-recto.jpg'))
    await r.answer({ ok: true, reading: READ })
    type('inv-id-first', 'Inès, Marie')
    await wait()
    expect(save.mock.lastCall?.[0]).toEqual({
      idDocument: { documentId: FRONT },
      firstNames: 'Inès, Marie',
    })
    expect(tagOf('inv-id-first')).toBe('Corrigé par vous. Lu sur le document : « Ines, Marie »')
  })

  it('every value accepted opens « Continuer », and the save says the reading was accepted', async () => {
    const r = reader()
    const { save } = mount({}, undefined, undefined, undefined, r.reader)
    await choose(jpeg('cni-recto.jpg'))
    await r.answer({ ok: true, reading: { ...READ, issuedOn: '2022-05-12' } })
    for (const id of [
      'inv-id-issued',
      'inv-id-expires',
      'inv-id-type',
      'inv-id-number',
      'inv-id-country',
      'inv-id-civility',
      'inv-id-last',
      'inv-id-first',
      'inv-id-born',
      'inv-id-birth-country',
      'inv-id-nationality',
    ]) {
      expect(off()).toBe(true)
      acceptOn(id)
    }
    await wait()
    const [data, options] = save.mock.lastCall ?? []
    expect(options).toEqual({ readingOf: FRONT })
    expect(data).toEqual({
      idDocument: {
        documentId: FRONT,
        type: 'identity_card',
        number: 'DEMO00042',
        issuedOn: '2022-05-12',
        expiresOn: '2032-05-11',
        issuingCountry: 'FR',
      },
      civility: 'Mme',
      lastName: 'KERVELLA',
      birthName: 'KERVELLA',
      firstNames: 'Ines, Marie',
      birthDate: '1991-07-22',
      birthCountry: 'BE',
      birthPlace: 'Liège',
      nationalities: ['FR'],
    })
    // A card asks its back before « Continuer ».
    expect(off()).toBe(true)
  })

  it('a value she typed where nothing was read keeps the save hers, every proposal accepted', async () => {
    const r = reader()
    const { save } = mount({}, undefined, undefined, undefined, r.reader)
    await choose(jpeg('cni-recto.jpg'))
    await r.answer({
      ok: true,
      reading: {
        ...READ,
        type: null,
        issuingCountry: null,
        civility: null,
        firstNames: null,
        birthDate: null,
        birthCountry: null,
        birthPlace: null,
        nationality: null,
        read: 3,
      },
    })
    type('inv-id-first', 'Typed By Her')
    for (const id of ['inv-id-number', 'inv-id-expires', 'inv-id-last']) acceptOn(id)
    await wait()
    const [data, options] = save.mock.lastCall ?? []
    expect((data as Record<string, unknown>).firstNames).toBe('Typed By Her')
    expect(options).toBeUndefined()
  })

  it('coming back to the step finds the reading as it was, without reading again', async () => {
    const r = reader()
    window.sessionStorage.setItem(
      `inv-read:${r.reader.store}`,
      JSON.stringify({
        counts: { [FRONT]: 1 },
        read: { number: 'DEMO00042' },
        from: { number: FRONT },
        fate: { number: 'proposed' },
        status: 'read',
      }),
    )
    mount(
      { idDocument: { documentId: FRONT } },
      { front: { id: FRONT, name: 'cni-recto.jpg' }, back: null },
      undefined,
      undefined,
      r.reader,
    )
    await act(async () => undefined)
    expect(r.read).not.toHaveBeenCalled()
    expect(field('inv-id-number')?.value).toBe('DEMO00042')
    expect(tagOf('inv-id-number')?.startsWith('Lu sur votre document')).toBe(true)
  })

  it('a piece not read leaves the fields hers to type, as before the reading', async () => {
    const r = reader()
    mount({}, undefined, undefined, undefined, r.reader)
    await choose(jpeg('cni-recto.jpg'))
    await r.answer({ ok: false })
    expect(text().includes('Le recto est bien reçu. Ajoutez le verso.')).toBe(true)
    // The row says the reading did not happen (the day's share spent, the engine away).
    expect(text().includes('Lecture impossible pour le moment')).toBe(true)
    expect(field('inv-id-number')?.value).toBe('')
    expect(document.querySelector('.iv-proposed')).toBeNull()
  })

  it('« saisir les informations moi-même » opens the fields, and a late reading is dropped', async () => {
    const r = reader()
    mount({}, undefined, undefined, undefined, r.reader)
    await choose(jpeg('cni-recto.jpg'))
    act(() => button('saisir les informations moi-même').click())
    expect(field('inv-id-number')?.value).toBe('')
    await r.answer({ ok: true, reading: READ })
    expect(field('inv-id-number')?.value).toBe('')
    expect(document.querySelector('.iv-proposed')).toBeNull()
  })

  it('the back adds what the front left, and taking it back drops its proposals', async () => {
    const r = reader()
    mount({}, undefined, undefined, undefined, r.reader)
    await choose(jpeg('cni-recto.jpg'))
    await r.answer({ ok: true, reading: READ })
    await choose(jpeg('cni-verso.jpg'), 0)
    expect(r.read).toHaveBeenLastCalledWith(BACK)
    await r.answer({
      ok: true,
      reading: { ...READ, number: 'AUTRE', issuedOn: '2022-05-12', read: 2 },
    })
    expect(field('inv-id-number')?.value).toBe('DEMO00042')
    expect(field('inv-id-issued')?.value).toBe('12/05/2022')
    expect(text().includes('2 informations lues, à accepter une par une')).toBe(true)
    const back = document.querySelectorAll<HTMLButtonElement>(
      'button[aria-label="Retirer le document"]',
    )[1]
    act(() => back?.click())
    expect(field('inv-id-issued')?.value).toBe('')
  })
})

describe('birthOf, a birth place read', () => {
  const communes = [
    { code: '29232', name: 'Quimper', department: { code: '29', name: 'Finistère' } },
    { code: '29233', name: 'Quimperlé', department: { code: '29', name: 'Finistère' } },
    { code: '01001', name: 'Saint-Denis', department: { code: '01', name: 'Ain' } },
    { code: '93066', name: 'Saint-Denis', department: { code: '93', name: 'Seine-Saint-Denis' } },
  ]
  it('finds the commune one alone bears, and none of a name several bear', () => {
    expect(birthOf(JSON.stringify({ country: 'FR', place: 'QUIMPER' }), communes)).toEqual({
      country: 'FR',
      commune: '29232',
      department: '29',
      city: '',
    })
    expect(birthOf(JSON.stringify({ country: 'FR', place: 'Saint Denis' }), communes).commune).toBe(
      null,
    )
    expect(birthOf(JSON.stringify({ country: 'BE', place: 'Liège' }), communes)).toEqual({
      country: 'BE',
      commune: null,
      department: null,
      city: 'Liège',
    })
  })
})

describe('INV-41, a new front after one file read as both faces (#1197)', () => {
  it('a first photo retaken on the phone lets the old one go as the back too', async () => {
    const RETAKEN = '99999999-8888-4777-8666-555555555555'
    const answers = [
      { state: 'received' as const, documentId: FRONT, documentIds: [FRONT] },
      { state: 'received' as const, documentId: RETAKEN, documentIds: [RETAKEN] },
    ]
    const capture: PieceCapture = {
      open: vi.fn(async () => ({
        ok: true as const,
        id: 'c1',
        path: `/capture/${'f'.repeat(43)}`,
      })),
      state: vi.fn(
        async () =>
          answers.shift() ?? {
            state: 'received' as const,
            documentId: RETAKEN,
            documentIds: [RETAKEN],
          },
      ),
      texts: {
        title: 'Prendre la photo avec mon téléphone',
        text: 'Scannez ce code.',
        qr: 'Code QR',
        waiting: 'En attente…',
        connected: 'Connecté.',
        expired: 'Expiré.',
        failed: 'Échec.',
        again: 'Nouveau code',
        photo: 'Photo prise avec le téléphone',
      },
    }
    const r = reader()
    const { save } = mount({}, { front: null, back: null }, undefined, capture, r.reader)
    await act(async () => button(TEXTS.front.phone).click())
    await act(async () => vi.advanceTimersByTimeAsync(POLL_MS))
    expect(r.read).toHaveBeenLastCalledWith(FRONT)
    await r.answer({ ok: true, reading: { ...READ, sides: 'both' } })
    await wait()
    expect(text().includes(TEXTS.bothSides)).toBe(true)
    // The first photo retaken: a new front, one face.
    await act(async () => vi.advanceTimersByTimeAsync(POLL_MS))
    expect(r.read).toHaveBeenLastCalledWith(RETAKEN)
    await r.answer({ ok: true, reading: { ...READ, sides: 'front' } })
    await wait()
    const doc = JSON.stringify(save.mock.lastCall?.[0])
    expect([doc.includes(RETAKEN), doc.includes(FRONT)]).toEqual([true, false])
    expect(text().includes(TEXTS.bothSides)).toBe(false)
  })
})
