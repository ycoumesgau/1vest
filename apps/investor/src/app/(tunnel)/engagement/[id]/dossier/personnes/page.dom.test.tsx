// INV-64 « Personnes » as a page, read and used (D1 v269 `Personnes`, (suite) v29
// `FiscalitePersonnesEtats` points 11 and 15): the cards, the incomplete first, each line with
// where it came from; « Fournir » puts the drop zone in place; the piece is read, its values
// proposed, accepted, written; the signature rule beside; the bar counts the cards left. What #1090
// has not drawn is not shown.

import { act, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EntityFile, EntityFileItem, EntityFileSection } from '@/lib/entity-file'
import type { EntityPeople, EntityPersonCard, PersonReport } from '@/lib/entity-people'
import type { Tunnel } from '@/lib/tunnel'

const read = vi.hoisted(() => ({
  tunnel: null as unknown,
  file: null as unknown,
  people: null as unknown,
  /** The entity's holder: `writesToAdviser` when a firm follows it (#1307). */
  holder: null as unknown,
}))
// The entity read for « Écrire à mon conseiller » (#1258).
vi.mock('@/lib/core', async (load) => {
  const m = await load<typeof import('@/lib/core')>()
  return { ...m, api: { ...m.api, holder: async () => read.holder } }
})
const refresh = vi.fn()
const push = vi.fn()
vi.mock('@1vest/portal/server', () => ({
  locale: async () => 'fr',
  callCore: vi.fn(),
  caller: vi.fn(),
}))
// The space's head, drawn plain around an entity's own file (D1 (suite) v61).
vi.mock('@1vest/portal/client', async (load) => ({
  ...(await load<object>()),
  PageHead: ({ title }: { title: string }) => (
    <header className="test-spacehead">
      <h1>{title}</h1>
    </header>
  ),
}))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
  notFound: () => {
    throw new Error('not found')
  },
  useRouter: () => ({ push, refresh }),
}))
const actions = vi.hoisted(() => ({
  preparePersonPiece: vi.fn(async (..._a: unknown[]) => ({
    ok: true as const,
    key: 'k',
    url: 'https://bucket/k',
  })),
  filePersonPiece: vi.fn(async (..._a: unknown[]) => ({
    ok: true as const,
    id: 'd-1',
    name: 'cni-bastien-recto.jpg',
  })),
  readPersonPiece: vi.fn(),
  savePersonPiece: vi.fn(async (..._a: unknown[]) => ({ ok: true }) as const),
  savePersonCard: vi.fn(async (..._a: unknown[]) => ({ ok: true }) as const),
  withdrawPersonPiece: vi.fn(async (..._a: unknown[]) => ({ ok: true }) as const),
  sendPeople: vi.fn(async (_id: string) => ({ ok: true }) as const),
  saveSignatureRule: vi.fn(async (..._a: unknown[]) => ({ ok: true }) as const),
  prepareNewPiece: vi.fn(async (..._a: unknown[]) => ({
    ok: true as const,
    key: 'k',
    url: 'https://bucket/k',
  })),
  fileNewPiece: vi.fn(async (..._a: unknown[]) => ({
    ok: true as const,
    id: '0b6c1e2f-4a5b-4c6d-8e7f-9a0b1c2d3e4f',
    name: 'cni-celeste.jpg',
  })),
  readNewPiece: vi.fn(),
  withdrawNewPiece: vi.fn(async (..._a: unknown[]) => ({ ok: true }) as const),
  addPerson: vi.fn(async (..._a: unknown[]) => ({ ok: true }) as const),
  removePerson: vi.fn(async (..._a: unknown[]) => ({ ok: true }) as const),
  restorePerson: vi.fn(async (..._a: unknown[]) => ({ ok: true }) as const),
  reportPerson: vi.fn(
    async (..._a: unknown[]) => ({ ok: true }) as { ok: true } | { ok: false; status: number },
  ),
}))
vi.mock('./actions', () => actions)
const itemPieces = vi.hoisted(() => ({
  prepareItemPiece: vi.fn(async (..._a: unknown[]) => ({
    ok: true as const,
    key: 'k',
    url: 'https://bucket/k',
  })),
  fileItemPiece: vi.fn(async (..._a: unknown[]) => ({ ok: true as const, id: 'd-deleg' })),
  readItemAccounts: vi.fn(),
}))
vi.mock('../piece-actions', () => itemPieces)
vi.mock('@/components/file/capture-actions', () => ({
  openCaptureLink: vi.fn(),
  captureLinkState: vi.fn(),
}))
vi.mock('@/lib/tunnel', async (load) => {
  const real = await load<typeof import('@/lib/tunnel')>()
  return {
    ...real,
    readTunnel: async () => read.tunnel,
    readEntityFile: async () => read.file,
  }
})
vi.mock('@/lib/entity-people-read', () => ({ readEntityPeople: async () => read.people }))
vi.mock('@1vest/places', async (load) => {
  const real = await load<typeof import('@1vest/places')>()
  return { ...real, loadCommunes: async () => [] }
})
vi.mock('@/lib/text', async (load) => {
  const real = await load<typeof import('@/lib/text')>()
  return { ...real, sayer: async () => real.texts('fr') }
})
const { default: Page } = await import('./page')
const { PeopleView } = await import('./view')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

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

const ID = '6f1c0d2e-3a4b-4c5d-8e6f-7a8b9c0d1e2f'
const nb = /[\u00a0\u202f]/g
const CAN = { provide: false, replace: false, assign: false, waive: false, write: false }
const PAUL = {
  userId: 'u-paul',
  name: 'Paul Estève',
  role: 'preparer' as const,
  officer: null,
  civility: 'M.',
  until: null,
  fills: true,
  you: true,
}
const item = (
  over: Partial<EntityFileItem> & Pick<EntityFileItem, 'id' | 'kind' | 'status'>,
): EntityFileItem => ({
  on: 'file',
  section: 'people',
  addressee: PAUL,
  dueOn: null,
  dueWhen: null,
  providedAt: null,
  acceptedAt: null,
  source: 'upload',
  rejection: null,
  messages: 0,
  waiverAsked: null,
  waiverRefused: null,
  linksProposed: 0,
  partial: null,
  can: CAN,
  ...over,
})
const ITEMS = [
  item({
    id: 'r-ids',
    kind: 'people_identity_documents',
    status: 'requested',
    can: { ...CAN, provide: true },
  }),
  item({ id: 'r-powers', kind: 'signatory_powers', status: 'in_review' }),
]
const TOTALS = {
  total: 2,
  provided: 1,
  toProvide: 1,
  toProvideMine: 1,
  refused: 0,
  inReview: 1,
  waiverRequested: 0,
}
const section = (over: Partial<EntityFileSection> = {}): EntityFileSection => ({
  key: 'people',
  totals: TOTALS,
  items: ITEMS,
  canSend: false,
  sendRefusal: 'answers_missing',
  state: 'open',
  sentAt: null,
  acceptedAt: null,
  ...over,
})
const file = (over: Partial<EntityFile> = {}): EntityFile => ({
  subscriptionId: ID,
  holderId: 'h-corbelie',
  fileId: 'f-1',
  status: 'draft',
  kind: 'holding',
  savedAt: null,
  totals: TOTALS,
  sections: [section()],
  team: [PAUL],
  canFill: true,
  ...over,
})
const SC = 'SC Montclar Patrimoine'
const person = (over: Partial<EntityPersonCard> & Pick<EntityPersonCard, 'id'>) =>
  ({
    civility: 'M',
    firstNames: '',
    lastName: '',
    office: null,
    representative: false,
    signatory: null,
    owner: null,
    identity: {
      birthDate: null,
      birthPlace: null,
      birthCountry: null,
      nationalities: [],
      source: null,
      birthSource: null,
      readOnly: false,
    },
    residence: { address: null, source: null },
    entityFunction: null,
    contact: false,
    idDocument: null,
    piece: { status: 'requested', files: [] },
    publicFunction: null,
    missing: [],
    can: { provide: false, withdraw: false, edit: false },
    ...over,
  }) as EntityPersonCard
/** D1 v269: Bastien without his piece, Hugues and Aurélie complete. */
const BASTIEN = person({
  id: 'p-bastien',
  firstNames: 'Bastien',
  lastName: 'Montclar',
  owner: {
    shareBp: 3200,
    basis: 'capital',
    links: [{ type: 'owns_capital', percentBp: 4000, into: SC }],
    proposed: true,
  },
  identity: {
    birthDate: null,
    birthPlace: null,
    birthCountry: null,
    nationalities: [],
    source: 'cap_table',
    birthSource: null,
    readOnly: false,
  },
  missing: ['id_document', 'identity', 'residence', 'public_function'],
  can: { provide: true, withdraw: false, edit: true },
})
const done = (over: Partial<EntityPersonCard> & Pick<EntityPersonCard, 'id'>) =>
  person({
    representative: true,
    signatory: { pending: true },
    publicFunction: { isPep: false, closeToPep: false, source: 'team' },
    piece: { status: 'received', files: [] },
    can: { provide: false, withdraw: false, edit: true },
    ...over,
  })
const HUGUES = done({
  id: 'p-hugues',
  firstNames: 'Hugues',
  lastName: 'Montclar',
  office: 'president',
  owner: {
    shareBp: 6800,
    basis: 'capital',
    links: [
      { type: 'owns_capital', percentBp: 2000, into: null },
      { type: 'usufruct', percentBp: 6000, into: SC },
    ],
    proposed: false,
  },
  identity: {
    birthDate: '1958-03-12',
    birthPlace: 'Lyon (69)',
    birthCountry: 'FR',
    nationalities: ['FR'],
    source: 'document',
    birthSource: null,
    readOnly: true,
  },
  residence: {
    address: {
      line1: '3 montée de la Démonstration',
      postalCode: '69001',
      city: 'Lyon',
      country: 'FR',
    },
    source: 'team',
  },
  idDocument: {
    type: 'identity_card',
    number: 'DEMO00101',
    expiresOn: '2031-09-08',
    source: 'document',
  },
})
const AURELIE = done({
  id: 'p-aurelie',
  civility: 'Mme',
  firstNames: 'Aurélie',
  lastName: 'Montclar',
  office: 'chief_executive',
  owner: {
    shareBp: 4800,
    basis: 'capital',
    links: [{ type: 'bare_ownership', percentBp: 6000, into: SC }],
    proposed: false,
  },
  identity: {
    birthDate: '1986-06-27',
    birthPlace: 'Lyon (69)',
    birthCountry: 'FR',
    nationalities: ['FR'],
    source: 'document',
    birthSource: null,
    readOnly: true,
  },
  residence: {
    address: {
      line1: '41 cours de la Démonstration',
      postalCode: '69006',
      city: 'Lyon',
      country: 'FR',
    },
    source: 'team',
  },
  idDocument: {
    type: 'passport',
    number: 'DEMO00102',
    expiresOn: '2030-01-19',
    source: 'document',
  },
})
const people = (over: Partial<EntityPeople> = {}): EntityPeople => ({
  itemId: 'r-ids',
  persons: [BASTIEN, HUGUES, AURELIE],
  rule: {
    kind: 'two_of_n',
    limit: null,
    signatories: ['Hugues Montclar', 'Aurélie Montclar'],
    reference: 'article 14',
    document: {
      id: 'd-statuts',
      title: 'statuts-corbelie-participations.pdf',
      at: '2026-11-24T10:00:00Z',
    },
    status: 'in_review',
    itemId: 'r-powers',
    people: null,
    source: null,
    articles: [{ id: 'd-statuts', title: 'statuts-corbelie-participations.pdf' }],
    commitment: 500_000_000,
    // In review (v269): 1vest's to judge, no « Modifier ».
    canEdit: false,
  },
  canFill: true,
  ...over,
})
const tunnel = (): Tunnel => ({
  subscriptionId: ID,
  reference: 'S-1',
  status: 'kyb_in_progress',
  fund: { id: 'f-1', name: '1vest Scale-up Fund IV' },
  entity: { holderId: 'h-corbelie', name: 'Corbélie Participations SAS' },
  phases: [
    { key: 'vehicle', state: 'done', lockedBy: null },
    { key: 'entity_file', state: 'current', lockedBy: null },
    { key: 'commitment', state: 'open', lockedBy: null },
    { key: 'signatures', state: 'locked', lockedBy: 'file_approval' },
    { key: 'acceptance', state: 'locked', lockedBy: 'signatures' },
  ],
  current: 'entity_file',
  expected: {
    party: 'you',
    phase: 'entity_file',
    items: { choosing: false, entities: [], toReplace: 0, toProvide: 1 } as never,
  },
  contact: { name: 'Grégoire Aubertin-Lesueur', email: 'g@exemple.fr', phone: '01 00 00 00 17' },
})

let root: Root | undefined
const realXhr = globalThis.XMLHttpRequest
beforeEach(() => {
  read.holder = null
  read.tunnel = tunnel()
  read.file = file()
  read.people = people()
  for (const f of Object.values(actions)) f.mockClear()
  for (const f of Object.values(itemPieces)) f.mockClear()
  globalThis.XMLHttpRequest = FakeXhr as unknown as typeof XMLHttpRequest
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  refresh.mockReset()
  push.mockReset()
  document.body.innerHTML = ''
  window.sessionStorage.clear()
  window.location.hash = ''
  globalThis.XMLHttpRequest = realXhr
})

const element = async () => (await Page({ params: Promise.resolve({ id: ID }) })) as ReactElement
const page = async () => {
  document.body.innerHTML = renderToStaticMarkup(await element())
  return document.body
}
const mount = async () => {
  const el = await element()
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => root?.render(el))
  return host
}
const text = (node: Element | null | undefined) => node?.textContent?.replace(nb, ' ') ?? ''
const all = (sel: string, from: ParentNode = document) => [...from.querySelectorAll(sel)]
const button = (label: string, from: ParentNode = document) =>
  all('button', from).find((b) => text(b) === label) as HTMLButtonElement | undefined
const click = async (el: Element | undefined) => {
  expect(el).toBeTruthy()
  await act(async () => (el as HTMLElement).click())
}
const kv = (box: Element | null | undefined) =>
  all('dt', box ?? document).map((dt) => `${text(dt)}: ${text(dt.nextElementSibling)}`)
const cardOf = (name: string) =>
  all('.iv-foldcard').find((c) => text(c.querySelector('.iv-foldcard__title')) === name)
const ticks = async (n = 6) => {
  for (let i = 0; i < n; i += 1) await act(async () => undefined)
}
const choose = async (file: File, at = 0) => {
  const input = document.querySelectorAll('.iv-drop > input[type=file]')[at] as HTMLInputElement
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await ticks()
}
const jpeg = (name: string) => new File(['jpeg'], name, { type: 'image/jpeg' })
const VALUES = {
  type: 'identity_card',
  number: 'DEMO00103',
  expiresOn: '2033-03-02',
  birthDate: '1998-06-17',
  birthPlace: 'Lyon 6e (69)',
  nationality: 'FR',
}

describe('INV-64 as D1 v269 draws it', () => {
  it('lists the people, the incomplete first, each line with where it came from', async () => {
    const body = await page()
    expect(text(body.querySelector('h1'))).toBe('Personnes')
    expect(text(body.querySelector('.iv-pagecols__main h2'))).toBe(
      '3 personnes, 1 fiche à compléter',
    )
    expect(all('.iv-foldcard__title', body).map(text)).toEqual([
      'Bastien Montclar',
      'Hugues Montclar',
      'Aurélie Montclar',
    ])
    const bastien = cardOf('Bastien Montclar')
    expect((bastien as HTMLDetailsElement).open).toBe(true)
    expect(text(bastien?.querySelector('.iv-foldcard__meta'))).toBe('Bénéficiaire effectif')
    expect(text(bastien?.querySelector('.iv-foldcard__state'))).toBe('1 pièce à fournir')
    // One role: the meta names it, no tags.
    expect(bastien?.querySelector('.iv-roletags')).toBeNull()
    expect(kv(bastien)).toEqual([
      'Identité: Monsieur Bastien MONTCLARLu sur la table de capitalisation · date et lieu de naissance à compléter',
      'Adresse et pays de résidence: À compléter',
      'Pièce d’identité: Aucune pièce reçueÀ fournir',
      'Fonction publique importante: À compléter',
      'Détention: 32 % : pleine propriété de 40 % de SC Montclar PatrimoineLien proposé, à valider dans le graphe',
    ])
    expect(text(bastien?.querySelector('.iv-personcard__need'))).toBe(
      'Il manque la pièce d’identité de Bastien Montclar. Déposez-la d’abord : nous y lisons sa date et son lieu de naissance. Carte d’identité ou passeport en cours de validité.Fournir',
    )
    const hugues = cardOf('Hugues Montclar')
    expect((hugues as HTMLDetailsElement).open).toBe(false)
    expect(text(hugues?.querySelector('.iv-foldcard__meta'))).toBe(
      'Présidence · Représentant légal, signataire, bénéficiaire effectif',
    )
    expect(text(hugues?.querySelector('.iv-foldcard__state'))).toBe('Complète')
    expect(all('.iv-roletag', hugues).map(text)).toEqual([
      'Représentant légal',
      'Signataire · pouvoirs en cours de contrôle',
      'Bénéficiaire effectif',
    ])
    expect(kv(hugues)).toEqual([
      'Identité: Monsieur Hugues MONTCLAR, naissance le 12/03/1958 à Lyon (69), nationalité françaiseLu sur un document',
      'Adresse et pays de résidence: 3 montée de la Démonstration, 69001 Lyon, FranceSaisi par vous',
      'Pièce d’identité: Carte nationale d’identité n° DEMO00101, valable jusqu’au 08/09/2031ReçuLu sur un document',
      'Fonction publique importante: Non, ni pour cette personne ni pour un procheSaisi par vous, à confirmer par la personne à la signature',
      'Détention: 68 % : 20 % du capital en direct, usufruit de 60 % de SC Montclar PatrimoineCalculé à partir du graphe',
    ])
    const aurelie = cardOf('Aurélie Montclar')
    expect(text(aurelie?.querySelector('.iv-foldcard__meta'))).toBe(
      'Direction générale · Représentant légal, signataire, bénéficiaire effectif',
    )
    expect(kv(aurelie).at(-1)).toBe(
      'Détention: 48 % : nue-propriété de 60 % de SC Montclar Patrimoine. Parts démembréesCalculé à partir du graphe',
    )
    expect(kv(aurelie)[3]).toBe(
      'Fonction publique importante: Non, ni pour cette personne ni pour un procheSaisi par vous, à confirmer par la personne à la signature',
    )
  })

  it('opens a card’s form from its foot, and shows nothing not built yet', async () => {
    const body = await page()
    // « Compléter la fiche » on a card that owes a part, « Modifier » on a whole one (v269).
    expect(all('.iv-foldcard__foot button', cardOf('Bastien Montclar')).map(text)).toEqual([
      'Compléter la fiche',
    ])
    expect(all('.iv-foldcard__foot button', cardOf('Hugues Montclar')).map(text)).toEqual([
      'Modifier',
    ])
    for (const label of ['Ajouter une personne', 'Demander à la personne', 'Signaler une erreur'])
      expect(all('a, button', body).some((b) => text(b) === label)).toBe(false)
  })

  it('puts the signature rule beside, and counts the cards left in the bar', async () => {
    const body = await page()
    const rule = body.querySelector('[aria-labelledby="ep-h-rule"]')
    expect(text(rule?.querySelector('h2'))).toBe('Règle de signature')
    expect(kv(rule)).toEqual([
      'Qui engage l’entité: Deux signataires conjointement : Hugues Montclar et Aurélie Montclar',
      'Justificatif des pouvoirs: Statuts, article 14En cours de contrôlestatuts-corbelie-participations.pdf, déposé le 24/11/2026',
    ])
    expect(text(body.querySelector('.iv-pagecols__side .iv-note'))).toContain(
      'Une fiche par personne : représentants légaux, signataires et bénéficiaires effectifs.',
    )
    expect(text(body.querySelector('.iv-actionbar__count'))).toBe('Encore 1 fiche à compléter')
    const nextLink = body.querySelector('.iv-actionbar__next')
    expect(text(nextLink)).toBe('Suivant : Bastien Montclar')
    expect(nextLink?.getAttribute('href')).toBe('#personne-p-bastien')
    const send = body.querySelector('.iv-journey__next')
    expect(text(send)).toBe('Envoyer pour revue')
    expect(send?.getAttribute('aria-disabled')).toBe('true')
  })
})

describe('A person’s piece on their card ((suite) v29 point 11)', () => {
  it('puts the drop zone in place of the message, then reads, proposes, and writes what is accepted', async () => {
    let answer: (v: unknown) => void = () => {}
    actions.readPersonPiece.mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = resolve
        }),
    )
    await mount()
    const bastien = () => cardOf('Bastien Montclar')
    await click(button('Fournir', bastien()))
    // 11 a: the zone in the card, the message gone.
    expect(bastien()?.querySelector('.iv-personcard__need')).toBeNull()
    expect(text(bastien()?.querySelector('.iv-field__label'))).toBe(
      'Pièce d’identité de Bastien Montclar',
    )
    expect(text(bastien()?.querySelector('.iv-drop'))).toContain('Glissez ici la pièce')
    expect(text(bastien()?.querySelector('.iv-drop'))).toContain(
      'PDF, JPEG, PNG ou HEIC, 20 Mo au plus par fichier',
    )
    expect(button('Prendre la photo avec mon téléphone', bastien())).toBeTruthy()
    await choose(jpeg('cni-bastien-recto.jpg'))
    expect(actions.preparePersonPiece).toHaveBeenCalledWith(ID, 'p-bastien', {
      mimeType: 'image/jpeg',
      sizeBytes: 4,
    })
    expect(actions.filePersonPiece.mock.calls[0]?.slice(0, 2)).toEqual([ID, 'p-bastien'])
    expect(actions.readPersonPiece).toHaveBeenCalledWith(ID, 'p-bastien', 'd-1')
    // 11 b: the file reads, the fields wait, the card says so.
    expect(text(bastien()?.querySelector('.iv-foldcard__state'))).toBe('Lecture en cours')
    expect(text(bastien()?.querySelector('.iv-file'))).toContain('Lecture du document…')
    expect(text(bastien()?.querySelector('.inv-reading-wait'))).toBe('Lecture de la pièce en cours')
    // 11 c: each value proposed on its field, « Tout accepter » under them.
    await act(async () => answer({ ok: true, values: VALUES, count: 6 }))
    await ticks()
    expect(text(bastien()?.querySelector('.iv-foldcard__state'))).toBe('6 lectures à vérifier')
    expect(all('.iv-proposed__tag', bastien()).map(text)).toEqual(
      new Array(6).fill('Lu sur le document'),
    )
    expect(
      button('Remplacer', bastien()) ??
        bastien()?.querySelector('[aria-label="Remplacer le document cni-bastien-recto.jpg"]'),
    ).toBeTruthy()
    expect(
      bastien()?.querySelector('[aria-label="Retirer le document cni-bastien-recto.jpg"]'),
    ).toBeTruthy()
    expect(actions.savePersonPiece).not.toHaveBeenCalled()
    await click(button('Tout accepter', bastien()))
    await act(async () => new Promise((r) => setTimeout(r, 10)))
    // 11 d: all accepted, written on the card with the face it was read on.
    expect(actions.savePersonPiece).toHaveBeenCalledWith(ID, 'p-bastien', {
      ...VALUES,
      documentId: 'd-1',
    })
    expect(refresh).toHaveBeenCalled()
  })

  it('closes the card on what was written once the page comes back (11 d)', async () => {
    read.people = people({
      persons: [
        {
          ...BASTIEN,
          identity: {
            birthDate: '1998-06-17',
            birthPlace: 'Lyon 6e (69)',
            birthCountry: 'FR',
            nationalities: ['FR'],
            source: 'document',
            birthSource: null,
            readOnly: true,
          },
          idDocument: {
            type: 'identity_card',
            number: 'DEMO00103',
            expiresOn: '2033-03-02',
            source: 'document',
          },
          piece: { status: 'received', files: [] },
          missing: ['residence', 'public_function'],
        },
        HUGUES,
        AURELIE,
      ],
    })
    read.file = file({ savedAt: '2026-12-13T14:21:00Z' })
    const body = await page()
    const bastien = cardOf('Bastien Montclar')
    expect(text(bastien?.querySelector('.iv-foldcard__state'))).toBe('2 réponses à donner')
    expect(bastien?.querySelector('.iv-drop')).toBeNull()
    const rows = kv(bastien)
    expect(rows[2]).toBe(
      'Pièce d’identité: Carte nationale d’identité n° DEMO00103, valable jusqu’au 02/03/2033ReçuLu sur un document',
    )
    // « Enregistré à 15:21 » beside the title (v269), in Paris time.
    expect(text(body.querySelector('.iv-save'))).toBe('Enregistré à 15:21')
  })

  it('asks the values typed when the piece reads nothing, and writes them once whole', async () => {
    actions.readPersonPiece.mockResolvedValue({ ok: true, values: {}, count: 0 })
    await mount()
    const bastien = () => cardOf('Bastien Montclar')
    await click(button('Fournir', bastien()))
    await choose(jpeg('passeport.jpg'))
    expect(text(bastien()?.querySelector('.iv-note'))).toBe(
      'La pièce est bien reçue. Saisissez ses informations comme elles y figurent : nos équipes les comparent ensuite à la pièce.',
    )
    expect(actions.savePersonPiece).not.toHaveBeenCalled()
  })

  it('takes a file back with « Retirer », the zone open again', async () => {
    actions.readPersonPiece.mockResolvedValue({ ok: true, values: {}, count: 0 })
    await mount()
    const bastien = () => cardOf('Bastien Montclar')
    await click(button('Fournir', bastien()))
    await choose(jpeg('cni-bastien-recto.jpg'))
    await click(
      bastien()?.querySelector('[aria-label="Retirer le document cni-bastien-recto.jpg"]') ??
        undefined,
    )
    await ticks()
    expect(actions.withdrawPersonPiece).toHaveBeenCalledWith(ID, 'p-bastien', 'd-1')
    expect(bastien()?.querySelector('.iv-drop')).toBeTruthy()
  })

  it('opens the first card owed from a link to the item (INV-61 « Fournir »)', async () => {
    window.location.hash = '#piece-r-ids'
    await mount()
    await ticks()
    expect(cardOf('Bastien Montclar')?.querySelector('.iv-drop')).toBeTruthy()
  })
})

describe('INV-64’s other states', () => {
  it('lets a reader read the cards, with nothing to act with and no bar (v29 point 2)', async () => {
    read.file = file({ canFill: false, team: [{ ...PAUL, you: false }] })
    read.people = people({
      canFill: false,
      persons: [
        { ...BASTIEN, can: { provide: false, withdraw: false, edit: false } },
        { ...HUGUES, can: { provide: false, withdraw: false, edit: false } },
        AURELIE,
      ],
    })
    const body = await page()
    for (const label of ['Fournir', 'Modifier', 'Compléter la fiche'])
      expect(all('a, button', body).some((b) => text(b) === label)).toBe(false)
    expect(body.querySelector('.iv-journey__next')).toBeNull()
    expect(text(body.querySelector('.iv-pagecols__main .iv-note'))).toContain('Paul Estève')
  })

  it('sends the section once every card is complete', async () => {
    read.people = people({ persons: [HUGUES, AURELIE] })
    read.file = file({ sections: [section({ canSend: true, sendRefusal: null })] })
    await mount()
    expect(text(document.querySelector('.iv-actionbar__count'))).toBe('Section complète')
    await click(document.querySelector('.iv-journey__next') ?? undefined)
    expect(actions.sendPeople).toHaveBeenCalledWith(ID)
  })

  it('goes back to the file once 1vest has approved it', async () => {
    read.file = file({ status: 'approved' })
    await expect(element()).rejects.toThrow(`redirect /engagement/${ID}/dossier`)
  })
})

describe('A card’s form, « Modifier » and « Compléter la fiche » ((suite) v31 points 10 and 12)', () => {
  /** A value typed as a person types it: React hears the input event. */
  const typeIn = async (input: Element | null | undefined, value: string) => {
    expect(input).toBeTruthy()
    const el = input as HTMLInputElement
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    await act(async () => {
      set?.call(el, value)
      el.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }
  const field = (label: string, from: ParentNode = document) => {
    const l = all('label', from).find((x) => text(x) === label) as HTMLLabelElement | undefined
    return l ? document.getElementById(l.htmlFor) : null
  }
  const radio = (legend: string, answer: 'Oui' | 'Non', from: ParentNode = document) => {
    const group = all('fieldset.iv-radiocards', from).find(
      (g) => text(g.querySelector('legend')) === legend,
    )
    return all('label.iv-radiocard', group)
      .find((l) => text(l) === answer)
      ?.querySelector('input')
  }
  const SELF =
    'Cette personne exerce-t-elle, ou a-t-elle exercé depuis moins d’un an, une fonction publique importante ?'
  const CLOSE = 'Est-ce le cas d’un proche ou d’une personne étroitement associée ?'

  it('« Modifier »: what the piece and the register gave read only, the rest the team’s (10 a)', async () => {
    await mount()
    const hugues = () => cardOf('Hugues Montclar')
    await click(button('Modifier', hugues()))
    expect(text(hugues()?.querySelector('.iv-foldcard__state'))).toBe('En modification')
    const ro = (label: string) => {
      const input = field(label, hugues()) as HTMLInputElement | null
      return input?.readOnly ? input.value.replace(nb, ' ') : `(editable) ${input?.value}`
    }
    expect(ro('Civilité')).toBe('Monsieur')
    expect(ro('Nom et prénoms')).toBe('MONTCLAR Hugues')
    expect(ro('Date de naissance')).toBe('12/03/1958')
    expect(ro('Lieu de naissance')).toBe('Lyon (69), France')
    expect(ro('Nationalité')).toBe('Française')
    expect(ro('Pièce d’identité')).toBe(
      'Carte nationale d’identité n° DEMO00101, valable jusqu’au 08/09/2031',
    )
    expect(ro('Fonction')).toBe('Présidence')
    expect(ro('Adresse')).toBe('(editable) 3 montée de la Démonstration')
    expect(text(hugues())).toContain('Repris du registre')
    // The roles from the register and the graph are ticked and greyed; « Contact » is the team’s.
    const checks = all('label.iv-check', hugues()).map((l) => {
      const box = l.querySelector('input') as HTMLInputElement
      return `${text(l.querySelector('span')?.firstChild as Element)}:${box.checked}:${box.disabled}`
    })
    expect(checks.slice(0, 4)).toEqual([
      'Représentant légal:true:true',
      'Signataire:true:true',
      'Bénéficiaire effectif:true:true',
      'Contact:false:false',
    ])
    await click(all('label.iv-check', hugues())[3]?.querySelector('input') ?? undefined)
    await click(button('Enregistrer les changements', hugues()))
    await ticks()
    expect(actions.savePersonCard).toHaveBeenCalledWith(ID, 'p-hugues', {
      contact: true,
      address: {
        line1: '3 montée de la Démonstration',
        postalCode: '69001',
        city: 'Lyon',
        country: 'FR',
      },
      publicFunction: { isPep: false, closeToPep: false, own: null, relatives: [] },
    })
    expect(text(document.querySelector('.iv-toast'))).toContain(
      'Fiche de Hugues Montclar enregistrée.',
    )
    expect(button('Enregistrer les changements', hugues())).toBeUndefined()
    expect(refresh).toHaveBeenCalled()
  })

  it('« Compléter la fiche »: the birth to give or read on the piece, saved incomplete (10 b)', async () => {
    await mount()
    const bastien = () => cardOf('Bastien Montclar')
    await click(button('Compléter la fiche', bastien()))
    // Only one card in its form: the others lose their foot meanwhile.
    expect(button('Modifier', cardOf('Hugues Montclar'))).toBeUndefined()
    expect((field('Civilité', bastien()) as HTMLInputElement).readOnly).toBe(true)
    expect(text(bastien())).toContain('Lu sur la table de capitalisation')
    expect(text(bastien())).toContain('Sa pièce d’identité')
    expect(text(bastien()?.querySelector('.iv-drop'))).toContain(
      'Nous y lisons la date et le lieu de naissance.',
    )
    // In its form, the card counts its piece among what remains (« 4 réponses à donner »).
    expect(text(bastien()?.querySelector('.iv-foldcard__state'))).toBe('4 réponses à donner')
    expect(text(bastien()?.querySelector('.iv-drop'))).toContain('Glissez ici la pièce d’identité')
    expect(
      (field('Date de naissance', bastien()) as HTMLInputElement).getAttribute('placeholder'),
    ).toBe('JJ/MM/AAAA')
    // A beneficial owner only: no « Fonction dans l’entité »; « Détention » is not drawn here.
    expect(text(bastien())).not.toContain('Fonction dans l’entité')
    expect(text(bastien())).not.toContain('Pourcentage et nature')
    await typeIn(field('Date de naissance', bastien()), '17/06/1998')
    await click(button('Enregistrer la fiche', bastien()))
    await ticks()
    expect(actions.savePersonCard).toHaveBeenCalledWith(ID, 'p-bastien', {
      contact: false,
      birthDate: '1998-06-17',
      birthPlace: null,
      birthCountry: null,
      nationalities: [],
    })
    // Saved, still owed: each missing part under its field, the form stays.
    expect(all('.iv-field__error', bastien()).map(text)).toEqual(
      expect.arrayContaining([
        'Indiquez le lieu de naissance, ou déposez sa pièce.',
        'Indiquez la nationalité, ou déposez sa pièce.',
        'Indiquez l’adresse.',
        'Répondez à la question.',
      ]),
    )
    expect(button('Enregistrer la fiche', bastien())).toBeTruthy()
    expect(document.querySelector('.iv-toast')).toBeNull()
    // The first field said missing has the focus.
    expect(document.activeElement?.getAttribute('aria-invalid')).toBe('true')
    // « Annuler » closes it with no dialog.
    await click(button('Annuler', bastien()))
    expect(button('Enregistrer la fiche', bastien())).toBeUndefined()
  })

  it('asks the details of each « Oui » to a public function, then sends them (12)', async () => {
    await mount()
    const bastien = () => cardOf('Bastien Montclar')
    await click(button('Compléter la fiche', bastien()))
    await click(radio(SELF, 'Oui', bastien()) ?? undefined)
    const own = bastien()?.querySelector('[aria-label="La fonction de cette personne"]')
    expect(text(own)).toContain(
      'Ces précisions sont lues uniquement par l’équipe conformité de 1vest.',
    )
    expect((field('Fin de la fonction', own as Element) as HTMLInputElement).disabled).toBe(true)
    await click(radio(CLOSE, 'Oui', bastien()) ?? undefined)
    expect(text(bastien())).toContain('Son lien avec Bastien Montclar')
    await click(button('Ajouter un autre proche', bastien()))
    expect(all('[aria-label="Ce proche"]', bastien())).toHaveLength(2)
    await typeIn(field('Fonction', own as Element), 'Mandat de maire')
    await click(button('Enregistrer la fiche', bastien()))
    await ticks()
    const sent = actions.savePersonCard.mock.calls.at(-1)?.[2] as Record<string, unknown>
    expect(sent.publicFunction).toEqual({
      isPep: true,
      closeToPep: true,
      own: { function: 'Mandat de maire', country: null, startsOn: null, endsOn: null },
      // The first box is owed; the extra one left empty is dropped, not owed.
      relatives: [
        { function: null, country: null, startsOn: null, endsOn: null, name: null, link: null },
      ],
    })
    expect(all('[aria-label="Ce proche"]', bastien())).toHaveLength(1)
    expect(all('.iv-field__error', own as Element).map(text)).toEqual([
      'Indiquez le pays.',
      'Indiquez le début de la fonction.',
    ])
    expect(all('.iv-field__error', bastien()).map(text)).toContain('Indiquez son lien.')
  })

  it('says what `core` refuses under its field, and closes on a card that moved', async () => {
    await mount()
    const bastien = () => cardOf('Bastien Montclar')
    await click(button('Compléter la fiche', bastien()))
    await typeIn(field('Date de naissance', bastien()), '17/06/1998')
    actions.savePersonCard.mockResolvedValueOnce({
      ok: false,
      status: 400,
      fields: { birthDate: 'invalid' },
    } as never)
    await click(button('Enregistrer la fiche', bastien()))
    await ticks()
    expect(all('.iv-field__error', bastien()).map(text)).toContain(
      'Au format JJ/MM/AAAA, par exemple 14/07/1975.',
    )
    expect(text(bastien())).not.toContain('Vérifiez votre connexion')
    // Sent or accepted meanwhile: the form closes, the page shows the card as it is.
    actions.savePersonCard.mockResolvedValueOnce({ ok: false, status: 409 } as never)
    await click(button('Enregistrer la fiche', bastien()))
    await ticks()
    expect(button('Enregistrer la fiche', bastien())).toBeUndefined()
  })

  it('offers no form once the section is sent for review (v32 3 b)', async () => {
    read.file = file({ sections: [section({ state: 'in_review' })] })
    const body = await page()
    for (const label of ['Modifier', 'Compléter la fiche'])
      expect(all('a, button', body).some((b) => text(b) === label)).toBe(false)
  })
})

describe('The people’s pieces refused by 1vest ((suite) v32 `PersonnesPieceRefusee`, #1092)', () => {
  const REASON =
    'Copie illisible. Le verso de la carte d’identité de Bastien Montclar est flou : déposez une photo nette des deux faces.'
  const REFUSAL = { at: '2026-12-11T09:00:00Z', code: null, message: REASON }
  const refusedPiece = {
    status: 'refused' as const,
    files: [],
    depositedAt: '2026-11-24T10:00:00Z',
  }
  const REFUSED_HUGUES = { ...HUGUES, piece: refusedPiece, can: { ...HUGUES.can, provide: true } }
  const REFUSED_AURELIE = {
    ...AURELIE,
    piece: refusedPiece,
    can: { ...AURELIE.can, provide: true },
  }
  const NEW_HUGUES = {
    ...HUGUES,
    idDocument: {
      ...(HUGUES.idDocument as NonNullable<EntityPersonCard['idDocument']>),
      number: 'DEMO00111',
    },
    piece: {
      status: 'received' as const,
      files: [],
      depositedAt: '2026-12-12T10:00:00Z',
      replaces: '2026-12-11T09:00:00Z',
    },
  }
  const refusedItems = [
    item({
      id: 'r-ids',
      kind: 'people_identity_documents',
      status: 'refused',
      can: { ...CAN, replace: true },
    }),
    ITEMS[1] as EntityFileItem,
  ]
  const refusedFile = (over: Partial<EntityFileSection> = {}) =>
    file({ sections: [section({ items: refusedItems, ...over })] })

  it('says the refusal atop the cards, each card with its piece and « Remplacer » (1 a, 2 b)', async () => {
    read.file = refusedFile()
    read.people = people({ persons: [REFUSED_HUGUES, REFUSED_AURELIE], refusal: REFUSAL })
    const body = await page()
    const band = body.querySelector('.iv-whoacts--band')
    expect(text(band)).toBe(
      'À vous : les pièces d’identité des personnes sont refusées par 1vest Lire la raison',
    )
    expect(band?.querySelector('a')?.getAttribute('href')).toBe('#refus')
    expect(text(body.querySelector('h2.iv-t-title-3'))).toBe(
      '2 personnes, pièces d’identité refusées',
    )
    const banner = body.querySelector('#refus .iv-banner')
    expect(banner?.classList.contains('iv-banner--error')).toBe(true)
    expect(banner?.classList.contains('iv-wide')).toBe(true)
    expect(text(banner?.querySelector('.iv-banner__body'))).toBe(
      `1vest a refusé les pièces d’identité des personnesDécision du 11/12/2026 : « ${REASON} » Remplacez la pièce que la raison vise, depuis la carte de la personne, puis envoyez la section pour revue.`,
    )
    for (const [name, line] of [
      [
        'Hugues Montclar',
        'Pièce d’identité: Carte nationale d’identité n° DEMO00101, valable jusqu’au 08/09/2031RefuséeDéposée le 24/11/2026',
      ],
      [
        'Aurélie Montclar',
        'Pièce d’identité: Passeport n° DEMO00102, valable jusqu’au 19/01/2030RefuséeDéposée le 24/11/2026',
      ],
    ] as const) {
      const card = cardOf(name)
      expect(text(card?.querySelector('.iv-foldcard__state'))).toBe('Pièce refusée')
      expect(kv(card).includes(line)).toBe(true)
      const need = card?.querySelector('.iv-personcard__need')
      expect(text(need)).toBe(
        `1vest a refusé les pièces d’identité des personnes le 11/12/2026. Si la raison du refus vise la pièce de ${name}, remplacez-la. Lire la raisonRemplacer`,
      )
      expect(need?.querySelector('a')?.getAttribute('href')).toBe('#refus')
      const replace = button('Remplacer', need as Element)
      expect(replace?.getAttribute('aria-expanded')).toBe('false')
    }
    const foot = body.querySelector('.iv-journey__foot')
    expect(text(foot?.querySelector('.iv-actionbar__count'))).toBe(
      '1 élément refusé : pièces d’identité des personnes',
    )
    expect(foot?.querySelector('.iv-actionbar__num')).toBeTruthy()
    expect(button('Envoyer pour revue', foot as Element)?.getAttribute('aria-disabled')).toBe(
      'true',
    )
    expect(text(foot)).toContain('Reprendre plus tard')
    expect(text(foot)).not.toContain('Continuer sur mobile')
    // A reader of the file reads the refused cards, not the banner's « Remplacez … envoyez ».
    read.file = { ...refusedFile(), canFill: false }
    // `core` gives a reader no gesture on a card.
    read.people = people({
      persons: [HUGUES, AURELIE].map((c) => ({ ...c, piece: refusedPiece })),
      refusal: REFUSAL,
    })
    const reader = await page()
    expect(reader.querySelector('#refus')).toBeNull()
    expect(text(cardOf('Hugues Montclar')?.querySelector('.iv-foldcard__state'))).toBe(
      'Pièce refusée',
    )
    expect(button('Remplacer')).toBeUndefined()
  })

  it('points a refusal with no message to read to the 1vest contact, or to the adviser (v34 7 a)', async () => {
    read.file = refusedFile()
    read.people = people({
      persons: [REFUSED_HUGUES, REFUSED_AURELIE],
      refusal: { ...REFUSAL, code: 'illegible', message: null },
    })
    const body = await page()
    expect(text(body.querySelector('#refus .iv-banner__body'))).toContain(
      'Décision du 11/12/2026. Votre contact 1vest, Grégoire Aubertin-Lesueur, vous explique la raison et quelle pièce remplacer. Remplacez-la ensuite depuis la carte de la personne, puis envoyez la section pour revue.',
    )
    expect(text(body.querySelector('#refus .iv-banner__body'))).not.toContain('vous dira')
    const write = all('a', body.querySelector('#refus') as Element).find(
      (a) => text(a) === 'Écrire à 1vest',
    )
    expect(write?.getAttribute('href')).toBe('/profil/aide?sujet=investor_file')
    expect(all('a', body).some((a) => text(a) === 'Lire la raison')).toBe(false)
    expect(text(cardOf('Hugues Montclar'))).toContain(
      '1vest a refusé les pièces d’identité des personnes le 11/12/2026. Si votre contact 1vest vous dit que la pièce de Hugues Montclar est visée, remplacez-la.',
    )
    expect(button('Remplacer', cardOf('Hugues Montclar') as Element)).toBeTruthy()
    // Through an outside adviser: the adviser explains; no way to write to them here.
    read.file = file({
      sections: [section({ items: refusedItems })],
      team: [
        PAUL,
        {
          userId: 'u-adv',
          name: 'Nadia Berthier',
          role: 'outside_adviser',
          officer: null,
          until: null,
          you: false,
        },
      ],
    })
    const again = await page()
    expect(text(again.querySelector('#refus .iv-banner__body'))).toContain(
      'Votre conseiller, Nadia Berthier, vous explique la raison et quelle pièce remplacer.',
    )
    expect(all('a', again.querySelector('#refus') as Element).map(text)).toEqual([])
    // A firm follows it (#1258, #1307 1 b): « Écrire à mon conseiller », for it.
    read.holder = {
      id: 'h-corbelie',
      type: 'legal_entity',
      referent: { id: 'a-1', name: 'Nadia Berthier' },
      adviserFirm: { id: 'f-1', name: 'Hélianthe Patrimoine' },
      writesToAdviser: true,
    }
    const writes = await page()
    const toAdviser = all('a', writes.querySelector('#refus') as Element)
    expect(toAdviser.map(text)).toEqual(['Écrire à mon conseiller'])
    expect(toAdviser[0]?.getAttribute('href')).toBe(
      '/profil/conseiller/ecrire?entite=h-corbelie&sujet=investor_file',
    )
    read.holder = null
    expect(text(cardOf('Hugues Montclar'))).toContain(
      'Si votre conseiller vous dit que la pièce de Hugues Montclar est visée, remplacez-la.',
    )
  })

  it('opens the drop zone in place with « Remplacer », and closes it with « Annuler » (1 c)', async () => {
    read.file = refusedFile()
    read.people = people({ persons: [REFUSED_HUGUES, REFUSED_AURELIE], refusal: REFUSAL })
    await mount()
    const card = cardOf('Hugues Montclar') as Element
    await click(button('Remplacer', card))
    expect(card.querySelector('.iv-personcard__need')).toBeNull()
    expect(text(card.querySelector('.iv-field__label'))).toBe(
      'Nouvelle pièce d’identité de Hugues Montclar',
    )
    expect(text(card)).toContain(
      'Carte d’identité, les deux faces, ou passeport, en cours de validité. La pièce refusée reste au dossier jusqu’à la lecture de la nouvelle.',
    )
    expect(text(card.querySelector('.iv-drop__title'))).toBe('Glissez ici la nouvelle pièce')
    // The refused piece stays on its line until the new one is read.
    expect(kv(card).some((l) => l.includes('RefuséeDéposée le 24/11/2026'))).toBe(true)
    await click(button('Annuler', card))
    expect(card.querySelector('.iv-drop')).toBeNull()
    expect(document.activeElement).toBe(button('Remplacer', card))
  })

  it('says a new piece is being read, in the bar, until it is written (2 b)', async () => {
    read.file = refusedFile()
    read.people = people({
      persons: [
        {
          ...REFUSED_HUGUES,
          piece: {
            ...refusedPiece,
            files: [{ id: 'd-new', name: 'cni.jpg', at: '2026-12-12T10:00:00Z' }],
          },
          can: { ...REFUSED_HUGUES.can, withdraw: true },
        },
        REFUSED_AURELIE,
      ],
      refusal: REFUSAL,
    })
    const body = await page()
    expect(text(body.querySelector('.iv-actionbar__count'))).toBe(
      'Lecture de la nouvelle pièce en cours',
    )
  })

  it('names the new piece, the others still part of the refusal, and frees the send (3 a)', async () => {
    read.file = refusedFile({ canSend: true, sendRefusal: null })
    read.people = people({ persons: [NEW_HUGUES, REFUSED_AURELIE], refusal: REFUSAL })
    const body = await page()
    expect(text(body.querySelector('h2.iv-t-title-3'))).toBe('2 personnes, 1 nouvelle pièce')
    const banner = body.querySelector('#refus .iv-banner')
    expect(banner?.classList.contains('iv-banner--error')).toBe(false)
    expect(text(banner?.querySelector('.iv-banner__body'))).toBe(
      `Nouvelle pièce reçue pour Hugues MontclarRaison du refus du 11/12/2026 : « ${REASON} » Les autres pièces restent celles du refus : remplacez-les seulement si la raison les vise. Envoyez ensuite la section pour revue.`,
    )
    const hugues = cardOf('Hugues Montclar')
    expect(text(hugues?.querySelector('.iv-foldcard__state'))).toBe('Complète')
    expect(
      kv(hugues).includes(
        'Pièce d’identité: Carte nationale d’identité n° DEMO00111, valable jusqu’au 08/09/2031ReçuLu sur un document · remplace la pièce refusée le 11/12/2026',
      ),
    ).toBe(true)
    expect(hugues?.querySelector('.iv-personcard__need')).toBeNull()
    expect(text(cardOf('Aurélie Montclar')?.querySelector('.iv-personcard__need'))).toBe(
      'Cette pièce fait partie du refus du 11/12/2026. Remplacez-la seulement si la raison du refus la vise. Lire la raisonRemplacer',
    )
    // No « Lire la raison » band once a piece is new: the reader's next gesture is the send.
    expect(text(body.querySelector('.iv-whoacts--band'))).not.toContain('refusées')
    expect(all('.iv-whoacts a', body).some((a) => text(a) === 'Lire la raison')).toBe(false)
    const foot = body.querySelector('.iv-journey__foot')
    expect(text(foot?.querySelector('.iv-actionbar__count'))).toBe(
      'Nouvelle pièce reçue pour Hugues Montclar',
    )
    expect(button('Envoyer pour revue', foot as Element)?.getAttribute('aria-disabled')).toBeNull()
  })

  it('reviews the whole item again once sent, each piece saying what it is (3 b)', async () => {
    read.file = refusedFile({ state: 'in_review', sentAt: '2026-12-13T10:00:00Z' })
    const inReview = {
      status: 'in_review' as const,
      files: [],
      depositedAt: '2026-11-24T10:00:00Z',
    }
    read.people = people({
      persons: [
        { ...NEW_HUGUES, piece: { ...NEW_HUGUES.piece, status: 'in_review' } },
        { ...AURELIE, piece: inReview },
      ],
      refusal: null,
    })
    const body = await page()
    expect(body.querySelector('#refus')).toBeNull()
    const banner = body.querySelector('.iv-banner')
    expect(text(banner)).toBe(
      'Section envoyée pour revue le 13/12/20261vest examine de nouveau les pièces d’identité des personnes. Rien ne se modifie pendant la revue.',
    )
    expect(text(body.querySelector('h2.iv-t-title-3'))).toBe('2 personnes')
    expect(
      kv(cardOf('Aurélie Montclar')).includes(
        'Pièce d’identité: Passeport n° DEMO00102, valable jusqu’au 19/01/2030En cours de revueDéposée le 24/11/2026',
      ),
    ).toBe(true)
    expect(
      kv(cardOf('Hugues Montclar')).some((l) =>
        l.endsWith('En cours de revueLu sur un document · remplace la pièce refusée le 11/12/2026'),
      ),
    ).toBe(true)
    for (const name of ['Hugues Montclar', 'Aurélie Montclar'])
      expect(text(cardOf(name)?.querySelector('.iv-foldcard__state'))).toBe('En cours de revue')
    expect(button('Remplacer')).toBeUndefined()
    // A first review, no refusal before it: v269's card and badge, as drawn there.
    read.people = people({ persons: [{ ...AURELIE, piece: { ...inReview, depositedAt: null } }] })
    await page()
    const first = cardOf('Aurélie Montclar')
    expect(text(first?.querySelector('.iv-foldcard__state'))).not.toBe('En cours de revue')
    expect(kv(first).some((l) => l.includes('En cours de contrôleLu sur un document'))).toBe(true)
  })
})

describe('« Règle de signature », « Modifier » ((suite) v31 `PersonnesEtatsOuverts` point 14)', () => {
  const RULE = people().rule
  const editable = (over: Partial<EntityPeople['rule']> = {}) =>
    people({ rule: { ...RULE, status: 'received', canEdit: true, ...over } })
  const ruleBox = () => document.querySelector('[aria-labelledby="ep-h-rule"]')
  const dialog = () => document.querySelector('.iv-dialog') as HTMLElement | null
  const card = (label: string) =>
    all('label.iv-radiocard', dialog() ?? document)
      .find((l) => text(l.querySelector('.iv-radiocard__title')) === label)
      ?.querySelector('input') ?? undefined
  const box = (name: string) =>
    all('label.iv-check', dialog() ?? document)
      .find((l) => text(l).startsWith(name))
      ?.querySelector('input') ?? undefined
  const typeIn = async (input: Element | null | undefined, value: string) => {
    const el = input as HTMLInputElement
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    await act(async () => {
      set?.call(el, value)
      el.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }
  const limitField = () => {
    const l = all('label', dialog() ?? document).find((x) => text(x) === 'Limite par engagement')
    return document.getElementById((l as HTMLLabelElement).htmlFor)
  }
  const pdf = (name: string) => new File(['%PDF'], name, { type: 'application/pdf' })

  it('opens a kit dialog from the box’s foot, from the rule as it stands (14 a)', async () => {
    read.people = editable()
    await mount()
    await click(button('Modifier', ruleBox() as Element))
    expect(dialog()?.classList.contains('iv-dialog--wide')).toBe(true)
    expect(text(dialog()?.querySelector('h2'))).toBe('Règle de signature')
    expect(all('legend', dialog() as Element).map(text)).toEqual([
      'Qui engage l’entité ?',
      'Qui ?',
      'Ce qui le prouve',
    ])
    expect(card('Deux signataires conjointement')?.checked).toBe(true)
    expect(text(card('Selon une délégation de pouvoirs')?.closest('label'))).toContain(
      'Avec une limite par engagement',
    )
    // The people with the signatory role only, their function in small; Bastien is none.
    expect(all('label.iv-check', dialog() as Element).map(text)).toEqual([
      'Hugues MontclarPrésidence',
      'Aurélie MontclarDirection générale',
    ])
    expect(box('Hugues')?.checked && box('Aurélie')?.checked).toBe(true)
    expect(card('Une clause des statuts')?.checked).toBe(true)
    expect(text(dialog()?.querySelector('.iv-input--select'))).toContain(
      'statuts-corbelie-participations.pdf',
    )
    const article = all('label', dialog() as Element).find((x) => text(x) === 'Article')
    expect(
      (document.getElementById((article as HTMLLabelElement).htmlFor) as HTMLInputElement).value,
    ).toBe('14')
    expect(text(dialog()?.querySelector('.iv-note'))).toBe(
      '1vest contrôle les pouvoirs avant les signatures. Les signataires choisis signent l’engagement à l’étape 4, chacun sur son appareil.',
    )
    await click(button('Annuler', dialog() as Element))
    expect(dialog()).toBeNull()
    expect(actions.saveSignatureRule).not.toHaveBeenCalled()
  })

  it('says the count of boxes against the card, under them, and saves nothing (14 c)', async () => {
    read.people = editable()
    await mount()
    await click(button('Modifier', ruleBox() as Element))
    await click(card('Un signataire seul'))
    await click(button('Enregistrer la règle', dialog() as Element))
    const error = dialog()?.querySelector('.inv-rule-who .iv-field__error')
    expect(text(error)).toBe('Un signataire seul : cochez une seule personne.')
    expect(error?.getAttribute('role')).toBe('alert')
    expect(actions.saveSignatureRule).not.toHaveBeenCalled()
    // One box left: the clause and its article go.
    await click(box('Aurélie'))
    await click(button('Enregistrer la règle', dialog() as Element))
    expect(actions.saveSignatureRule).toHaveBeenCalledWith(ID, {
      kind: 'one_of_n',
      people: ['p-hugues'],
      proof: { kind: 'clause', documentId: 'd-statuts', article: '14' },
    })
    expect(refresh).toHaveBeenCalled()
    expect(dialog()).toBeNull()
  })

  it('files the delegation in the dialog, and says a limit under the commitment (14 b)', async () => {
    read.people = editable()
    await mount()
    await click(button('Modifier', ruleBox() as Element))
    await click(card('Selon une délégation de pouvoirs'))
    await click(box('Aurélie'))
    await click(card('Une délégation de pouvoirs'))
    expect(text(dialog()?.querySelector('.iv-drop__title'))).toBe(
      'Glissez ici la délégation de pouvoirs',
    )
    expect(text(dialog()?.querySelector('.iv-drop__hint'))).toBe(
      'Signée par le représentant légal, datée. PDF, JPEG, PNG ou HEIC, 20 Mo au plus',
    )
    // Limit empty, no delegation: both said at once, the zone in error (v34 6 a).
    await click(button('Enregistrer la règle', dialog() as Element))
    expect(all('.iv-field__error', dialog() as Element).map(text)).toEqual([
      'Indiquez la limite par engagement, en euros.',
      'Déposez la délégation de pouvoirs signée.',
    ])
    await act(async () => new Promise<void>((r) => requestAnimationFrame(() => r())))
    expect(document.activeElement).toBe(limitField())
    await choose(pdf('delegation-pouvoirs-montclar.pdf'))
    // Sent, not yet a piece of the item: it becomes one on « Enregistrer la règle » (v34 5).
    expect(itemPieces.prepareItemPiece).toHaveBeenCalledWith(ID, 'r-powers', {
      mimeType: 'application/pdf',
      sizeBytes: 4,
    })
    expect(itemPieces.fileItemPiece).not.toHaveBeenCalled()
    expect(text(dialog()?.querySelector('.iv-file__name'))).toContain(
      'delegation-pouvoirs-montclar.pdf',
    )
    expect(text(dialog())).toContain(
      'Elle devient une pièce de la section quand vous enregistrez la règle. « Annuler » la retire.',
    )
    // « Retirer » takes it off before anything is filed, and the zone is back.
    await click(dialog()?.querySelector<HTMLElement>('button[aria-label^="Retirer"]') ?? undefined)
    expect(dialog()?.querySelector('.iv-drop')).toBeTruthy()
    // Its pages counted from the file itself: « Bien reçu · 3 pages » (v34 5).
    await choose(
      new File(
        ['%PDF-1.4 << /Type /Pages /Kids [] /Count 3 >>'],
        'delegation-pouvoirs-montclar.pdf',
        {
          type: 'application/pdf',
        },
      ),
    )
    expect(text(dialog()?.querySelector('.iv-file'))).toContain('Bien reçu · 3 pages')
    expect(itemPieces.fileItemPiece).not.toHaveBeenCalled()
    await typeIn(limitField(), '2 000 000')
    await click(button('Enregistrer la règle', dialog() as Element))
    expect(text(limitField()?.closest('.iv-field')?.querySelector('.iv-field__error'))).toBe(
      'La limite (2 000 000 €) est sous le montant de l’engagement (5 000 000 €) : la délégation ne suffit pas pour signer cet engagement. Ajoutez un deuxième signataire, ou une délégation plus haute.',
    )
    expect(actions.saveSignatureRule).not.toHaveBeenCalled()
    // Equal to the commitment, the delegation signs it alone, filed on the item first.
    await typeIn(limitField(), '5 000 000')
    await click(button('Enregistrer la règle', dialog() as Element))
    expect(itemPieces.fileItemPiece.mock.calls[0]?.slice(0, 2)).toEqual([ID, 'r-powers'])
    expect(actions.saveSignatureRule).toHaveBeenCalledWith(ID, {
      kind: 'delegation',
      people: ['p-hugues'],
      limit: 500_000_000,
      proof: { kind: 'delegation', documentId: 'd-deleg' },
    })
  })

  it('says a delegation refused when filed on save under its zone, and saves no rule', async () => {
    itemPieces.fileItemPiece.mockResolvedValueOnce({ ok: false as const, refused: 'cut' } as never)
    read.people = editable()
    await mount()
    await click(button('Modifier', ruleBox() as Element))
    await click(card('Selon une délégation de pouvoirs'))
    await click(box('Aurélie'))
    await click(card('Une délégation de pouvoirs'))
    await choose(pdf('delegation-pouvoirs-montclar.pdf'))
    await typeIn(limitField(), '5 000 000')
    await click(button('Enregistrer la règle', dialog() as Element))
    await ticks()
    expect(itemPieces.fileItemPiece).toHaveBeenCalled()
    expect(actions.saveSignatureRule).not.toHaveBeenCalled()
    // The zone is open again, in error, with the file's name; the dialog stays.
    expect(dialog()?.querySelector('.iv-field--error .iv-drop')).toBeTruthy()
    expect(text(dialog()?.querySelector('.iv-field--error'))).toContain(
      'delegation-pouvoirs-montclar.pdf',
    )
  })

  it('keeps the clause card, disabled, with no articles on the file, and points to them (v34 4)', async () => {
    read.people = editable({ articles: [] })
    read.file = file({
      sections: [
        section(),
        section({
          key: 'identity',
          items: [item({ id: 'r-arts', kind: 'articles_of_association', status: 'requested' })],
        }),
      ],
    })
    await mount()
    await click(button('Modifier', ruleBox() as Element))
    expect(card('Une clause des statuts')?.disabled).toBe(true)
    expect(card('Une délégation de pouvoirs')?.checked).toBe(true)
    expect(text(dialog())).toContain('Aucuns statuts au dossier pour l’instant.')
    const go = all('a', dialog() as Element).find((a) => text(a) === 'Aller aux statuts')
    expect(go?.getAttribute('href')).toBe(`/engagement/${ID}/dossier/identite#piece-r-arts`)
    expect(text(go?.closest('.iv-note'))).toContain('(la règle n’est pas enregistrée).')
  })

  it('says a joint rule with one box and an article missing under their fields (v34 6 b)', async () => {
    read.people = editable()
    await mount()
    await click(button('Modifier', ruleBox() as Element))
    await click(card('Deux signataires conjointement'))
    // One box alone.
    for (const b of all('label.iv-check input', dialog() as Element) as HTMLInputElement[])
      if (b.checked) await click(b)
    await click(box('Hugues'))
    await click(card('Une clause des statuts'))
    const article = all('label', dialog() as Element).find((x) => text(x) === 'Article')
    await typeIn(document.getElementById((article as HTMLLabelElement).htmlFor), '')
    await click(button('Enregistrer la règle', dialog() as Element))
    expect(all('.iv-field__error', dialog() as Element).map(text)).toEqual([
      'Deux signataires conjointement : cochez au moins deux personnes.',
      'Indiquez le numéro de l’article.',
    ])
    expect(actions.saveSignatureRule).not.toHaveBeenCalled()
  })

  it('says `core`’s refusal of the limit under its field, and stays open', async () => {
    read.people = editable({
      kind: 'delegation',
      limit: 600_000_000,
      people: ['p-hugues'],
      reference: null,
      document: { id: 'd-deleg', title: 'delegation.pdf', at: '2026-12-13T10:00:00Z' },
    })
    actions.saveSignatureRule.mockResolvedValueOnce({
      ok: false,
      status: 400,
      fields: { limit: 'below_commitment' },
    } as never)
    await mount()
    await click(button('Modifier', ruleBox() as Element))
    // The delegation the rule rests on is already the item's piece.
    expect(card('Une délégation de pouvoirs')?.checked).toBe(true)
    expect(text(dialog()?.querySelector('.iv-file__name'))).toContain('delegation.pdf')
    // One euro sign, in the value as 14 b types it.
    expect((limitField() as HTMLInputElement).value.replace(nb, ' ')).toBe('6 000 000 €')
    expect(limitField()?.closest('.iv-field')?.textContent).not.toContain('€')
    await click(button('Enregistrer la règle', dialog() as Element))
    expect(actions.saveSignatureRule).toHaveBeenCalledWith(ID, {
      kind: 'delegation',
      people: ['p-hugues'],
      limit: 600_000_000,
      proof: { kind: 'delegation', documentId: 'd-deleg' },
    })
    expect(text(limitField()?.closest('.iv-field')?.querySelector('.iv-field__error'))).toContain(
      'La limite (6 000 000 €) est sous le montant de l’engagement (5 000 000 €)',
    )
    expect(dialog()).not.toBeNull()
  })

  it('shows the rule saved: the delegation, « Saisi par vous », its piece (14 d)', async () => {
    read.people = editable({
      kind: 'delegation',
      limit: 1_000_000_000,
      signatories: ['Hugues Montclar'],
      people: ['p-hugues'],
      source: 'team',
      reference: null,
      document: {
        id: 'd-deleg',
        title: 'delegation-pouvoirs-ferrandi.pdf',
        at: '2026-12-13T10:00:00Z',
      },
    })
    await page()
    expect(kv(ruleBox())).toEqual([
      'Qui engage l’entité: Hugues Montclar, selon une délégation de pouvoirs, jusqu’à 10 000 000 € par engagementSaisi par vous',
      'Justificatif des pouvoirs: Délégation de pouvoirsReçudelegation-pouvoirs-ferrandi.pdf, déposée le 13/12/2026',
    ])
    expect(text(ruleBox()?.querySelector('.iv-box__foot'))).toBe('Modifier')
  })

  it('reopens a limit with its cents, never rounded', async () => {
    read.people = editable({
      kind: 'delegation',
      limit: 500_000_050,
      people: ['p-hugues'],
      reference: null,
      document: { id: 'd-deleg', title: 'delegation.pdf', at: '2026-12-13T10:00:00Z' },
    })
    await mount()
    await click(button('Modifier', ruleBox() as Element))
    expect((limitField() as HTMLInputElement).value.replace(nb, ' ')).toBe('5 000 000,50 €')
  })

  it.each([
    [409, 'wrong_status'],
    [403, 'forbidden'],
  ])('closes on a rule no longer the team’s (%i), the page read again', async (status, error) => {
    read.people = editable()
    actions.saveSignatureRule.mockResolvedValueOnce({ ok: false, status, error } as never)
    await mount()
    await click(button('Modifier', ruleBox() as Element))
    await click(button('Enregistrer la règle', dialog() as Element))
    expect(actions.saveSignatureRule).toHaveBeenCalled()
    await ticks()
    expect(refresh).toHaveBeenCalled()
    expect(dialog()).toBeNull()
  })

  it('stops a delegation still going when the dialog is cancelled: nothing is filed', async () => {
    read.people = editable()
    let ready: (v: { ok: true; key: string; url: string }) => void = () => undefined
    itemPieces.prepareItemPiece.mockImplementationOnce(
      () => new Promise((resolve) => (ready = resolve)),
    )
    await mount()
    await click(button('Modifier', ruleBox() as Element))
    await click(card('Une délégation de pouvoirs'))
    await choose(pdf('delegation.pdf'))
    await click(button('Annuler', dialog() as Element))
    await act(async () => ready({ ok: true, key: 'k', url: 'https://bucket/k' }))
    await ticks()
    expect(itemPieces.fileItemPiece).not.toHaveBeenCalled()
  })

  it('offers no « Modifier » with no one holding the signatory role', async () => {
    read.people = {
      ...editable(),
      persons: [BASTIEN, { ...HUGUES, signatory: null }, { ...AURELIE, signatory: null }],
    }
    await page()
    expect(ruleBox()?.querySelector('.iv-box__foot')).toBeNull()
  })

  it('offers no « Modifier » while the powers are in review, nor to a reader', async () => {
    await page()
    expect(ruleBox()?.querySelector('.iv-box__foot')).toBeNull()
    read.people = { ...editable(), canFill: false }
    read.file = file({ canFill: false, team: [{ ...PAUL, you: false }] })
    await page()
    expect(ruleBox()?.querySelector('.iv-box__foot')).toBeNull()
  })
})

describe('« Ajouter une personne » ((suite) v31 `PersonnesFiche` point 9)', () => {
  const DOC = '0b6c1e2f-4a5b-4c6d-8e7f-9a0b1c2d3e4f'
  const BACK = '1c7d2f30-5b6c-4d7e-9f80-ab1c2d3e4f50'
  const ADD = 'Ajouter une personne'
  const typeIn = async (input: Element | null | undefined, value: string) => {
    expect(input).toBeTruthy()
    const el = input as HTMLInputElement
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    await act(async () => {
      set?.call(el, value)
      el.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }
  const field = (label: string, from: ParentNode = document) => {
    const l = all('label', from).find((x) => text(x) === label) as HTMLLabelElement | undefined
    return l ? document.getElementById(l.htmlFor) : null
  }
  const fresh = () => document.getElementById('inv-ep-new') ?? undefined
  const role = (n: number) => all('label.iv-check', fresh())[n]?.querySelector('input') ?? undefined
  /** « Non » to both public-function questions. */
  const noPep = async () => {
    for (const l of all('label.iv-radiocard', fresh()).filter((x) => text(x) === 'Non'))
      await click(l.querySelector('input') ?? undefined)
  }
  beforeEach(() => {
    read.people = people({ canAdd: true })
  })

  it('opens a blank card atop the list, the focus on its roles (9 a)', async () => {
    await mount()
    const add = button(ADD)
    expect(add?.getAttribute('aria-expanded')).toBe('false')
    await click(add)
    expect(text(all('.iv-foldcard')[0]?.querySelector('.iv-foldcard__title'))).toBe(
      'Nouvelle personne',
    )
    expect(text(fresh()?.querySelector('.iv-foldcard__state'))).toBe('Non enregistrée')
    expect(text(fresh())).toContain('Fiche en cours de saisie')
    expect(button(ADD)?.getAttribute('aria-expanded')).toBe('true')
    expect(button(ADD)?.getAttribute('aria-controls')).toBe('inv-ep-new')
    expect(document.activeElement?.id).toBe('inv-ep-new-f-role-rep')
    // Its roles and its name are the team's, the piece first among the rest.
    expect(role(0)?.disabled).toBe(false)
    expect(text(fresh())).toContain('D’abord, sa pièce d’identité')
    expect(text(fresh()?.querySelector('.iv-drop'))).toContain(
      'Carte d’identité, les deux faces, ou passeport, en cours de validité.',
    )
    // « France » first, as drawn.
    expect((field('Pays de naissance', fresh()) as HTMLInputElement).value).toBe('France')
    // The piece from the phone too (MOB-06), as on the other cards.
    expect(button('Prendre la photo avec mon téléphone', fresh())).toBeTruthy()
    expect((field('Nom', fresh()) as HTMLInputElement).readOnly).toBe(false)
    // One card in its form at a time: the others lose their foot meanwhile.
    expect(button('Modifier', cardOf('Hugues Montclar'))).toBeUndefined()
  })

  it('says every field it lacks under it on « Enregistrer la fiche », and saves nothing (v38 8 a)', async () => {
    await mount()
    await click(button(ADD))
    // Nothing said while typing.
    await typeIn(field('Nom', fresh()), 'V')
    await typeIn(field('Nom', fresh()), '')
    expect(all('.iv-field__error', fresh())).toEqual([])
    await click(button('Enregistrer la fiche', fresh()))
    await ticks()
    expect(actions.addPerson).not.toHaveBeenCalled()
    // No role: neither the address nor the function is asked.
    expect(all('.iv-field__error', fresh()).map(text)).toEqual([
      'Cochez au moins un rôle.',
      'Choisissez la civilité.',
      'Indiquez le nom.',
      'Indiquez les prénoms.',
      'Indiquez la date de naissance.',
      'Choisissez la commune de naissance.',
      'Choisissez la nationalité.',
      'Répondez à cette question.',
      'Répondez à cette question.',
    ])
    expect(text(fresh())).not.toContain('Au moins un rôle.')
    expect(document.activeElement?.id).toBe('inv-ep-new-f-role-rep')
    // Typing a date after the save says nothing new until the next save (« never while typing »).
    await typeIn(field('Date de naissance', fresh()), '1')
    expect(all('.iv-field__error', fresh()).map(text)).toContain('Indiquez la date de naissance.')
    expect(text(fresh())).not.toContain('Cette date n’existe pas')
    // The next save says what the text has wrong, the message before it being the same.
    await typeIn(field('Date de naissance', fresh()), '31/02/1984')
    await click(button('Enregistrer la fiche', fresh()))
    await ticks()
    expect(all('.iv-field__error', fresh()).map(text)).toContain(
      'Cette date n’existe pas. Saisissez-la au format JJ/MM/AAAA.',
    )
    await typeIn(field('Date de naissance', fresh()), '')
    await click(button('Enregistrer la fiche', fresh()))
    await ticks()
    // A message goes once its field is filled; the others stay, the values kept.
    await typeIn(field('Nom', fresh()), 'Vasseur')
    await click(role(3))
    await noPep()
    expect(all('.iv-field__error', fresh()).map(text)).toEqual([
      'Choisissez la civilité.',
      'Indiquez les prénoms.',
      'Indiquez la date de naissance.',
      'Choisissez la commune de naissance.',
      'Choisissez la nationalité.',
    ])
    expect((field('Nom', fresh()) as HTMLInputElement).value).toBe('Vasseur')
  })

  it('asks the address of an owner and the function of a signatory, and says a wrong or future birth date (v38 8 b)', async () => {
    await mount()
    await click(button(ADD))
    await click(role(1))
    await click(role(2))
    await typeIn(field('Nom', fresh()), 'Delorme')
    await typeIn(field('Prénoms', fresh()), 'Sacha')
    await typeIn(field('Date de naissance', fresh()), '31/02/1984')
    await noPep()
    await click(button('Enregistrer la fiche', fresh()))
    await ticks()
    expect(actions.addPerson).not.toHaveBeenCalled()
    const said = () => all('.iv-field__error', fresh()).map(text)
    for (const m of [
      'Cette date n’existe pas. Saisissez-la au format JJ/MM/AAAA.',
      'Indiquez l’adresse.',
      'Indiquez le code postal.',
      'Indiquez la ville.',
      'Indiquez la fonction.',
    ])
      expect(said()).toContain(m)
    expect(said()).not.toContain('Répondez à cette question.')
    expect(said()).not.toContain('Indiquez la date de naissance.')
    await typeIn(field('Date de naissance', fresh()), '01/01/2999')
    await click(button('Enregistrer la fiche', fresh()))
    await ticks()
    expect(said()).toContain('La date de naissance ne peut pas être dans le futur.')
    expect(actions.addPerson).not.toHaveBeenCalled()
    await typeIn(field('Adresse', fresh()), '3 rue Vauban')
    expect(said()).not.toContain('Indiquez l’adresse.')
    expect(said()).toContain('Indiquez le code postal.')
    expect(said()).toContain('La date de naissance ne peut pas être dans le futur.')
  })

  it('reads its piece, proposes the name and the birth, and saves the card with it (9 b)', async () => {
    actions.readNewPiece.mockResolvedValue({
      ok: true,
      values: {
        civility: 'Mme',
        lastName: 'Montclar',
        firstNames: 'Céleste',
        birthDate: '1999-02-11',
        birthPlace: 'Lyon 6e (69)',
        nationality: 'FR',
        type: 'identity_card',
        number: 'DEMO00104',
        expiresOn: '2034-05-30',
      },
      count: 9,
    })
    await mount()
    await click(button(ADD))
    await choose(jpeg('cni-celeste.jpg'))
    expect(actions.prepareNewPiece).toHaveBeenCalledWith(ID, {
      mimeType: 'image/jpeg',
      sizeBytes: 4,
    })
    expect(actions.fileNewPiece.mock.calls[0]?.[0]).toBe(ID)
    expect(actions.readNewPiece).toHaveBeenCalledWith(ID, DOC)
    await ticks()
    expect(text(fresh()?.querySelector('.iv-foldcard__state'))).toBe('6 lectures à vérifier')
    expect(all('.iv-proposed__tag', fresh()).map(text)).toEqual(
      new Array(6).fill('Lu sur le document'),
    )
    expect((field('Nom', fresh()) as HTMLInputElement).value).toBe('Montclar')
    expect((field('Prénoms', fresh()) as HTMLInputElement).value).toBe('Céleste')
    // While the nationality is proposed, no other is added (as drawn).
    expect(button('Ajouter une nationalité', fresh())).toBeUndefined()
    // Filed: « Sa pièce d'identité » and its file; the head says who (9 b).
    expect(text(fresh()?.querySelector('legend'))).not.toBe('D’abord, sa pièce d’identité')
    expect(text(fresh())).toContain('Sa pièce d’identité')
    expect(text(fresh())).not.toContain('Pas de pièce sous la main ?')
    expect(text(fresh()?.querySelector('.iv-foldcard__title'))).toBe('Céleste Montclar')
    expect(text(fresh()?.querySelector('.iv-file'))).toContain(
      'Carte nationale d’identité · bien reçu',
    )
    // An identity card's other face, under the first, as on the other cards.
    actions.fileNewPiece.mockResolvedValueOnce({ ok: true, id: BACK, name: 'cni-verso.jpg' })
    expect(text(fresh())).toContain('Glissez ici le verso')
    await choose(jpeg('cni-verso.jpg'), 0)
    expect(actions.fileNewPiece).toHaveBeenCalledTimes(2)
    expect(actions.readNewPiece).toHaveBeenCalledTimes(1)
    await click(button('Tout accepter', fresh()))
    expect(text(fresh()?.querySelector('.iv-foldcard__state'))).toBe('Non enregistrée')
    await click(role(2))
    await click(role(3))
    expect(text(fresh())).toContain('Bénéficiaire effectif, contact')
    // A new card is saved whole (v38): an owner's address, both answers.
    await typeIn(field('Adresse', fresh()), '3 rue Vauban')
    await typeIn(field('Code postal', fresh()), '69006')
    await typeIn(field('Ville', fresh()), 'Lyon')
    await noPep()
    await click(button('Enregistrer la fiche', fresh()))
    await ticks()
    expect(actions.addPerson).toHaveBeenCalledWith(ID, {
      address: { line1: '3 rue Vauban', postalCode: '69006', city: 'Lyon', country: 'FR' },
      publicFunction: { isPep: false, closeToPep: false, own: null, relatives: [] },
      birthDate: '1999-02-11',
      birthPlace: 'Lyon 6e (69)',
      birthCountry: 'FR',
      nationalities: ['FR'],
      contact: true,
      roles: { representative: false, signatory: false, owner: true, contact: true },
      civility: 'Mme',
      lastName: 'Montclar',
      firstNames: 'Céleste',
      piece: {
        documentId: DOC,
        backDocumentId: BACK,
        type: 'identity_card',
        number: 'DEMO00104',
        expiresOn: '2034-05-30',
        // Accepted as read: the piece's (« Lu sur un document »).
        read: ['birthDate', 'birthPlace', 'nationality'],
      },
    })
    expect(fresh()).toBeUndefined()
    expect(text(document.querySelector('.iv-toast'))).toContain(
      'Fiche de Céleste Montclar enregistrée.',
    )
    expect(refresh).toHaveBeenCalled()
    expect(actions.withdrawNewPiece).not.toHaveBeenCalled()
  })

  it('closes a card still empty with « Annuler », with no question', async () => {
    await mount()
    await click(button(ADD))
    await click(button('Annuler', fresh()))
    await act(async () => new Promise((r) => setTimeout(r, 10)))
    expect(fresh()).toBeUndefined()
    expect(document.querySelector('[role="alertdialog"]')).toBeNull()
    expect(document.activeElement?.id).toBe('inv-ep-add')
  })

  it('asks « Abandonner cette fiche ? » once something is given, then takes its piece back (v34 1)', async () => {
    actions.readNewPiece.mockResolvedValue({ ok: true, values: {}, count: 0 })
    await mount()
    await click(button(ADD))
    act(() => (field('Nom', fresh()) as HTMLElement).focus())
    await typeIn(field('Nom', fresh()), 'Vasseur')
    await choose(jpeg('cni-celeste.jpg'))
    await click(button('Annuler', fresh()))
    const dialog = () => document.querySelector('[role="alertdialog"]')
    expect(text(dialog())).toContain('Abandonner cette fiche ?')
    expect(text(dialog())).toContain(
      'Ce que vous avez saisi pour cette personne n’est pas enregistré : la fiche et la pièce d’identité déposée sont retirées.',
    )
    // The drawn cross gives the card back too.
    await click(dialog()?.querySelector('.iv-dialog__head button') ?? undefined)
    expect(dialog()).toBeNull()
    await click(button('Annuler', fresh()))
    // « Continuer la saisie »: the card as it was, the focus on the field that had it.
    await click(button('Continuer la saisie'))
    await act(async () => new Promise((r) => setTimeout(r, 10)))
    expect(dialog()).toBeNull()
    expect((field('Nom', fresh()) as HTMLInputElement).value).toBe('Vasseur')
    expect(document.activeElement).toBe(field('Nom', fresh()))
    expect(actions.withdrawNewPiece).not.toHaveBeenCalled()
    // Its other face too; then the back is not taken back: the card stays, said.
    actions.fileNewPiece.mockResolvedValueOnce({ ok: true, id: BACK, name: 'cni-verso.jpg' })
    await choose(jpeg('cni-verso.jpg'), 0)
    actions.withdrawNewPiece.mockImplementation(async (...a: unknown[]) =>
      a[1] === BACK ? ({ ok: false, status: 500 } as never) : ({ ok: true } as const),
    )
    await click(button('Annuler', fresh()))
    await click(button('Abandonner la fiche'))
    await ticks()
    expect(fresh()).toBeTruthy()
    // The dialog stays, its banner at the top; nothing under the card (v43 4).
    const failed = dialog()?.querySelector('.iv-banner--error')
    expect(text(failed?.querySelector('b'))).toBe('La fiche n’a pas été abandonnée')
    expect(text(failed)).toContain(
      'La pièce d’identité déposée n’a pas pu être retirée : la fiche reste ouverte, telle que vous l’avez laissée. Réessayez dans un instant.',
    )
    expect(text(fresh())).not.toContain('Le document n’a pas été retiré')
    expect(actions.withdrawNewPiece.mock.calls.map((c) => c[1])).toEqual([DOC, BACK])
    // Again: only what was not taken back is asked again.
    actions.withdrawNewPiece.mockImplementation(async () => ({ ok: true }) as const)
    // Taken back: the card gone, no toast, the focus on « Ajouter une personne ».
    await click(button('Abandonner la fiche', dialog() ?? undefined))
    await ticks()
    expect(actions.withdrawNewPiece.mock.calls.map((c) => c[1])).toEqual([DOC, BACK, BACK])
    expect(fresh()).toBeUndefined()
    await act(async () => new Promise((r) => setTimeout(r, 10)))
    expect(document.querySelector('.iv-toast')).toBeNull()
    expect(actions.addPerson).not.toHaveBeenCalled()
    expect(button(ADD)?.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement?.id).toBe('inv-ep-add')
  })

  it('says `core`’s refusal of a field under it, the card kept', async () => {
    actions.readNewPiece.mockResolvedValue({
      ok: true,
      values: {
        civility: 'Mme',
        lastName: 'Vasseur',
        firstNames: 'Odile',
        birthDate: '1999-02-11',
        birthPlace: 'Lyon 6e (69)',
        nationality: 'FR',
      },
      count: 6,
    })
    actions.addPerson.mockResolvedValueOnce({
      ok: false,
      status: 400,
      fields: { birthDate: 'invalid' },
    } as never)
    await mount()
    await click(button(ADD))
    await choose(jpeg('cni-odile.jpg'))
    await ticks()
    await click(button('Tout accepter', fresh()))
    await click(role(3))
    await noPep()
    await click(button('Enregistrer la fiche', fresh()))
    await ticks()
    expect(actions.addPerson).toHaveBeenCalled()
    expect(all('.iv-field__error', fresh()).map(text)).toEqual([
      'Cette date n’existe pas. Saisissez-la au format JJ/MM/AAAA.',
    ])
    expect(fresh()).toBeTruthy()
  })

  it('offers no « Ajouter une personne » while a card is changed, to a reader, or unasked', async () => {
    await mount()
    await click(button('Modifier', cardOf('Hugues Montclar')))
    expect(button(ADD)).toBeUndefined()
    act(() => root?.unmount())
    root = undefined
    document.body.innerHTML = ''
    read.file = file({ canFill: false })
    expect(button(ADD, await page())).toBeUndefined()
    read.file = file()
    read.people = people()
    expect(button(ADD, await page())).toBeUndefined()
    read.people = people({ canAdd: true })
    read.file = file({ sections: [section({ state: 'in_review' })] })
    expect(button(ADD, await page())).toBeUndefined()
  })
})

describe('« Retirer cette personne » ((suite) v31 point 13, v34 state 3)', () => {
  const JF = '2d8e3f41-6c7d-4e8f-a091-bc2d3e4f5061'
  const JORDAN = done({
    id: JF,
    firstNames: 'Jordan',
    lastName: 'Ferrandi',
    representative: false,
    contact: true,
    added: { at: '2026-12-13T09:00:00Z', byMe: true },
    // A whole card, as 13 a draws it: what the team typed, and the passport read.
    identity: {
      birthDate: '1984-06-02',
      birthPlace: 'Marseille (13)',
      birthCountry: 'FR',
      nationalities: ['FR'],
      source: 'document',
      birthSource: null,
      readOnly: false,
    },
    residence: {
      address: {
        line1: '8 rue de la Démonstration',
        postalCode: '13001',
        city: 'Marseille',
        country: 'FR',
      },
      source: 'team',
    },
    idDocument: {
      type: 'passport',
      number: 'DEMO00301',
      expiresOn: '2032-04-30',
      source: 'document',
    },
    entityFunction: 'Direction financière',
    can: { provide: false, withdraw: false, edit: true, remove: true },
  })
  const ADD = 'Ajouter une personne'
  const OUT = 'Retirer cette personne'
  const dialog = () => document.querySelector('.iv-dialog') as HTMLElement | null
  const caption = (name: string) => text(cardOf(name)?.querySelector('.iv-t-caption'))
  const toasts = () => all('.iv-toast').map((t) => text(t.querySelector('.iv-toast__msg')))
  beforeEach(() => {
    read.people = people({ canAdd: true, persons: [JORDAN, HUGUES, AURELIE] })
    actions.removePerson.mockReset().mockImplementation(async () => ({ ok: true }) as const)
    actions.restorePerson.mockReset().mockImplementation(async () => ({ ok: true }) as const)
  })

  it('says a beneficial owner added before any link: its role alone, « 1 lien à déclarer », the row greyed (v34 2 a)', async () => {
    const SACHA = {
      ...JORDAN,
      id: 'p-sacha',
      firstNames: 'Sacha',
      lastName: 'Delorme',
      signatory: null,
      contact: false,
      entityFunction: null,
      declaredOwner: true,
      linkOwed: true,
      owner: null,
    }
    read.people = people({ canAdd: true, persons: [SACHA, HUGUES] })
    await page()
    const card = cardOf('Sacha Delorme')
    expect(text(card?.querySelector('.iv-foldcard__meta'))).toBe('Bénéficiaire effectif')
    expect(text(card?.querySelector('.iv-foldcard__state'))).toBe('1 lien à déclarer')
    expect(text(card)).toContain('Lien pas encore déclaré')
    // Its link waits for INV-63's page: nothing leads to a screen not built.
    expect(text(card)).not.toContain('Le déclarer dans Détention et contrôle')
    // Its link given, the card is complete and says its holding.
    read.people = people({
      canAdd: true,
      persons: [
        {
          ...SACHA,
          linkOwed: false,
          owner: {
            shareBp: 3000,
            basis: 'capital',
            links: [{ type: 'owns_capital', percentBp: 3000, into: null }],
            proposed: false,
          },
        },
        HUGUES,
      ],
    })
    await page()
    expect(text(cardOf('Sacha Delorme')?.querySelector('.iv-foldcard__state'))).toBe('Complète')
    expect(text(cardOf('Sacha Delorme'))).not.toContain('Lien pas encore déclaré')
  })

  it('offers it on a card the team added only, and says why another is not removed here (13 a)', async () => {
    read.people = people({
      canAdd: true,
      persons: [
        JORDAN,
        {
          ...JORDAN,
          id: 'p-nora',
          firstNames: 'Nora',
          lastName: 'Vidal',
          added: { at: '2026-12-13T09:00:00Z', byMe: false, by: 'Paul Estève' },
        },
        HUGUES,
      ],
    })
    await page()
    const foot = cardOf('Jordan Ferrandi')?.querySelector('.iv-foldcard__foot')
    expect(all('button', foot ?? undefined).map((b) => text(b))).toEqual(['Modifier', OUT])
    expect(foot?.querySelector('button .iv-i')).toBeTruthy()
    expect(caption('Jordan Ferrandi')).toBe('Fiche ajoutée par vous le 13/12/2026.')
    // Another member's card: the same gesture, the line names who added it (v43 1).
    expect(button(OUT, cardOf('Nora Vidal'))).toBeTruthy()
    expect(caption('Nora Vidal')).toBe('Fiche ajoutée par Paul Estève le 13/12/2026.')
    expect(button(OUT, cardOf('Hugues Montclar'))).toBeUndefined()
    expect(caption('Hugues Montclar')).toBe(
      'Repris du registre et du graphe : cette fiche ne se retire pas ici. Une erreur du registre se signale ; un lien se change dans Détention et contrôle.',
    )
    // `core` says no (a power 1vest validated, the people in review): no gesture.
    read.people = people({
      persons: [{ ...JORDAN, can: { ...JORDAN.can, remove: false } }, HUGUES],
    })
    await page()
    expect(button(OUT, cardOf('Jordan Ferrandi'))).toBeUndefined()
  })

  it('names the member who added a card, to the others and to a reader (v43 1)', async () => {
    const NORA = {
      ...JORDAN,
      id: 'p-nora',
      firstNames: 'Nora',
      lastName: 'Vidal',
      added: { at: '2026-12-13T09:00:00Z', byMe: false, by: 'Paul Estève' },
    }
    read.people = people({ canAdd: true, persons: [NORA, HUGUES] })
    await page()
    // The source marks name them too, « par vous » only to that member.
    expect(kv(cardOf('Nora Vidal')).find((r) => r.startsWith('Fonction publique'))).toContain(
      'Saisi par Paul Estève, à confirmer par la personne à la signature',
    )
    expect(kv(cardOf('Hugues Montclar')).find((r) => r.startsWith('Fonction publique'))).toContain(
      'Saisi par vous, à confirmer',
    )
    expect(kv(cardOf('Nora Vidal')).find((r) => r.startsWith('Adresse'))).toContain(
      'Saisi par Paul Estève',
    )
    // A member who only reads the file: no gesture, the line with the name (1 b).
    read.people = people({
      canFill: false,
      persons: [{ ...NORA, can: { provide: false, withdraw: false, edit: false, remove: false } }],
    })
    await page()
    expect(cardOf('Nora Vidal')?.querySelector('.iv-foldcard__foot')).toBeNull()
    expect(button(OUT)).toBeUndefined()
    expect(button(ADD)).toBeUndefined()
    expect(caption('Nora Vidal')).toBe('Fiche ajoutée par Paul Estève le 13/12/2026.')
    // A member `core` cannot name: no line rather than « par vous ».
    read.people = people({
      persons: [{ ...NORA, added: { at: '2026-12-13T09:00:00Z', byMe: false, by: null } }],
    })
    await page()
    expect(cardOf('Nora Vidal')?.querySelector('.iv-t-caption')).toBeNull()
  })

  it('keeps a card whose powers 1vest validated, and says where to ask (v43 2)', async () => {
    read.people = people({
      canAdd: true,
      persons: [
        {
          ...JORDAN,
          kept: { reason: 'powers_validated', at: '2026-12-14T09:00:00Z' },
          can: { ...JORDAN.can, remove: false },
        },
        HUGUES,
      ],
    })
    await page()
    const card = cardOf('Jordan Ferrandi')
    expect(text(card?.querySelector('.iv-foldcard__meta'))).toBe(
      'Direction financière · Signataire, contact · pouvoirs validés',
    )
    // « Modifier » stays for the address and the public-function answers.
    expect(all('button', card?.querySelector('.iv-foldcard__foot') ?? undefined).map(text)).toEqual(
      ['Modifier'],
    )
    expect(caption('Jordan Ferrandi')).toBe(
      'Fiche ajoutée par vous le 13/12/2026. 1vest a validé ses pouvoirs de signature le 14/12/2026 : la fiche ne se retire plus ici. Pour la retirer, écrivez à 1vest depuis Aide et contact.',
    )
    const help = card?.querySelector('.iv-t-caption a')
    expect(text(help)).toBe('Aide et contact')
    expect(help?.getAttribute('href')).toBe('/profil/aide')
  })

  it('says why `core` keeps a card: the rule, a holding, control (v45 1 and 2)', async () => {
    const kept = (
      k: NonNullable<EntityPersonCard['kept']>,
      over: Partial<EntityPersonCard> = {},
    ) => {
      read.people = people({
        canAdd: true,
        persons: [{ ...JORDAN, kept: k, can: { ...JORDAN.can, remove: false }, ...over }, HUGUES],
      })
      return page()
    }
    const TAIL =
      ' : la fiche ne se retire plus ici. Pour la retirer, écrivez à 1vest depuis Aide et contact.'
    const meta = () => text(cardOf('Jordan Ferrandi')?.querySelector('.iv-foldcard__meta'))
    await kept({ reason: 'signature_rule', at: '2026-12-14T09:00:00Z', inReview: true })
    expect(meta()).toBe('Direction financière · Signataire, contact · dans la règle de signature')
    expect(button(OUT, cardOf('Jordan Ferrandi'))).toBeUndefined()
    expect(caption('Jordan Ferrandi')).toBe(
      `Fiche ajoutée par vous le 13/12/2026. La règle de signature la nomme, et 1vest examine les pouvoirs de signature depuis le 14/12/2026${TAIL}`,
    )
    await kept({ reason: 'signature_rule', at: '2026-12-14T09:00:00Z', inReview: false })
    expect(caption('Jordan Ferrandi')).toContain(
      'La règle de signature la nomme, et 1vest l’a validée le 14/12/2026',
    )
    // A holding: the « Détention » row says it is 1vest's validation.
    await kept(
      { reason: 'holding_validated', at: '2026-12-14T09:00:00Z', capitalBp: 3000 },
      {
        owner: {
          shareBp: 3000,
          basis: 'capital',
          links: [{ type: 'owns_capital', percentBp: 3000, into: null }],
          proposed: false,
        },
      },
    )
    expect(meta()).toContain('· détention validée')
    expect(caption('Jordan Ferrandi')).toContain(
      '1vest a validé sa détention de 30 % du capital le 14/12/2026',
    )
    expect(kv(cardOf('Jordan Ferrandi')).find((r) => r.startsWith('Détention'))).toContain(
      'Validé par 1vest le 14/12/2026',
    )
    await kept({ reason: 'control_validated', at: '2026-12-14T09:00:00Z' })
    expect(meta()).toContain('· contrôle validé')
    expect(caption('Jordan Ferrandi')).toContain(
      '1vest a validé son contrôle de l’entité le 14/12/2026',
    )
  })

  it('asks, takes the card off, and offers « Annuler » in its toast (13 b, 13 c)', async () => {
    await mount()
    await click(button(OUT, cardOf('Jordan Ferrandi')))
    expect(text(dialog()?.querySelector('h2'))).toBe('Retirer Jordan Ferrandi ?')
    expect(dialog()?.querySelector('.iv-dialog__head .iv-iconbtn')).toBeTruthy()
    expect(text(dialog()?.querySelector('p'))).toBe(
      'Sa fiche et sa pièce d’identité sont retirées du dossier de l’entité.',
    )
    // « Garder la fiche »: nothing is taken off.
    await click(button('Garder la fiche', dialog() ?? undefined))
    expect(dialog()).toBeNull()
    expect(actions.removePerson).not.toHaveBeenCalled()
    await click(button(OUT, cardOf('Jordan Ferrandi')))
    await click(button('Retirer', dialog() ?? undefined))
    await ticks()
    expect(actions.removePerson).toHaveBeenCalledWith(ID, JF)
    expect(dialog()).toBeNull()
    expect(cardOf('Jordan Ferrandi')).toBeUndefined()
    expect(toasts()).toEqual(['Fiche de Jordan Ferrandi retirée du dossier.'])
    expect(text(document.querySelector('.iv-toast__action'))).toBe('Annuler')
    expect(document.activeElement?.id).toBe('inv-ep-add')
    expect(refresh).toHaveBeenCalled()

    // « Annuler » (v34 3): the card back at its place, a short toast, the focus on its line.
    await click(document.querySelector('.iv-toast__action') ?? undefined)
    await ticks()
    expect(actions.restorePerson).toHaveBeenCalledWith(ID, JF)
    expect(cardOf('Jordan Ferrandi')).toBeTruthy()
    expect(all('.iv-foldcard__title').map((t) => text(t))[0]).toBe('Jordan Ferrandi')
    expect(toasts()).toEqual(['Fiche de Jordan Ferrandi remise au dossier.'])
    expect(document.querySelector('.iv-toast__action')).toBeNull()
    expect(document.activeElement).toBe(cardOf('Jordan Ferrandi')?.querySelector('summary'))
    expect(text(button(ADD))).toBe(ADD)
  })

  it('says the rule is to review in the question when it names the person (13 b)', async () => {
    read.people = people({
      canAdd: true,
      persons: [JORDAN, HUGUES, AURELIE],
      rule: { ...people().rule, people: [JF, 'p-hugues'] },
    })
    await mount()
    await click(button(OUT, cardOf('Jordan Ferrandi')))
    expect(text(dialog()?.querySelector('p'))).toBe(
      'Sa fiche et sa pièce d’identité sont retirées du dossier de l’entité. Son nom sort aussi de la règle de signature : elle est à revoir.',
    )
  })

  it('closes the dialog when `core` keeps the card meanwhile, its read saying why (v45)', async () => {
    actions.removePerson.mockImplementation(
      async () => ({ ok: false, status: 409, error: 'wrong_status' }) as never,
    )
    await mount()
    await click(button(OUT, cardOf('Jordan Ferrandi')))
    await click(button('Retirer', dialog() ?? undefined))
    await ticks()
    expect(dialog()).toBeNull()
    expect(cardOf('Jordan Ferrandi')).toBeTruthy()
    expect(document.querySelector('.iv-toast')).toBeNull()
  })

  it('keeps the dialog, or the toast, when `core` does not answer', async () => {
    actions.removePerson.mockImplementation(async () => ({ ok: false, status: 500 }) as never)
    await mount()
    await click(button(OUT, cardOf('Jordan Ferrandi')))
    await click(button('Retirer', dialog() ?? undefined))
    await ticks()
    expect(dialog()).toBeTruthy()
    // At the dialog's top, both buttons kept (v43 3 a).
    const failed = dialog()?.querySelector('.iv-banner--error')
    expect(text(failed?.querySelector('b'))).toBe('La fiche n’a pas été retirée')
    expect(text(failed)).toContain('Rien n’a changé. Réessayez dans un instant.')
    expect(failed?.compareDocumentPosition(dialog()?.querySelector('p') as Node)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
    expect(button('Garder la fiche', dialog() ?? undefined)).toBeTruthy()
    expect(cardOf('Jordan Ferrandi')).toBeTruthy()
    actions.removePerson.mockImplementation(async () => ({ ok: true }) as const)
    await click(button('Retirer', dialog() ?? undefined))
    await ticks()
    actions.restorePerson.mockImplementation(async () => ({ ok: false, status: 500 }) as never)
    await click(document.querySelector('.iv-toast__action') ?? undefined)
    await ticks()
    expect(cardOf('Jordan Ferrandi')).toBeUndefined()
    // One toast at a time: the same one says it, heard at once, « Réessayer » (v43 3 b).
    expect(toasts()).toEqual(['La fiche de Jordan Ferrandi n’a pas été remise au dossier.'])
    expect(document.querySelector('.iv-toast')?.getAttribute('role')).toBe('alert')
    expect(document.querySelector<HTMLElement>('.iv-toast .iv-i')?.style.cssText).toContain(
      '--iv-icon-error',
    )
    expect(text(document.querySelector('.iv-toast__action'))).toBe('Réessayer')
    actions.restorePerson.mockImplementation(async () => ({ ok: true }) as const)
    await click(document.querySelector('.iv-toast__action') ?? undefined)
    await ticks()
    expect(cardOf('Jordan Ferrandi')).toBeTruthy()
    expect(toasts()).toEqual(['Fiche de Jordan Ferrandi remise au dossier.'])
  })

  it('warns in the rule’s box and counts the rule in the bar, until it is saved again (13 c)', async () => {
    read.people = people({
      persons: [HUGUES, AURELIE],
      rule: {
        ...people().rule,
        status: 'received',
        canEdit: true,
        signatories: ['Aurélie Montclar'],
        people: ['p-aurelie'],
        source: 'team',
        review: ['Jordan Ferrandi'],
      },
    })
    await mount()
    const box = document.getElementById('inv-ep-rule')
    const banner = box?.querySelector('.iv-banner--warning')
    expect(text(banner?.querySelector('b'))).toBe('Règle de signature à revoir')
    expect(text(banner)).toContain(
      'Jordan Ferrandi en faisait partie. Choisissez qui engage l’entité.',
    )
    expect(kv(box)[0]).toBe(
      'Qui engage l’entité: Deux signataires conjointement : Aurélie Montclar et un second signataire, à choisirSaisi par vous',
    )
    expect(text(document.querySelector('.iv-actionbar__count'))).toBe('Encore 1 point à traiter')
    const next = document.querySelector('.iv-actionbar__next')
    expect(text(next)).toBe('Suivant : Règle de signature à revoir')
    expect(next?.getAttribute('href')).toBe('#inv-ep-rule')
    await click(button('Revoir la règle', banner ?? undefined))
    expect(dialog()).toBeTruthy()
  })
})

describe('« Signaler une erreur » on a card and 1vest’s answer (#1095, D1 (suite) v31 10 c, v33)', () => {
  const REPORT: PersonReport = {
    id: 'r-1',
    state: 'reported',
    at: '2026-12-13T09:00:00Z',
    answeredAt: null,
    info: 'identity',
    field: 'birth_date',
    by: 'Paul Estève',
    text: 'La date de naissance de Hugues Montclar est le 12/03/1959.',
    correction: null,
    answer: null,
    request: null,
    shown: true,
  }
  const ASKED = {
    id: 'q-1',
    kind: 'people_identity_documents',
    subject: 'Pièce d’identité en cours de validité de Hugues Montclar',
    given: false,
  }
  const withReport = (r: Partial<PersonReport>, over: Partial<EntityPersonCard> = {}) => {
    read.people = people({
      persons: [
        AURELIE,
        // The register's office (« Présidence »), none typed: as the seed's Hugues Montclar.
        { ...HUGUES, entityFunction: null, reports: [{ ...REPORT, ...r }], ...over },
      ],
    })
  }
  const hugues = () => cardOf('Hugues Montclar')
  const marks = (row: string) =>
    all(
      '.iv-mark',
      all('dt', hugues()).find((dt) => text(dt) === row)?.nextElementSibling ?? document,
    ).map(text)
  const notes = () => all('.iv-note', hugues()).map(text)
  const dialog = () => document.querySelector('.iv-dialog') as HTMLElement | null
  const labelled = (label: string) => {
    const l = all('label', dialog() ?? document).find((e) => text(e) === label)
    const id = l?.getAttribute('for')
    return (id ? document.getElementById(id) : null) as HTMLInputElement | null
  }
  /** Types an entry's exact name in « Quelle donnée ? » and leaves it, which chooses it. */
  const pickData = async (name: string) => {
    const input = labelled('Quelle donnée ?') as HTMLInputElement
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, name)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    })
  }

  it('0: reported, the line marked and a line at the bottom; the card still whole', async () => {
    withReport({})
    await page()
    expect(marks('Identité')).toEqual([
      'Lu sur un document',
      'Erreur signalée le 13/12/2026, en attente de la réponse de 1vest',
    ])
    expect(notes()).toEqual([
      'Erreur signalée le 13/12/2026 (identité : date de naissance) par Paul Estève : « La date de naissance de Hugues Montclar est le 12/03/1959. » La fiche garde sa valeur jusqu’à la réponse de 1vest.',
    ])
    expect(text(hugues()?.querySelector('.iv-note b'))).toBe('Erreur signalée le 13/12/2026')
    expect(text(hugues()?.querySelector('.iv-foldcard__state'))).toBe('Complète')
  })

  it('1: corrected, the source mark gives way, the piece named; nothing once sent past', async () => {
    withReport({
      state: 'corrected',
      answeredAt: '2026-12-14T10:00:00Z',
      correction: {
        field: 'birth_date',
        value: '1959-03-12',
        document: { title: 'cni.pdf', onCard: true },
      },
    })
    await page()
    expect(marks('Identité')).toEqual([
      'Corrigé par 1vest le 14/12/2026 : date de naissance retenue, 12/03/1959',
    ])
    expect(notes()).toEqual([
      'Corrigé par 1vest le 14/12/2026 Date de naissance retenue : 12/03/1959, d’après la carte nationale d’identité n° DEMO00101. Votre signalement du 13/12/2026 est clos.',
    ])
    withReport({
      state: 'corrected',
      answeredAt: '2026-12-14T10:00:00Z',
      correction: {
        field: 'birth_date',
        value: '1959-03-12',
        document: { title: 'cni.pdf', onCard: true },
      },
      shown: false,
    })
    await page()
    // The mark stays on the line; the bottom line went with the section's send.
    expect(marks('Identité')).toEqual([
      'Corrigé par 1vest le 14/12/2026 : date de naissance retenue, 12/03/1959',
    ])
    expect(notes()).toEqual([])
  })

  it('2: a piece asked, « 1 pièce à fournir », and « Fournir » opens the zone in the card', async () => {
    withReport(
      { state: 'piece_requested', answeredAt: '2026-12-14T10:00:00Z', request: ASKED },
      { can: { provide: true, withdraw: false, edit: true } },
    )
    await mount()
    expect(text(hugues()?.querySelector('.iv-foldcard__state'))).toBe('1 pièce à fournir')
    expect(marks('Identité')).toEqual([
      'Lu sur un document',
      'Pièce demandée par 1vest le 14/12/2026 : la fiche garde sa valeur',
    ])
    expect(notes()).toEqual([
      'Pièce demandée le 14/12/2026 en réponse à votre signalement du 13/12/2026 (identité : date de naissance).',
    ])
    expect(text(hugues()?.querySelector('.iv-personcard__need'))).toContain(
      '1vest demande une pièce d’identité plus récente de Hugues Montclar pour vérifier sa date de naissance. La demande est aussi dans le dossier de l’entité.',
    )
    // Open, as a card that owes something; its answers whole: « Modifier ».
    expect((hugues() as HTMLDetailsElement).open).toBe(true)
    expect(button('Modifier', hugues())).toBeTruthy()
    expect(hugues()?.querySelector('.iv-drop')).toBeNull()
    await click(button('Fournir', hugues()))
    expect(hugues()?.querySelector('.iv-drop')).toBeTruthy()
  })

  it('2: the sentence alone when the reader may not give the piece; the field named when there is one', async () => {
    withReport({
      state: 'piece_requested',
      answeredAt: '2026-12-14T10:00:00Z',
      field: 'birth_date',
      request: ASKED,
    })
    await page()
    expect(button('Fournir', hugues())).toBeUndefined()
    expect(hugues()?.querySelector('.iv-personcard__need')).toBeNull()
    expect(notes()).toContain(
      '1vest demande une pièce d’identité plus récente de Hugues Montclar pour vérifier sa date de naissance. La demande est aussi dans le dossier de l’entité.',
    )
  })

  it('0: « Fonction » reads « (fonction) » while waiting, the piece its data (v47 3, 5)', async () => {
    withReport({ info: 'function', field: null, by: null, text: 'Aurélie Montclar lui succède.' })
    await page()
    expect(notes()).toEqual([
      'Erreur signalée le 13/12/2026 (fonction) : « Aurélie Montclar lui succède. » La fiche garde sa valeur jusqu’à la réponse de 1vest.',
    ])
    expect(marks('Identité')).toEqual(['Lu sur un document'])
    withReport({ info: 'document', field: 'id_expires_on' })
    await page()
    expect(notes()[0]).toContain('(pièce d’identité : date de fin de validité)')
    expect(marks('Pièce d’identité')).toContain(
      'Erreur signalée le 13/12/2026, en attente de la réponse de 1vest',
    )
  })

  it('3: the value kept, the answer in full; no mark for the function', async () => {
    withReport({
      state: 'kept',
      info: 'function',
      answeredAt: '2026-12-14T10:00:00Z',
      answer: 'Le registre des sociétés nomme toujours Hugues Montclar à la présidence.',
    })
    await page()
    expect(marks('Identité')).toEqual(['Lu sur un document'])
    expect(notes()).toEqual([
      'Valeur gardée par 1vest le 14/12/2026 (fonction : Présidence). Réponse : « Le registre des sociétés nomme toujours Hugues Montclar à la présidence. »',
    ])
    expect(text(hugues()?.querySelector('.iv-foldcard__state'))).toBe('Complète')
  })

  it('3: a field left not given reads « Laissé non renseigné par 1vest » (D3 v225 4)', async () => {
    withReport({
      state: 'kept',
      info: 'identity',
      field: 'birth_place',
      leftEmpty: true,
      answeredAt: '2026-12-14T10:00:00Z',
      answer: 'Sa carte d’identité ne porte pas de lieu lisible.',
    })
    await page()
    expect(notes()[0]).toMatch(/^Laissé non renseigné par 1vest le 14\/12\/2026 \(/)
    expect(notes()[0]).toContain('Réponse : « Sa carte d’identité ne porte pas de lieu lisible. »')
  })

  it('10 c: « Signaler une erreur » heads the identity group only on a card `core` lets report', async () => {
    read.people = people({ persons: [AURELIE, HUGUES] })
    await mount()
    await click(button('Modifier', hugues()))
    expect(button('Signaler une erreur', hugues())).toBeUndefined()
    root?.unmount()
    document.body.innerHTML = ''
    read.people = people({
      persons: [
        AURELIE,
        { ...HUGUES, can: { provide: false, withdraw: false, edit: true, report: true } },
      ],
    })
    await mount()
    await click(button('Modifier', hugues()))
    const flag = button('Signaler une erreur', hugues())
    expect(flag?.closest('legend') ? text(flag.closest('legend')) : '').toContain('Identité')
    await click(flag)
    expect(text(dialog()?.querySelector('.iv-dialog__title, h2'))).toBe(
      'Signaler une erreur sur la fiche de Hugues Montclar',
    )
    expect(all('.iv-radiocard', dialog() ?? document).map(text)).toEqual([
      'Identité',
      'Pièce d’identité',
      'Fonction',
      'Autre',
    ])
    // Nothing chosen, nothing written: both said, nothing sent.
    await click(button('Envoyer le signalement'))
    expect(text(dialog())).toContain('Choisissez l’information.')
    expect(text(dialog())).toContain('Dites ce qui est exact.')
    expect(actions.reportPerson).not.toHaveBeenCalled()
    await click(all('.iv-radiocard input', dialog() ?? document)[2])
    // The information chosen, still nothing said: not sent.
    await click(button('Envoyer le signalement'))
    expect(text(dialog())).not.toContain('Choisissez l’information.')
    expect(text(dialog())).toContain('Dites ce qui est exact.')
    expect(actions.reportPerson).not.toHaveBeenCalled()
    const area = dialog()?.querySelector('textarea') as HTMLTextAreaElement
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
      set?.call(area, 'Aurélie Montclar lui succède.')
      area.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await click(button('Envoyer le signalement'))
    await ticks()
    expect(actions.reportPerson).toHaveBeenCalledWith(ID, 'p-hugues', {
      info: 'function',
      text: 'Aurélie Montclar lui succède.',
    })
    expect(dialog()).toBeNull()
    expect(refresh).toHaveBeenCalled()
  })

  it('v47: « Pièce d’identité » offers its two data; another information forgets the one chosen', async () => {
    read.people = people({
      persons: [
        AURELIE,
        { ...HUGUES, can: { provide: false, withdraw: false, edit: true, report: true } },
      ],
    })
    await mount()
    await click(button('Modifier', hugues()))
    await click(button('Signaler une erreur', hugues()))
    await click(all('.iv-radiocard input', dialog() ?? document)[1])
    await pickData('Date de fin de validité')
    expect(labelled('Quelle donnée ?')?.value).toBe('Date de fin de validité')
    await click(all('.iv-radiocard input', dialog() ?? document)[2])
    expect(labelled('Quelle donnée ?')).toBeNull()
    await click(all('.iv-radiocard input', dialog() ?? document)[1])
    expect(labelled('Quelle donnée ?')?.value).toBe('')
  })

  it('10 c: a file no longer open says so, with no send to try again; a failure keeps the words', async () => {
    read.people = people({
      persons: [
        AURELIE,
        { ...HUGUES, can: { provide: false, withdraw: false, edit: true, report: true } },
      ],
    })
    await mount()
    await click(button('Modifier', hugues()))
    await click(button('Signaler une erreur', hugues()))
    await click(all('.iv-radiocard input', dialog() ?? document)[0])
    // « Identité »: « Quelle donnée ? » comes, empty; nothing said before the send (v47 1, 4).
    const data = () => labelled('Quelle donnée ?')
    expect(data()?.value).toBe('')
    expect(text(dialog())).not.toContain('Choisissez la donnée inexacte.')
    const area = dialog()?.querySelector('textarea') as HTMLTextAreaElement
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
      set?.call(area, 'Le 12/03/1959.')
      area.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await click(button('Envoyer le signalement'))
    expect(text(dialog())).toContain('Choisissez la donnée inexacte.')
    expect(actions.reportPerson).not.toHaveBeenCalled()
    await pickData('Date de naissance')
    expect(text(dialog())).not.toContain('Choisissez la donnée inexacte.')
    actions.reportPerson.mockResolvedValueOnce({ ok: false, status: 500 })
    await click(button('Envoyer le signalement'))
    await ticks()
    expect(actions.reportPerson).toHaveBeenCalledWith(ID, 'p-hugues', {
      info: 'identity',
      field: 'birth_date',
      text: 'Le 12/03/1959.',
    })
    expect(text(dialog())).toContain('Le signalement n’est pas parti.')
    expect(dialog()?.querySelector('textarea')?.value).toBe('Le 12/03/1959.')
    actions.reportPerson.mockResolvedValueOnce({ ok: false, status: 409 })
    await click(button('Envoyer le signalement'))
    await ticks()
    expect(text(dialog())).toContain('Le dossier n’est plus ouvert aux signalements')
    expect(button('Envoyer le signalement')).toBeUndefined()
  })

  it('10 c: a right lost meanwhile is a failure to retry, not a file 1vest reviews', async () => {
    read.people = people({
      persons: [
        AURELIE,
        { ...HUGUES, can: { provide: false, withdraw: false, edit: true, report: true } },
      ],
    })
    await mount()
    await click(button('Modifier', hugues()))
    await click(button('Signaler une erreur', hugues()))
    await click(all('.iv-radiocard input', dialog() ?? document)[2])
    const area = dialog()?.querySelector('textarea') as HTMLTextAreaElement
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
      set?.call(area, 'Aurélie Montclar lui succède.')
      area.dispatchEvent(new Event('input', { bubbles: true }))
    })
    actions.reportPerson.mockResolvedValueOnce({ ok: false, status: 403 })
    await click(button('Envoyer le signalement'))
    await ticks()
    expect(text(dialog())).toContain('Le signalement n’est pas parti. Réessayez.')
    expect(text(dialog())).not.toContain('1vest l’examine')
    expect(button('Envoyer le signalement')).toBeTruthy()
  })

  it('2: once a piece is given on the request, the card no longer asks it', async () => {
    withReport(
      {
        state: 'piece_requested',
        answeredAt: '2026-12-14T10:00:00Z',
        request: { ...ASKED, given: true },
      },
      { can: { provide: true, withdraw: false, edit: true } },
    )
    await mount()
    expect(text(hugues()?.querySelector('.iv-foldcard__state'))).toBe('Complète')
    expect(hugues()?.querySelector('.iv-personcard__need')).toBeNull()
    expect(all('.iv-note', hugues()).map(text).join(' ')).not.toContain('1vest demande')
    // The bottom line stays until the point is closed (v33 2).
    expect(notes()[0]).toContain('Pièce demandée le 14/12/2026')
  })

  it('2: the sentence names what 1vest asked: the piece checked, a piece naming the function, the one named', async () => {
    withReport({
      state: 'piece_requested',
      answeredAt: '2026-12-14T10:00:00Z',
      info: 'document',
      field: 'id_expires_on',
      request: ASKED,
    })
    await page()
    expect(notes()).toContain(
      '1vest demande une pièce d’identité plus récente de Hugues Montclar pour vérifier la date de fin de validité de sa pièce. La demande est aussi dans le dossier de l’entité.',
    )
    withReport({
      state: 'piece_requested',
      answeredAt: '2026-12-14T10:00:00Z',
      info: 'function',
      field: null,
      request: { ...ASKED, kind: 'board_minutes', subject: 'Procès-verbal de nomination' },
    })
    await page()
    expect(notes()).toContain(
      '1vest demande une pièce qui nomme la fonction de Hugues Montclar. La demande est aussi dans le dossier de l’entité.',
    )
    withReport({
      state: 'piece_requested',
      answeredAt: '2026-12-14T10:00:00Z',
      info: 'other',
      field: null,
      request: { ...ASKED, kind: 'proof_of_address', subject: 'Justificatif de domicile récent' },
    })
    await page()
    expect(notes()).toContain(
      '1vest demande pour Hugues Montclar : « Justificatif de domicile récent ». La demande est aussi dans le dossier de l’entité.',
    )
  })

  it('1: a correction on another piece names it by its title; a function corrected heads the card', async () => {
    withReport(
      {
        state: 'corrected',
        info: 'function',
        field: null,
        answeredAt: '2026-12-14T10:00:00Z',
        correction: {
          field: 'entity_function',
          value: 'Direction générale',
          document: { title: 'Procès-verbal du 30/11/2026', onCard: false },
        },
      },
      { entityFunction: 'Direction générale' },
    )
    await page()
    expect(notes()).toEqual([
      'Corrigé par 1vest le 14/12/2026 Fonction retenue : Direction générale, d’après la pièce « Procès-verbal du 30/11/2026 ». Votre signalement du 13/12/2026 est clos.',
    ])
    expect(text(hugues()?.querySelector('.iv-foldcard__meta'))).toMatch(/^Direction générale/)
  })
})

describe('INV-64 from INV-71’s update, read only (#1176)', () => {
  it('opens each card without « Fournir », « Modifier » nor « Signaler une erreur »', async () => {
    const el = (await PeopleView({
      frame: {
        key: 'entity_h-aubrelle',
        dossier: '/entites/h-aubrelle/dossier',
        back: { href: '/entites/h-aubrelle/mise-a-jour', to: 'update' },
        phases: null,
        at: 0,
        who: null,
        contact: null,
        name: 'Montclar Aubrelle SAS',
        approvedAt: null,
        line: null,
        nextReviewAt: null,
        update: null,
        order: null,
      },
    })) as ReactElement
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    await act(async () => root?.render(el))
    expect(cardOf('Bastien Montclar')).toBeTruthy()
    expect(button('Fournir', cardOf('Bastien Montclar'))).toBeUndefined()
    expect(button('Modifier', host)).toBeUndefined()
    expect(button('Signaler une erreur', host)).toBeUndefined()
    expect(button('Ajouter une personne', host)).toBeUndefined()
    expect(all('button', host.querySelector('.iv-journey__foot') ?? undefined).map(text)).toEqual([
      'Revenir à la mise à jour',
    ])
  })
})
