// INV-63 « Détention et contrôle » as a page, read and used (D1 v269 `Detention`, suite v30 #1072,
// v50 #1145): the graph, its proposals, the links the team declares, its gestures by origin, what
// it set aside, the candidates, the panels and their refusals, the section sent, refused, read.

import { act, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EntityFile, EntityFileSection } from '@/lib/entity-file'
import type { EntityOwnership, OwnLink } from '@/lib/entity-ownership'
import type { Tunnel } from '@/lib/tunnel'

const read = vi.hoisted(() => ({
  tunnel: null as unknown,
  file: null as unknown,
  ownership: null as unknown,
  identity: null as unknown,
}))
const refresh = vi.fn()
const push = vi.fn()
vi.mock('@1vest/portal/server', () => ({
  locale: async () => 'fr',
  callCore: vi.fn(),
  caller: vi.fn(),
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
type Done = { ok: true } | { ok: false; status: number; fields?: Record<string, string> }
const actions = vi.hoisted(() => ({
  addLink: vi.fn(async (_id: string, _body: unknown): Promise<Done> => ({ ok: true })),
  actOnLink: vi.fn(
    async (_id: string, _link: string, _action: string, _body?: unknown): Promise<Done> => ({
      ok: true,
    }),
  ),
  sendOwnership: vi.fn(async (_id: string): Promise<Done> => ({ ok: true })),
  markAnswersSeen: vi.fn(async (_id: string, _keys: string[]) => ({ ok: true })),
  prepareOwnershipProof: vi.fn(async (_id: string, _piece: unknown) => ({
    ok: true as const,
    url: 'https://bucket.test/put',
    key: 'holders/h-corbelie/k',
  })),
  fileOwnershipProof: vi.fn(async (_id: string, _piece: unknown) => ({
    ok: true as const,
    id: 'd-pact',
  })),
  readOwnershipProof: vi.fn(async (_id: string, _doc: string) => ({
    ok: true,
    links: [
      {
        holder: { kind: 'person' as const, firstNames: 'Inès', lastName: 'Montclar' },
        to: 'o-sc',
        nature: 'usufruct' as const,
        percentBp: 1250,
        page: 3,
      },
    ],
  })),
  reportLink: vi.fn(
    async (_id: string, _link: string, _report: unknown): Promise<Done> => ({ ok: true }),
  ),
}))
vi.mock('./actions', () => actions)
// INV-71's update: « Enregistrer » saves the card's change (D1 (suite) v61 4 a).
const update = vi.hoisted(() => ({
  editEntityCard: vi.fn(
    async (_h: string, _card: string, _step: string) =>
      ({ ok: true }) as { ok: true } | { ok: false; gate: string },
  ),
}))
vi.mock('@/app/(espace)/entites/actions', () => update)
vi.mock('@/components/file/piece', async (load) => ({
  ...(await load<typeof import('@/components/file/piece')>()),
  putBytes: vi.fn(async () => true),
}))
vi.mock('../identite/actions', () => ({
  reportError: vi.fn(async () => ({ ok: true })),
  saveAnswers: vi.fn(),
  sendIdentity: vi.fn(),
  filePiece: vi.fn(),
  preparePiece: vi.fn(),
}))
const pieceActions = vi.hoisted(() => ({
  prepareItemPiece: vi.fn(),
  fileItemPiece: vi.fn(),
  readItemAccounts: vi.fn(),
  readItemOwnership: vi.fn(async (_id: string, _item: string) => ({ ok: true })),
}))
vi.mock('../piece-actions', () => pieceActions)
vi.mock('@/lib/tunnel', async (load) => {
  const real = await load<typeof import('@/lib/tunnel')>()
  return {
    ...real,
    readTunnel: async () => read.tunnel,
    readEntityFile: async () => read.file,
  }
})
vi.mock('@/lib/entity-ownership-read', () => ({
  readEntityOwnership: async () => read.ownership,
}))
vi.mock('@/lib/entity-identity-read', () => ({
  readEntityIdentity: async () => read.identity,
}))
vi.mock('@/lib/text', async (load) => {
  const real = await load<typeof import('@/lib/text')>()
  return { ...real, sayer: async () => real.texts('fr') }
})
const { default: Page } = await import('./page')
const { OwnershipView } = await import('./view')
const { elided } = await import('./ownership-step')
const { fill } = await import('@1vest/ui')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const ID = '6f1c0d2e-3a4b-4c5d-8e6f-7a8b9c0d1e2f'
const SAS = 'o-sas'
const SC = 'o-sc'
const HUGUES = 'p-hugues'
const AURELIE = 'p-aurelie'
const BASTIEN = 'p-bastien'
const nb = /[  ]/g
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
const TOTALS = {
  total: 2,
  provided: 2,
  toProvide: 0,
  toProvideMine: 0,
  refused: 0,
  inReview: 0,
  waiverRequested: 0,
}
const section = (over: Partial<EntityFileSection> = {}): EntityFileSection => ({
  key: 'ownership',
  totals: TOTALS,
  items: [],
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
const YOU = { id: 'u-paul', name: 'Paul Estève', you: true }
const CAN = {
  validate: false,
  correct: false,
  discard: false,
  edit: false,
  remove: false,
  correctRefused: false,
}
const CHART = { documentId: 'd-chart', title: 'organigramme-groupe-montclar.pdf', page: 1 }
const TABLE = { documentId: 'd-table', title: 'table-capitalisation-sc-montclar.pdf', page: 1 }
const link = (over: Partial<OwnLink> & Pick<OwnLink, 'id' | 'from' | 'to' | 'type'>): OwnLink => ({
  percentBp: null,
  origin: 'read',
  state: 'declared',
  startsOn: null,
  source: CHART,
  office: null,
  function: null,
  control: null,
  registeredAt: null,
  readAt: '2026-11-24T09:00:00.000Z',
  addedAt: null,
  declared: { by: YOU, at: '2026-11-24T10:00:00.000Z', modifiedAt: null },
  validatedAt: null,
  refused: null,
  corrected: null,
  correctedAfterRefusal: null,
  can: CAN,
  ...over,
})
const REGISTER = {
  origin: 'register' as const,
  state: 'register' as const,
  source: null,
  readAt: null,
  declared: null,
  registeredAt: '2026-11-24T08:00:00.000Z',
}
const LINKS = {
  huguesRep: link({
    id: 'l-hug-rep',
    from: HUGUES,
    to: SAS,
    type: 'legal_representative',
    office: 'president',
    ...REGISTER,
  }),
  aurelieRep: link({
    id: 'l-aur-rep',
    from: AURELIE,
    to: SAS,
    type: 'legal_representative',
    office: 'chief_executive',
    ...REGISTER,
  }),
  huguesSc: link({ id: 'l-hug-sc', from: HUGUES, to: SC, type: 'usufruct', percentBp: 6000 }),
  aurelieSc: link({
    id: 'l-aur-sc',
    from: AURELIE,
    to: SC,
    type: 'bare_ownership',
    percentBp: 6000,
  }),
  scSas: link({ id: 'l-sc-sas', from: SC, to: SAS, type: 'owns_capital', percentBp: 8000 }),
  huguesSas: link({
    id: 'l-hug-sas',
    from: HUGUES,
    to: SAS,
    type: 'owns_capital',
    percentBp: 2000,
    origin: 'added',
    source: { ...TABLE, page: null },
    readAt: null,
    addedAt: '2026-11-24T10:00:00.000Z',
    can: { ...CAN, edit: true, remove: true },
  }),
  bastien: link({
    id: 'l-bas-sc',
    from: BASTIEN,
    to: SC,
    type: 'owns_capital',
    percentBp: 4000,
    state: 'proposed',
    declared: null,
    source: TABLE,
    can: { ...CAN, validate: true, correct: true, discard: true },
  }),
}
const NODES: EntityOwnership['nodes'] = [
  {
    id: SAS,
    kind: 'organisation',
    name: 'Corbélie Participations SAS',
    legalForm: 'SAS',
    place: null,
    subscriber: true,
    flags: null,
  },
  {
    id: SC,
    kind: 'organisation',
    name: 'SC Montclar Patrimoine',
    legalForm: 'Société civile',
    place: { city: 'Lyon', country: 'FR' },
    subscriber: false,
    flags: null,
  },
  {
    id: HUGUES,
    kind: 'person',
    name: 'Hugues Montclar',
    firstNames: 'Hugues',
    lastName: 'Montclar',
  },
  {
    id: AURELIE,
    kind: 'person',
    name: 'Aurélie Montclar',
    firstNames: 'Aurélie',
    lastName: 'Montclar',
  },
  {
    id: BASTIEN,
    kind: 'person',
    name: 'Bastien Montclar',
    firstNames: 'Bastien',
    lastName: 'Montclar',
  },
]
/** D1 v269 with v50's words: four links declared, two from the register, one proposal. */
const ownership = (over: Partial<EntityOwnership> = {}): EntityOwnership => ({
  subject: SAS,
  nodes: NODES,
  links: Object.values(LINKS),
  discarded: [],
  removed: [],
  candidates: [
    {
      personId: HUGUES,
      name: 'Hugues Montclar',
      shareBp: 6800,
      capitalBp: 6800,
      votesBp: 0,
      basis: 'capital',
      paths: [['l-hug-sas'], ['l-hug-sc', 'l-sc-sas']],
      linkIds: ['l-hug-sas', 'l-hug-sc', 'l-sc-sas'],
      toValidate: false,
    },
    {
      personId: AURELIE,
      name: 'Aurélie Montclar',
      shareBp: 4800,
      capitalBp: 4800,
      votesBp: 0,
      basis: 'capital',
      paths: [['l-aur-sc', 'l-sc-sas']],
      linkIds: ['l-aur-sc', 'l-sc-sas'],
      toValidate: false,
    },
    {
      personId: BASTIEN,
      name: 'Bastien Montclar',
      shareBp: 3200,
      capitalBp: 3200,
      votesBp: 0,
      basis: 'capital',
      paths: [['l-bas-sc', 'l-sc-sas']],
      linkIds: ['l-bas-sc', 'l-sc-sas'],
      toValidate: true,
    },
  ],
  incomplete: [],
  proposals: ['l-bas-sc'],
  toCorrect: [],
  linksOwed: [],
  declared: 4,
  unlinked: [{ id: 'p-paul', name: 'Paul Estève', userId: 'u-paul' }],
  documents: [
    { id: 'd-chart', title: 'organigramme-groupe-montclar.pdf' },
    { id: 'd-table', title: 'table-capitalisation-sc-montclar.pdf' },
  ],
  canFill: true,
  open: true,
  ...over,
})
const identity = (reported: Record<string, string> = {}) => ({
  registry: { reported, outcomes: {} },
  can: { fill: true, report: true },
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
    items: { choosing: false, entities: [], toReplace: 0, toProvide: 0 } as never,
  },
  contact: { name: 'Grégoire Aubertin-Lesueur', email: 'g@exemple.fr', phone: '01 00 00 00 17' },
})

let root: Root | undefined
beforeEach(() => {
  read.tunnel = tunnel()
  read.file = file()
  read.ownership = ownership()
  read.identity = identity()
  for (const f of Object.values(actions)) f.mockClear()
  update.editEntityCard.mockClear()
  push.mockClear()
  window.location.hash = ''
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  refresh.mockReset()
  push.mockReset()
  document.body.innerHTML = ''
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
// Each text node is a word group: blocks read apart, as a screen reader says them.
const text = (node: Element | null | undefined) => {
  if (!node) return ''
  const walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT)
  const parts: string[] = []
  for (let n = walk.nextNode(); n; n = walk.nextNode()) parts.push(n.textContent ?? '')
  return parts
    .join(' ')
    .replace(nb, ' ')
    .replace(/\s+/g, ' ')
    .replace(/ ([,.)])/g, '$1')
    .trim()
}
const all = (sel: string, from: ParentNode = document) => [...from.querySelectorAll(sel)]
const button = (label: string, from: ParentNode = document) =>
  all('button', from).find((b) => text(b) === label || b.getAttribute('aria-label') === label) as
    | HTMLButtonElement
    | undefined
const click = async (el: Element | null | undefined) => {
  expect(el).toBeTruthy()
  await act(async () => (el as HTMLElement).click())
}
const field = (label: string) => {
  const l = all('label').find((x) => text(x).startsWith(label))
  return document.getElementById(l?.getAttribute('for') ?? '') as HTMLInputElement | null
}
const type = async (input: HTMLInputElement | HTMLTextAreaElement | null, value: string) => {
  expect(input).toBeTruthy()
  const proto = Object.getPrototypeOf(input) as object
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  await act(async () => {
    setter?.call(input, value)
    input?.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const bar = () => text(document.querySelector('.iv-actionbar__count'))
const next = () => document.querySelector('.iv-journey__next') as HTMLElement | null
const node = (name: string) =>
  all('.iv-graph__canvas .iv-node').find((n) => text(n.querySelector('.iv-node__name')) === name)
const box = (title: string) =>
  all('.iv-box').find((b) => text(b.querySelector('.iv-box__title')).startsWith(title))
const panel = () => document.querySelector('[role="dialog"]') as HTMLElement | null

describe('INV-63, the documents and their reading (v30 1, 2)', () => {
  const CHART = {
    id: 'i-chart',
    kind: 'ownership_chart',
    status: 'requested',
    on: 'file',
    can: { provide: true, replace: false },
  }
  const TABLE = { ...CHART, id: 'i-table', kind: 'share_register' }
  const received = (item: typeof CHART) =>
    ({ ...item, status: 'received', can: { provide: false, replace: true } }) as never

  it('no document yet: what is expected, two open drop zones, the bar names them (v30 1)', async () => {
    read.file = file({
      sections: [
        section({
          items: [CHART, TABLE] as never,
          totals: { ...TOTALS, provided: 0, toProvide: 2 },
          sendRefusal: 'items_missing',
        }),
      ],
    })
    read.ownership = ownership({
      links: [LINKS.huguesRep, LINKS.aurelieRep],
      proposals: [],
      documents: [],
      candidates: [],
      readings: [],
    })
    await mount()
    expect(text(document.querySelector('.iv-t-subhead'))).toBe(
      'Le graphe part des dirigeants trouvés au registre. Déposez l’organigramme du groupe et la table de capitalisation : nous y lisons les liens, et vous les validez.',
    )
    expect(all('.iv-drop').map((z) => text(z.querySelector('.iv-drop__title')))).toEqual([
      'Glissez ici l’organigramme',
      'Glissez ici la table de capitalisation',
    ])
    expect(text(all('.iv-drop')[0])).toContain(
      'Le schéma du groupe, jusqu’aux personnes physiques. PDF, JPEG ou PNG, 20 Mo au plus',
    )
    // The table, several pages: no photo with the phone.
    expect(text(all('.iv-drop')[1])).not.toContain('téléphone')
    expect(button('Fournir')).toBeUndefined()
    expect(bar()).toBe('Encore 2 documents : organigramme, table de capitalisation')
  })

  it('a piece not read yet is read on the page, the next waits; the status line meanwhile (v30 2 a)', async () => {
    let done: (v: { ok: boolean }) => void = () => {}
    pieceActions.readItemOwnership.mockImplementationOnce(
      () => new Promise<{ ok: boolean }>((resolve) => (done = resolve)),
    )
    read.file = file({ sections: [section({ items: [received(CHART), received(TABLE)] })] })
    read.ownership = ownership({
      readings: [
        {
          itemId: 'i-chart',
          kind: 'ownership_chart',
          documentId: 'd-chart',
          name: 'organigramme-groupe-montclar.pdf',
          at: null,
          found: null,
        },
        {
          itemId: 'i-table',
          kind: 'share_register',
          documentId: 'd-table',
          name: 'table-capitalisation-sc-montclar.pdf',
          at: null,
          found: null,
        },
      ],
    })
    await mount()
    expect(pieceActions.readItemOwnership).toHaveBeenCalledTimes(1)
    expect(pieceActions.readItemOwnership).toHaveBeenCalledWith(ID, 'i-chart')
    const [chart, table] = all('.iv-req')
    expect(text(chart)).toContain('organigramme-groupe-montclar.pdf')
    expect(text(chart)).toContain('Lecture du document…')
    expect(text(table)).toContain('en attente de lecture')
    // Waiting is not failing: no banner.
    expect(all('.inv-ed-read')).toHaveLength(0)
    expect(text(document.querySelector('.iv-graph__status'))).toBe(
      'Lecture des documents : les liens trouvés apparaîtront en pointillés, à valider.',
    )
    await act(async () => done({ ok: true }))
    expect(refresh).toHaveBeenCalled()
    // Then the next, once.
    expect(pieceActions.readItemOwnership).toHaveBeenLastCalledWith(ID, 'i-table')
  })

  it('a reading core refuses is shown as not read, never waiting for good (v30 2 c)', async () => {
    pieceActions.readItemOwnership.mockImplementationOnce(async () => ({ ok: false }))
    read.file = file({ sections: [section({ items: [received(CHART)] })] })
    read.ownership = ownership({
      readings: [
        {
          itemId: 'i-chart',
          kind: 'ownership_chart',
          documentId: 'd-chart',
          name: 'organigramme-groupe-montclar.pdf',
          at: null,
          found: null,
        },
      ],
    })
    await mount()
    await act(async () => {})
    expect(pieceActions.readItemOwnership).toHaveBeenCalledTimes(1)
    expect(text(all('.iv-req')[0])).not.toContain('en attente de lecture')
    const [failed] = all('.inv-ed-read')
    expect(failed?.classList.contains('iv-banner--warning')).toBe(true)
    expect(text(failed)).toContain('Ce document n’a pas pu être lu')
    expect(document.querySelector('.iv-graph__status')).toBeNull()
  })

  it('a reader never reads one: the line waits, nothing is called (v30 17)', async () => {
    read.file = file({ canFill: false, sections: [section({ items: [received(CHART)] })] })
    read.ownership = ownership({
      canFill: false,
      readings: [
        {
          itemId: 'i-chart',
          kind: 'ownership_chart',
          documentId: 'd-chart',
          name: 'organigramme-groupe-montclar.pdf',
          at: null,
          found: null,
        },
      ],
    })
    await mount()
    expect(pieceActions.readItemOwnership).not.toHaveBeenCalled()
    expect(document.querySelector('.iv-graph__status')).toBeNull()
  })

  it('no link found, or not read: the line says so, a banner says what to do (v30 2 b, 2 c)', async () => {
    read.file = file({ sections: [section({ items: [received(CHART), received(TABLE)] })] })
    read.ownership = ownership({
      documents: [{ id: 'd-chart', title: 'organigramme-groupe-montclar.pdf' }],
      readings: [
        {
          itemId: 'i-chart',
          kind: 'ownership_chart',
          documentId: 'd-chart',
          name: 'organigramme-groupe-montclar.pdf',
          at: '2026-12-13T09:00:00.000Z',
          found: 0,
        },
        {
          itemId: 'i-table',
          kind: 'share_register',
          documentId: 'd-table',
          name: 'table-capitalisation-scan.jpg',
          at: '2026-12-13T09:00:00.000Z',
          found: null,
        },
      ],
    })
    await mount()
    expect(pieceActions.readItemOwnership).not.toHaveBeenCalled()
    expect(text(all('.iv-req')[0])).toContain('lu le 13/12/2026 · aucun lien trouvé')
    const [none, failed] = all('.inv-ed-read')
    expect(none?.classList.contains('iv-banner--warning')).toBe(false)
    expect(text(none)).toBe(
      'Aucun lien trouvé dans ce document Nous n’avons lu aucun lien de détention dans organigramme-groupe-montclar.pdf. Vérifiez que c’est bien l’organigramme du groupe et remplacez-le, ou ajoutez les liens à la main. Remplacer le document Ajouter un lien à la main',
    )
    expect(failed?.classList.contains('iv-banner--warning')).toBe(true)
    expect(text(failed)).toBe(
      'Ce document n’a pas pu être lu table-capitalisation-scan.jpg est bien reçu, mais nous n’avons pas pu le lire. Remplacez-le par une version plus nette, ou ajoutez les liens à la main en le citant comme preuve. Remplacer le document Ajouter un lien à la main',
    )
    // « Remplacer le document » opens its line's zone; « Ajouter un lien à la main », the panel,
    // this document chosen as the proof.
    await click(button('Remplacer le document', none as Element))
    expect(window.location.hash).toBe('#piece-i-chart')
    await click(button('Ajouter un lien à la main', none as Element))
    const native = document.getElementById('ed-f-doc')?.parentElement?.querySelector('select')
    expect(native?.value).toBe('d-chart')
  })
})

describe('INV-63, the graph and its proposals (v269, v30 6, v50 16 a)', () => {
  it('draws the graph from the officers and the documents, the proposal dashed', async () => {
    const body = await page()
    expect(text(body.querySelector('h1'))).toBe('Détention et contrôle')
    expect(text(body.querySelector('.iv-t-subhead'))).toBe(
      'Le graphe part des dirigeants trouvés au registre. Vos documents ont été lus : chaque lien proposé est à valider, à corriger ou à écarter.',
    )
    expect(text(node('Hugues Montclar')?.querySelector('.iv-node__flag'))).toBe(
      'Parmi les candidats, 68 %',
    )
    // The chain of the first candidate is lit; the proposal's node is chosen (v269).
    expect(node('Hugues Montclar')?.className).toContain('iv-node--ubo')
    expect(node('Bastien Montclar')?.className).toContain('iv-node--proposed')
    expect(node('Bastien Montclar')?.getAttribute('aria-pressed')).toBe('true')
    expect(text(node('SC Montclar Patrimoine')?.querySelector('.iv-node__flag'))).toBe(
      'Lyon, France',
    )
    const labels = all('.iv-edge-label', body).map(text)
    expect(labels).toContain('Usufruit 60 %')
    expect(labels).toContain('Nue-propriété 60 %')
    expect(labels).toContain('Capital 80 %')
    expect(labels).toContain('Représentant légal')
    const proposed = all('.iv-edge-label--proposed', body).map(text)
    expect(proposed).toEqual(['Pleine propriété 40 %'])
    expect(text(body.querySelector('.iv-graph__legend'))).toBe(
      'Déclaré ou validé Proposé, à valider Candidat bénéficiaire effectif et sa chaîne Le détenteur est au-dessus de ce qu’il détient.',
    )
  })

  it('lists the proposal with its source and gestures, the links with their origin', async () => {
    await page()
    const p = box('Propositions à valider (1)')
    expect(text(p)).toBe(
      'Propositions à valider (1) IA Bastien Montclar Pleine propriété de 40 % de SC Montclar Patrimoine. Lu sur : table-capitalisation-sc-montclar.pdf, page 1. Valider Corriger Écarter',
    )
    const links = box('Liens du graphe (6)')
    const rows = all('dd', links).map(text)
    expect(rows).toContain(
      'Présidence, représentant légal de Corbélie Participations SAS. Registre Repris du registre le 24/11/2026',
    )
    expect(rows).toContain(
      'Usufruit de 60 % de SC Montclar Patrimoine. Déclaré Lu sur organigramme-groupe-montclar.pdf, page 1 ; déclaré par vous le 24/11/2026',
    )
    expect(rows).toContain(
      '20 % du capital de Corbélie Participations SAS. Déclaré Ajouté par vous le 24/11/2026, d’après table-capitalisation-sc-montclar.pdf',
    )
    expect(all('button', links)).toHaveLength(0)
    expect(text(links)).toContain(
      'Les liens que vous validez ou ajoutez sont déclarés à 1vest, qui les vérifie à la revue.',
    )
  })

  it('computes the candidates in words, the proposal « À valider » (v269)', async () => {
    await page()
    const rows = all('#ed-cand .iv-listitem').map(text)
    expect(rows).toEqual([
      'Hugues Montclar 20 % en direct, plus l’usufruit de 60 % de SC Montclar Patrimoine, qui détient 80 % : 20 % + 48 % 68 %',
      'Aurélie Montclar Nue-propriété de 60 % de SC Montclar Patrimoine, qui détient 80 %. Parts démembrées 48 %',
      'Bastien Montclar Pleine propriété de 40 % de SC Montclar Patrimoine, qui détient 80 %. Compté quand le lien proposé sera validé À valider 32 %',
    ])
    expect(text(document.querySelector('#ed-cand'))).toContain(
      'Parts démembrées : l’usufruitier et le nu-propriétaire sont tous deux candidats',
    )
  })

  it('locks the send while a proposal waits, and names it (v30 6)', async () => {
    await mount()
    expect(bar()).toContain('Encore 1 lien à valider')
    expect(text(document.querySelector('.iv-journey__foot'))).toContain(
      'Suivant : Bastien Montclar',
    )
    expect(next()?.getAttribute('aria-disabled')).toBe('true')
  })

  it('validates a proposal by its button, then reads the page again', async () => {
    await mount()
    await click(button('Valider', box('Propositions à valider (1)')))
    expect(actions.actOnLink).toHaveBeenCalledWith(ID, 'l-bas-sc', 'validate')
    expect(refresh).toHaveBeenCalled()
  })

  it('discards a proposal with a reason, then offers to undo it (v30 5)', async () => {
    await mount()
    await click(button('Écarter', box('Propositions à valider (1)')))
    const dialog = document.querySelector('[role="alertdialog"]')
    expect(text(dialog)).toContain(
      'Bastien Montclar, pleine propriété de 40 % de SC Montclar Patrimoine. Il sort du graphe et du calcul des candidats',
    )
    await type(field('Pourquoi ?') as unknown as HTMLTextAreaElement, 'Parts cédées en 2025')
    await click(button('Écarter', dialog as Element))
    expect(actions.actOnLink).toHaveBeenCalledWith(ID, 'l-bas-sc', 'discard', {
      reason: 'Parts cédées en 2025',
    })
    expect(text(document.querySelector('.iv-toast'))).toContain('Lien écarté.')
    await click(button('Annuler', document.querySelector('.iv-toast') as Element))
    expect(actions.actOnLink).toHaveBeenLastCalledWith(ID, 'l-bas-sc', 'restore')
  })

  it('keeps what was discarded, restorable (v30 5)', async () => {
    read.ownership = ownership({
      links: Object.values(LINKS).filter((l) => l.id !== 'l-bas-sc'),
      proposals: [],
      discarded: [
        {
          id: 'l-bas-sc',
          from: BASTIEN,
          to: SC,
          fromName: 'Bastien Montclar',
          toName: 'SC Montclar Patrimoine',
          type: 'owns_capital',
          percentBp: 4000,
          origin: 'read',
          source: TABLE,
          readAt: '2026-11-24T09:00:00.000Z',
          addedAt: null,
          addedBy: null,
          by: YOU,
          at: '2026-12-13T09:00:00.000Z',
          reason: 'Parts cédées en 2025',
          can: { restore: true },
        },
      ],
    })
    await mount()
    expect(text(box('Propositions à valider'))).toContain('Toutes les propositions sont traitées.')
    const aside = all('.iv-box').find((b) => text(b).startsWith('Liens écartés (1)'))
    expect(text(aside)).toContain(
      'Pleine propriété de 40 % de SC Montclar Patrimoine. Proposé par la lecture. Écarté par vous le 13/12/2026 : « Parts cédées en 2025 »',
    )
    await click(button('Rétablir la proposition', aside))
    expect(actions.actOnLink).toHaveBeenCalledWith(ID, 'l-bas-sc', 'restore')
  })
})

describe('INV-63, a node chosen: its links and their gestures by origin (v50 11)', () => {
  it('opens the node’s box: the register reported, the added link edited or removed', async () => {
    await mount()
    await click(node('Hugues Montclar'))
    const b = box('Hugues Montclar')
    expect(b?.className).toContain('is-chosen')
    const lines = all('.inv-ed-line', b)
    expect(text(lines[0])).toBe(
      'Présidence, représentant légal de Corbélie Participations SAS. Registre Repris du registre le 24/11/2026 Signaler une erreur',
    )
    // A link read from a document that core says not reportable has no gesture.
    expect(all('button', lines[1])).toHaveLength(0)
    expect(text(lines[2])).toContain('Modifier Retirer')
    // A read link is reported, never changed (v50 11 d): the note names both origins.
    expect(text(b)).toContain(
      '« Modifier » et « Retirer » seulement sur un lien que vous avez ajouté. Un lien du registre ou lu sur un document se signale : 1vest vérifie.',
    )
  })

  // D1 (suite) v50 `DetentionLiensEquipe` 11 d and 11 d' (#1217).
  const reportable = () => {
    read.ownership = ownership({
      links: Object.values(LINKS).map((l) =>
        l.id === 'l-hug-sc' ? { ...l, can: { ...CAN, report: true } } : l,
      ),
    })
  }

  it('reports a read link: the link and its source named, what is inexact, what is exact', async () => {
    reportable()
    await mount()
    await click(node('Hugues Montclar'))
    const line = all('.inv-ed-line', box('Hugues Montclar'))[1]
    await click(button('Signaler une erreur', line))
    const dialog = panel()
    expect(text(dialog?.querySelector('h2'))).toBe('Signaler une erreur sur ce lien')
    expect(text(dialog)).toContain(
      'Hugues Montclar, usufruit de 60 % de SC Montclar Patrimoine. Lu sur organigramme-groupe-montclar.pdf, page 1, et déclaré par vous. Dites-nous ce qui est inexact : 1vest vérifie et, si besoin, vous demande un document.',
    )
    expect(
      all('input[type="radio"]', dialog ?? undefined).map((r) => text(r.closest('label'))),
    ).toEqual([
      'La personne ou l’entité',
      'La nature du lien',
      'Le pourcentage',
      'Ce lien n’existe pas',
    ])
    expect(text(dialog)).toContain('Un justificatif (facultatif)')
    // Said on « Envoyer le signalement », never before; nothing goes.
    await click(button('Envoyer le signalement'))
    expect(text(panel())).toContain('Choisissez ce qui est inexact.')
    expect(text(panel())).toContain('Dites ce qui est exact.')
    expect(actions.reportLink).not.toHaveBeenCalled()
    const percentCard = all('input[type="radio"]', panel() ?? undefined)[2] as HTMLInputElement
    await click(percentCard)
    // The choice made, the text still owed: nothing goes either.
    await click(button('Envoyer le signalement'))
    expect(text(panel())).not.toContain('Choisissez ce qui est inexact.')
    expect(text(panel())).toContain('Dites ce qui est exact.')
    expect(actions.reportLink).not.toHaveBeenCalled()
    await type(field('Ce qui est exact') as never, 'L’usufruit porte sur 55 % des parts.')
    await click(button('Envoyer le signalement'))
    expect(actions.reportLink).toHaveBeenCalledWith(ID, 'l-hug-sc', {
      inexact: 'percent',
      text: 'L’usufruit porte sur 55 % des parts.',
    })
    expect(panel()).toBeNull()
    expect(text(document.querySelector('.iv-toast'))).toContain('Signalement envoyé à 1vest.')
    expect(refresh).toHaveBeenCalled()
  })

  it('names 1vest’s validation for a read link it validated', async () => {
    read.ownership = ownership({
      links: Object.values(LINKS).map((l) =>
        l.id === 'l-hug-sc'
          ? {
              ...l,
              state: 'validated' as const,
              validatedAt: '2026-11-30T09:00:00.000Z',
              can: { ...CAN, report: true },
            }
          : l,
      ),
    })
    await mount()
    await click(node('Hugues Montclar'))
    await click(button('Signaler une erreur', all('.inv-ed-line', box('Hugues Montclar'))[1]))
    expect(text(panel())).toContain(
      'Lu sur organigramme-groupe-montclar.pdf, page 1, et validé par 1vest le 30/11/2026.',
    )
  })

  it('says a link that changed meanwhile, with no send to retry', async () => {
    reportable()
    actions.reportLink.mockResolvedValueOnce({
      ok: false,
      status: 400,
      fields: { linkId: 'reported' },
    })
    await mount()
    await click(node('Hugues Montclar'))
    await click(button('Signaler une erreur', all('.inv-ed-line', box('Hugues Montclar'))[1]))
    await click(all('input[type="radio"]', panel() ?? undefined)[3])
    await type(field('Ce qui est exact') as never, 'Hugues Montclar ne détient rien dans la SC.')
    await click(button('Envoyer le signalement'))
    expect(text(panel())).toContain('Ce lien ne se signale plus ici')
    expect(button('Envoyer le signalement')).toBeUndefined()
  })

  it("reads a read link reported: the badge and who sent it, no gesture (11 d')", async () => {
    read.ownership = ownership({
      links: Object.values(LINKS).map((l) =>
        l.id === 'l-hug-sc'
          ? {
              ...l,
              reported: {
                at: '2026-12-14T09:00:00.000Z',
                by: YOU,
                documentTitle: 'acte-de-cession.pdf',
              },
              can: CAN,
            }
          : l,
      ),
    })
    await mount()
    await click(node('Hugues Montclar'))
    const line = all('.inv-ed-line', box('Hugues Montclar'))[1]
    expect(text(line)).toBe(
      'Usufruit de 60 % de SC Montclar Patrimoine. Erreur signalée Signalée par vous le 14/12/2026, avec acte-de-cession.pdf ; le lien compte tel quel jusqu’à la réponse de 1vest',
    )
    expect(all('button', line)).toHaveLength(0)
  })

  it('reports the register’s officers in INV-62’s dialog, « Dirigeants » chosen', async () => {
    await mount()
    await click(node('Hugues Montclar'))
    await click(button('Signaler une erreur', box('Hugues Montclar')))
    const dialog = panel()
    expect(dialog).toBeTruthy()
    const checked = dialog?.querySelector('input[type="radio"]:checked') as HTMLInputElement
    expect(checked?.value).toBe('officers')
  })

  it('shows a register already reported without its gesture', async () => {
    read.identity = identity({ officers: '2026-12-14T09:00:00.000Z' })
    await mount()
    await click(node('Hugues Montclar'))
    const first = all('.inv-ed-line', box('Hugues Montclar'))[0]
    expect(text(first)).toBe(
      'Présidence, représentant légal de Corbélie Participations SAS. Erreur signalée Signalée le 14/12/2026 ; le lien compte tel quel jusqu’à la réponse de 1vest',
    )
  })

  it('removes an added link after its confirmation, then offers to undo it (v50 11 b)', async () => {
    await mount()
    await click(node('Hugues Montclar'))
    await click(button('Retirer', box('Hugues Montclar')))
    const dialog = document.querySelector('[role="alertdialog"]')
    expect(text(dialog)).toContain(
      'Hugues Montclar, 20 % du capital de Corbélie Participations SAS, ajouté par vous le 24/11/2026.',
    )
    expect(text(dialog)).not.toContain('son nœud quitte aussi le graphe')
    await click(button('Retirer le lien', dialog as Element))
    expect(actions.actOnLink).toHaveBeenCalledWith(ID, 'l-hug-sas', 'remove')
    expect(text(document.querySelector('.iv-toast'))).toContain('Lien retiré.')
  })

  it('edits an added link in the panel, pre-filled as typed (v50 11 a)', async () => {
    await mount()
    await click(node('Hugues Montclar'))
    await click(button('Modifier', box('Hugues Montclar')))
    expect(text(panel()?.querySelector('h2'))).toBe('Modifier le lien')
    expect(field('Prénoms')?.value).toBe('Hugues')
    expect(field('Pourcentage')?.value).toBe('20')
    expect(button('Une personne', panel() as Element)).toBeUndefined()
    await type(field('Pourcentage'), '25')
    await click(button('Enregistrer le lien', panel() as Element))
    expect(actions.actOnLink).toHaveBeenCalledWith(
      ID,
      'l-hug-sas',
      'edit',
      expect.objectContaining({
        kind: 'person',
        firstNames: 'Hugues',
        lastName: 'Montclar',
        to: SAS,
        type: 'owns_capital',
        percentBp: 2500,
        sourceDocumentId: 'd-table',
      }),
    )
    expect(text(document.querySelector('.iv-toast'))).toContain('Lien modifié.')
  })
})

describe('INV-63, adding by hand (v269 `DetentionAjout`, v30 8 to 10)', () => {
  it('« Ajouter un document » last of the list: sent, read, its fields filled (v30 3)', async () => {
    await mount()
    await click(button('Ajouter une personne ou une entité'))
    const native = document.getElementById('ed-f-doc')?.parentElement?.querySelector('select')
    expect([...(native?.options ?? [])].map((o) => o.text).slice(-1)).toEqual([
      'Ajouter un document',
    ])
    const input = panel()?.querySelector('input[type="file"]') as HTMLInputElement
    const pdf = new File(['%PDF-1.7'], 'pacte-associes-sc-montclar.pdf', {
      type: 'application/pdf',
    })
    Object.defineProperty(input, 'files', { value: [pdf], configurable: true })
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(actions.fileOwnershipProof).toHaveBeenCalledWith(ID, {
      key: 'holders/h-corbelie/k',
      mimeType: 'application/pdf',
      name: 'pacte-associes-sc-montclar.pdf',
    })
    expect(actions.readOwnershipProof).toHaveBeenCalledWith(ID, 'd-pact')
    // The document chosen, the fields it read filled, each « Lu sur le document ».
    const after = document.getElementById('ed-f-doc')?.parentElement?.querySelector('select')
    expect(after?.value).toBe('d-pact')
    expect(field('Prénoms')?.value).toBe('Inès')
    expect(field('Nom')?.value).toBe('Montclar')
    expect(field('Pourcentage')?.value).toBe('12,5')
    expect(field('Page')?.value).toBe('3')
    expect(
      all('.iv-mark', panel() as Element).filter((m) => text(m) === 'Lu sur le document').length,
    ).toBeGreaterThanOrEqual(5)
    // A field changed loses its mark.
    const before = all('.iv-mark', panel() as Element).length
    await type(field('Prénoms'), 'Inès Marie')
    expect(all('.iv-mark', panel() as Element)).toHaveLength(before - 1)
  })

  it('a document that cannot be sent says so under the list, nothing filled (v30 3)', async () => {
    actions.prepareOwnershipProof.mockResolvedValueOnce({ ok: false } as never)
    await mount()
    await click(button('Ajouter une personne ou une entité'))
    const input = panel()?.querySelector('input[type="file"]') as HTMLInputElement
    Object.defineProperty(input, 'files', {
      value: [new File(['x'], 'scan.png', { type: 'image/png' })],
      configurable: true,
    })
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(text(panel())).toContain(
      'Le document n’a pas pu être envoyé. PDF, JPEG ou PNG, 20 Mo au plus : choisissez un autre fichier.',
    )
    expect(field('Prénoms')?.value).toBe('')
  })

  it('says core’s refusal under its field, on « Ajouter au graphe » (v30 9)', async () => {
    actions.addLink.mockResolvedValueOnce({
      ok: false,
      status: 400,
      fields: { percentBp: 'over_total' },
    })
    await mount()
    await click(button('Ajouter une personne ou une entité'))
    const p = panel() as HTMLElement
    expect(text(p.querySelector('h2'))).toBe('Ajouter une personne ou une entité')
    await type(field('Prénoms'), 'Clémence')
    await type(field('Nom'), 'Montclar')
    await act(async () => {
      const select = document.getElementById('ed-f-to') as HTMLElement | null
      expect(select).toBeTruthy()
    })
    await type(field('Pourcentage'), '60')
    // The proof, its nature and the held entity, through the kit's own lists.
    const pick = async (id: string, value: string) => {
      // The kit's list keeps a hidden select beside its combobox, set as the kit sets it.
      const native = document.getElementById(id)?.parentElement?.querySelector('select')
      expect(native).toBeTruthy()
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(
          native,
          value,
        )
        native?.dispatchEvent(new Event('change', { bubbles: true }))
      })
    }
    await pick('ed-f-doc', 'd-table')
    await pick('ed-f-to', SC)
    await pick('ed-f-type', 'owns_capital')
    await click(button('Ajouter au graphe', p))
    expect(actions.addLink).toHaveBeenCalled()
    expect(text(p)).toContain(
      'Avec ce lien, le capital de SC Montclar Patrimoine dépasserait 100 % (160 %, liens validés et proposés compris). Vérifiez le pourcentage.',
    )
  })

  it('asks for the proof first when the section has documents', async () => {
    await mount()
    await click(button('Ajouter une personne ou une entité'))
    await click(button('Ajouter au graphe', panel() as Element))
    expect(actions.addLink).not.toHaveBeenCalled()
    expect(text(panel())).toContain('Choisissez le document qui le prouve.')
  })
})

describe('INV-63, the section sent, refused, read (v50 16, v30 17)', () => {
  it('reads sent for review: the badge, the banner with « Modifier », no gesture', async () => {
    read.file = file({
      sections: [section({ state: 'in_review', sentAt: '2026-12-15T09:00:00.000Z' })],
    })
    read.ownership = ownership({
      links: Object.values(LINKS).filter((l) => l.id !== 'l-bas-sc'),
      proposals: [],
    })
    await mount()
    expect(text(document.querySelector('.iv-journey__head .iv-badge'))).toBe('En cours de revue')
    expect(text(document.querySelector('.iv-banner'))).toContain(
      'Section envoyée pour revue le 15/12/2026 1vest vérifie les 4 liens que vous avez déclarés',
    )
    expect(button('Ajouter une personne ou une entité')).toBeUndefined()
    expect(bar()).toBe('Envoyée pour revue le 15/12/2026')
    await click(button('Modifier', document.querySelector('.iv-banner') as Element))
    expect(button('Ajouter une personne ou une entité')).toBeTruthy()
  })

  it('reads a refused link: the banner, the box with the reason, « Corriger » (v50 16 c)', async () => {
    const refused = link({
      ...LINKS.huguesSas,
      state: 'to_correct',
      refused: { at: '2026-12-16T09:00:00.000Z', reason: 'La table à jour donne 15 %.' },
      can: { ...CAN, remove: true, correctRefused: true },
    })
    // BO-42 refuses while the file is with compliance: the team corrects it there.
    read.file = file({
      status: 'in_review',
      sections: [section({ state: 'in_review', sentAt: '2026-12-15T09:00:00.000Z' })],
    })
    read.ownership = ownership({
      links: [
        ...Object.values(LINKS).filter((l) => l.id !== 'l-hug-sas' && l.id !== 'l-bas-sc'),
        refused,
      ],
      proposals: [],
      toCorrect: ['l-hug-sas'],
      open: false,
    })
    await mount()
    expect(text(document.querySelector('.iv-journey__head .iv-badge'))).toBe('À corriger')
    // With compliance, no addition: only the refused link's own gestures.
    expect(button('Ajouter une personne ou une entité')).toBeUndefined()
    expect(bar()).toBe('1 lien à corriger : Hugues Montclar')
    const banner = document.querySelector('.iv-banner--error')
    expect(text(banner)).toContain(
      '1vest a refusé le lien de Hugues Montclar. Le motif est sur le lien.',
    )
    await click(button('Voir le lien', banner as Element))
    const b = box('Hugues Montclar')
    expect(text(b)).toContain('À corriger Refusé par 1vest le 16/12/2026')
    expect(button('Retirer', b)).toBeTruthy()
    expect(text(b)).toContain('Motif de 1vest La table à jour donne 15 %.')
    await click(button('Corriger', b))
    expect(text(panel()?.querySelector('h2'))).toBe('Corriger le lien')
    expect(text(panel())).toContain('La table à jour donne 15 %.')
    await type(field('Pourcentage'), '15')
    await click(button('Déclarer le lien corrigé', panel() as Element))
    expect(actions.actOnLink).toHaveBeenCalledWith(
      ID,
      'l-hug-sas',
      'correct_refused',
      expect.objectContaining({ percentBp: 1500 }),
    )
  })

  it('corrected with compliance: « En préparation », « Renvoyer pour revue » (v50 16 c)', async () => {
    const fixed = link({
      ...LINKS.huguesSas,
      correctedAfterRefusal: {
        by: YOU,
        at: '2026-12-16T10:00:00.000Z',
        refusedAt: '2026-12-16T09:00:00.000Z',
      },
    })
    read.file = file({
      status: 'in_review',
      sections: [
        section({
          state: 'in_review',
          sentAt: '2026-12-15T09:00:00.000Z',
          canSend: true,
          sendRefusal: null,
        }),
      ],
    })
    read.ownership = ownership({
      links: [
        ...Object.values(LINKS).filter((l) => l.id !== 'l-hug-sas' && l.id !== 'l-bas-sc'),
        fixed,
      ],
      proposals: [],
      open: false,
    })
    await mount()
    expect(text(document.querySelector('.iv-journey__head .iv-badge'))).toBe('En préparation')
    expect(document.querySelector('.iv-journey__head .iv-badge--warning')).not.toBeNull()
    expect(document.querySelector('.iv-banner--info')).toBeNull()
    expect(bar()).toBe('Lien corrigé : la section est à renvoyer')
    expect(text(next())).toBe('Renvoyer pour revue')
    await click(next())
    expect(actions.sendOwnership).toHaveBeenCalledWith(ID)
  })

  it('removed with compliance: no « Annuler », then « Renvoyer pour revue » (v50 16 c)', async () => {
    const refused = link({
      ...LINKS.huguesSas,
      state: 'to_correct',
      refused: { at: '2026-12-16T09:00:00.000Z', reason: 'La table à jour donne 15 %.' },
      can: { ...CAN, remove: true, correctRefused: true },
    })
    read.file = file({
      status: 'in_review',
      sections: [section({ state: 'in_review', sentAt: '2026-12-15T09:00:00.000Z' })],
    })
    read.ownership = ownership({
      links: [
        ...Object.values(LINKS).filter((l) => l.id !== 'l-hug-sas' && l.id !== 'l-bas-sc'),
        refused,
      ],
      proposals: [],
      toCorrect: ['l-hug-sas'],
      open: false,
    })
    await mount()
    await click(button('Voir le lien', document.querySelector('.iv-banner--error') as Element))
    await click(button('Retirer', box('Hugues Montclar')))
    await click(
      button('Retirer le lien', document.querySelector('[role="alertdialog"]') as Element),
    )
    expect(actions.actOnLink).toHaveBeenCalledWith(ID, 'l-hug-sas', 'remove')
    expect(text(document.querySelector('.iv-toast'))).toContain('Lien retiré')
    expect(button('Annuler', document.querySelector('.iv-toast') as Element)).toBeUndefined()
  })

  it('sent then changed with compliance: « Renvoyer pour revue », core saying it sendable', async () => {
    read.file = file({
      status: 'in_review',
      sections: [
        section({
          state: 'in_review',
          sentAt: '2026-12-15T09:00:00.000Z',
          canSend: true,
          sendRefusal: null,
        }),
      ],
    })
    read.ownership = ownership({
      links: Object.values(LINKS).filter((l) => l.id !== 'l-hug-sas' && l.id !== 'l-bas-sc'),
      proposals: [],
      open: false,
    })
    await mount()
    expect(text(document.querySelector('.iv-journey__head .iv-badge'))).toBe('En préparation')
    await click(next())
    expect(actions.sendOwnership).toHaveBeenCalledWith(ID)
  })

  it('reads as sent a file with compliance that leaves the team nothing here (v50 16 d)', async () => {
    read.file = file({ status: 'in_review' })
    await mount()
    // A proposal still open, but no gesture is the team's now: no « Encore … à valider ».
    expect(text(document.querySelector('.iv-journey__head .iv-badge'))).toBe('En cours de revue')
    expect(text(document.querySelector('.iv-banner'))).toContain('Section envoyée pour revue')
    expect(bar()).not.toContain('à valider')
    expect(button('Valider')).toBeUndefined()
  })

  it('elides « de » before a name that begins with a vowel, in French only', () => {
    const t = '{{function}}, représentant légal de {{to}}'
    expect(
      fill(elided(t, { function: 'Présidence', to: 'Audit SAS' }, 'fr'), {
        function: 'Présidence',
        to: 'Audit SAS',
      }),
    ).toBe('Présidence, représentant légal d’Audit SAS')
    expect(elided(t, { to: 'Corbélie SAS' }, 'fr')).toBe(t)
    expect(elided('Legal representative of {{to}}', { to: 'Audit SAS' }, 'en')).toBe(
      'Legal representative of {{to}}',
    )
  })

  it('says a link changed meanwhile when core no longer finds it as it was', async () => {
    actions.actOnLink.mockResolvedValueOnce({
      ok: false,
      status: 400,
      fields: { linkId: 'not_proposed' },
    })
    await mount()
    await click(button('Valider', box('Propositions à valider (1)')))
    expect(text(document.body)).toContain(
      'Ce lien a changé entre-temps. La page est à jour : refaites votre geste si besoin.',
    )
    expect(text(document.body)).not.toContain('Réessayez')
  })

  it('« Suivant » puts the focus on the proposal’s « Valider » (v30 6)', async () => {
    await mount()
    await act(async () => {
      window.location.hash = '#ed-n-p-bastien'
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(document.activeElement).toBe(button('Valider', box('Propositions à valider (1)')))
  })

  it('sends once every link is declared (v50 16 a)', async () => {
    read.file = file({ sections: [section({ canSend: true, sendRefusal: null })] })
    read.ownership = ownership({
      links: Object.values(LINKS).filter((l) => l.id !== 'l-bas-sc'),
      proposals: [],
    })
    await mount()
    expect(bar()).toBe('Tous les liens sont déclarés')
    await click(next())
    expect(actions.sendOwnership).toHaveBeenCalledWith(ID)
  })

  it('names an incomplete branch in the bar and on its node (v30 12)', async () => {
    read.ownership = ownership({
      links: [LINKS.huguesRep, LINKS.aurelieRep, LINKS.scSas, LINKS.huguesSas],
      proposals: [],
      candidates: [],
      incomplete: [{ organisationId: SC, capitalBp: 8000, name: 'SC Montclar Patrimoine' }],
    })
    await mount()
    expect(bar()).toBe('1 branche incomplète : SC Montclar Patrimoine')
    expect(text(node('SC Montclar Patrimoine')?.querySelector('.iv-node__flag'))).toBe(
      'Branche incomplète',
    )
    expect(text(document.querySelector('#ed-cand'))).toContain(
      'Calcul incomplet : 80 % du capital passe par SC Montclar Patrimoine, dont les détenteurs ne sont pas connus.',
    )
    await click(node('SC Montclar Patrimoine'))
    await click(button('Ajouter qui la détient', box('SC Montclar Patrimoine')))
    expect(text(panel()?.querySelector('h2'))).toBe('Ajouter une personne ou une entité')
  })

  it('lets a reader read: the note, the proposal without buttons, no bar (v30 17)', async () => {
    read.file = file({
      canFill: false,
      team: [{ ...PAUL, you: false }],
    })
    read.ownership = ownership({ canFill: false, open: false })
    await mount()
    expect(text(document.querySelector('.iv-note'))).toBe(
      'Vous pouvez lire cette section. Paul Estève, qui prépare le dossier, valide les liens et dépose les documents.',
    )
    expect(button('Valider')).toBeUndefined()
    expect(button('Ajouter une personne ou une entité')).toBeUndefined()
    expect(text(box('Propositions à valider (1)'))).toContain('À valider par Paul Estève.')
    expect(document.querySelector('.iv-journey__next')).toBeNull()
  })

  it('lists the graph under 600 px, the people with no link apart (v30 18)', async () => {
    await page()
    const list = document.querySelector('.inv-ed-list') as Element
    // Each line with its link, the drawn badges, a second path said once (v30 18 a).
    const lines = all(':scope > ul li > div', list).map(text)
    expect(lines).toEqual([
      'Corbélie Participations SAS Souscripteur',
      'SC Montclar Patrimoine Capital 80 % Société civile · Lyon, France',
      'Hugues Montclar Usufruit 60 % Parmi les candidats, 68 % Présidence, reprise du registre',
      'Aurélie Montclar Nue-propriété 60 % Parmi les candidats, 48 % Direction générale, reprise du registre',
      'Bastien Montclar Pleine propriété 40 % IA Proposé, à valider Lu sur : table-capitalisation-sc-montclar.pdf, page 1.',
      'Hugues Montclar Capital 20 % Aussi détenteur par SC Montclar Patrimoine, ci-dessus',
      'Paul Estève Préparateur, aucun lien de détention',
    ])
    expect(text(list)).toContain('Sans lien dans le graphe')
    expect(text(list)).toContain('Paul Estève Préparateur, aucun lien de détention')
  })
})

describe('INV-63, what the team reads of 1vest’s answers (D1 (suite) v62, #1234)', () => {
  const VARN = 'o-varn'
  const IN_REVIEW = {
    status: 'in_review' as const,
    sections: [section({ state: 'in_review', sentAt: '2026-12-15T09:00:00.000Z' })],
  }
  const varnessac = (
    statuses: NonNullable<
      Extract<EntityOwnership['nodes'][number], { kind: 'organisation' }>['statuses']
    >,
  ): EntityOwnership['nodes'][number] => ({
    id: VARN,
    kind: 'organisation',
    name: 'Varnessac SA',
    legalForm: 'Société anonyme',
    place: { city: 'Bordeaux', country: 'FR' },
    subscriber: false,
    flags: { listed: true, regulated: false, public: false },
    statuses,
  })
  const varnSc = link({
    id: 'l-varn-sc',
    from: VARN,
    to: SC,
    type: 'owns_capital',
    percentBp: 4000,
    origin: 'added',
    state: 'validated',
    source: TABLE,
    readAt: null,
    addedAt: '2026-12-14T10:00:00.000Z',
    declared: { by: YOU, at: '2026-12-14T10:00:00.000Z', modifiedAt: null },
    validatedAt: '2026-12-16T09:00:00.000Z',
    can: { ...CAN, edit: true, remove: true },
  })
  const BASE = Object.values(LINKS).filter((l) => l.id !== 'l-bas-sc')
  const withVarnessac = (
    statuses: Parameters<typeof varnessac>[0],
    over: Partial<EntityOwnership> = {},
  ) =>
    ownership({
      nodes: [...NODES, varnessac(statuses)],
      links: [...BASE, varnSc],
      proposals: [],
      ...over,
    })
  const REASON =
    'Varnessac SA n’est pas sur la liste des valeurs admises d’Euronext Paris au 16/12/2026.'
  const NOT_RETAINED = {
    status: 'listed' as const,
    decision: {
      kind: 'not_retained' as const,
      at: '2026-12-16T09:00:00.000Z',
      reason: REASON,
      source: null,
    },
  }
  beforeEach(() => window.localStorage.clear())
  const ITEM = {
    id: 'i-donation',
    kind: 'deed_of_gift',
    status: 'requested',
    on: 'file',
    can: { provide: true, replace: false },
  } as never

  it('a proposal discarded, validated anyway: the mark, the reason, the report only (19 a, 19 b)', async () => {
    const anyway = link({
      ...LINKS.bastien,
      state: 'validated',
      declared: { by: YOU, at: '2026-12-14T09:00:00.000Z', modifiedAt: null },
      validatedAt: '2026-12-16T09:00:00.000Z',
      validatedAnyway: {
        at: '2026-12-16T09:00:00.000Z',
        reason: 'L’acte de cession n’est pas au dossier. Déposez-le : le lien sera revu.',
        discardedBy: YOU,
        discardedAt: '2026-12-14T09:00:00.000Z',
        discardReason: 'Bastien Montclar a cédé ses parts en 2025.',
      },
      can: { ...CAN, report: true },
    })
    // The section sent, the file still the team's: a validated link is still reported.
    read.file = file({
      sections: [section({ state: 'in_review', sentAt: '2026-12-15T09:00:00.000Z' })],
    })
    read.ownership = ownership({ links: [...BASE, anyway], proposals: [] })
    await mount()
    // The one-time banner (19 a): « Voir le lien » opens the node and marks it seen for this
    // member, in core; gone at once, and on the next visit (core's `seen`).
    const banner = document.querySelector('.inv-ed-answered')
    expect(text(banner)).toBe(
      '1vest a validé un lien que vous aviez écarté Bastien Montclar, pleine propriété de 40 % de SC Montclar Patrimoine, revient dans le graphe et dans le calcul des candidats. Le motif de 1vest est sur le lien. Voir le lien',
    )
    await click(button('Voir le lien', banner as Element))
    expect(actions.markAnswersSeen).toHaveBeenCalledWith(ID, [
      'anyway:l-bas-sc:2026-12-16T09:00:00.000Z',
    ])
    expect(document.querySelector('.inv-ed-answered')).toBeNull()
    const b = box('Bastien Montclar')
    expect(text(b)).toContain(
      'Validé par 1vest Lu sur table-capitalisation-sc-montclar.pdf, page 1 ; écarté par vous le 14/12/2026, validé par 1vest le 16/12/2026',
    )
    expect(text(b)).toContain(
      'Motif de 1vest L’acte de cession n’est pas au dossier. Déposez-le : le lien sera revu. Votre écart, le 14/12/2026 : « Bastien Montclar a cédé ses parts en 2025. »',
    )
    expect(button('Signaler une erreur', b)).toBeTruthy()
    expect(button('Écarter', b)).toBeUndefined()
    expect(text(b)).toContain('Validé par 1vest, ce lien ne s’écarte plus.')
    // The report's dialog says where it was read, discarded, then validated (19 b).
    await click(button('Signaler une erreur', b as Element))
    expect(text(document.querySelector('[role="dialog"]'))).toContain(
      'Lu sur table-capitalisation-sc-montclar.pdf, page 1, écarté par vous puis validé par 1vest.',
    )
  })

  it('a one-time banner this member saw is never shown again, on any device (19 a)', async () => {
    const once = {
      at: '2026-12-16T09:00:00.000Z',
      reason: 'L’acte de cession n’est pas au dossier.',
      discardedBy: YOU,
      discardedAt: '2026-12-14T09:00:00.000Z',
      discardReason: null,
    }
    const anyway = link({
      ...LINKS.bastien,
      state: 'validated',
      validatedAt: '2026-12-16T09:00:00.000Z',
      validatedAnyway: once,
    })
    read.ownership = ownership({
      links: [...BASE, anyway],
      proposals: [],
      seen: ['anyway:l-bas-sc:2026-12-16T09:00:00.000Z'],
    })
    await mount()
    expect(document.querySelector('.inv-ed-answered')).toBeNull()
    // Validated anyway once more, later: a new answer, its banner again.
    act(() => root?.unmount())
    document.body.innerHTML = ''
    read.ownership = ownership({
      links: [
        ...BASE,
        {
          ...anyway,
          validatedAnyway: { ...once, at: '2026-12-20T09:00:00.000Z' },
        },
      ],
      proposals: [],
      seen: ['anyway:l-bas-sc:2026-12-16T09:00:00.000Z'],
    })
    await mount()
    expect(document.querySelector('.inv-ed-answered')).not.toBeNull()
    // Choosing the node in the graph marks it seen too.
    await click(node('Bastien Montclar'))
    expect(actions.markAnswersSeen).toHaveBeenLastCalledWith(ID, [
      'anyway:l-bas-sc:2026-12-20T09:00:00.000Z',
    ])
    expect(document.querySelector('.inv-ed-answered')).toBeNull()
  })

  it('an entity declared listed: « Déclarée cotée » until 1vest confirms it (20, 20 b)', async () => {
    read.ownership = withVarnessac([{ status: 'listed', decision: null }])
    await mount()
    expect(text(node('Varnessac SA')?.querySelector('.iv-node__flag'))).toBe('Déclarée cotée')
    await click(node('Varnessac SA'))
    expect(text(box('Varnessac SA'))).toContain(
      'Statut déclaré : cotée, ou filiale d’une société cotée. La branche s’arrête à elle : personne n’est demandé au-dessus. Déclaré Déclaré par vous le 14/12/2026, en ajoutant l’entité',
    )
    // Its form and place under its name; « Modifier » opens its panel, boxes included.
    expect(text(box('Varnessac SA')?.querySelector('.iv-box__head'))).toBe(
      'Varnessac SA Société anonyme · Bordeaux, France',
    )
    expect(text(box('Varnessac SA'))).toContain(
      '« Modifier » ouvre le panneau de l’entité, cases comprises.',
    )
    act(() => root?.unmount())
    document.body.innerHTML = ''
    read.ownership = withVarnessac([
      {
        status: 'listed',
        decision: {
          kind: 'confirmed',
          at: '2026-12-16T09:00:00.000Z',
          reason: null,
          source: {
            kind: 'public',
            name: 'liste des valeurs admises sur Euronext Paris',
            consultedOn: '2026-12-16',
          },
        },
      },
    ])
    await mount()
    const flag = node('Varnessac SA')?.querySelector('.iv-node__flag')
    expect(text(flag)).toBe('Cotée')
    expect(flag?.innerHTML).toContain('check-circle')
    await click(node('Varnessac SA'))
    expect(text(box('Varnessac SA'))).toContain(
      'Validé par 1vest Déclaré par vous le 14/12/2026, confirmé par 1vest le 16/12/2026 Source retenue par 1vest : liste des valeurs admises sur Euronext Paris, consultée le 16/12/2026.',
    )
    expect(document.querySelector('.iv-banner')).toBeNull()
  })

  it('a status not retained: « À corriger », the branch to complete with compliance (20 c, 20 d)', async () => {
    read.file = file(IN_REVIEW)
    read.ownership = withVarnessac([NOT_RETAINED], {
      incomplete: [{ organisationId: VARN, capitalBp: 3200, name: 'Varnessac SA' }],
      refusedBranches: [VARN],
      open: false,
    })
    await mount()
    expect(text(document.querySelector('.iv-journey__head .iv-badge'))).toBe('À corriger')
    expect(bar()).toBe('1 branche incomplète : Varnessac SA')
    const banner = document.querySelector('.iv-banner--error')
    expect(text(banner)).toBe(
      '1 branche incomplète 1vest n’a pas retenu le statut coté de Varnessac SA. Indiquez qui la détient : le motif est sur l’entité. Voir l’entité',
    )
    await click(button('Voir l’entité', banner as Element))
    const b = box('Varnessac SA') as Element
    expect(text(b)).toContain(
      'Statut déclaré : cotée, ou filiale d’une société cotée. Non retenu Déclaré par vous le 14/12/2026, non retenu par 1vest le 16/12/2026',
    )
    expect(text(b)).toContain(`Motif de 1vest ${REASON}`)
    expect(text(b)).toContain(
      'Branche incomplète Personne n’est indiqué au-dessus de Varnessac SA, et son statut coté n’est pas retenu',
    )
    expect(text(b)).toContain('la case « Cotée » ne se coche plus.')
    expect(text(b)).not.toContain('cases comprises')
    // In review, the team adds who holds it, the entity already chosen, and only such an entity:
    // core takes no other (#897).
    await click(button('Ajouter qui la détient', b))
    expect(text(panel()?.querySelector('h2'))).toBe('Ajouter une personne ou une entité')
    expect(text(panel())).toContain('Varnessac SA')
    const to = document.getElementById('ed-f-to')?.parentElement?.querySelector('select')
    expect(
      Array.from(to?.options ?? [])
        .map((o) => o.value)
        .filter(Boolean),
    ).toEqual([VARN])
  })

  it('« Modifier » the entity: the box not retained unticked, disabled, its reason under it (20 d)', async () => {
    read.ownership = withVarnessac([NOT_RETAINED], {
      incomplete: [{ organisationId: VARN, capitalBp: 3200, name: 'Varnessac SA' }],
      refusedBranches: [VARN],
    })
    await mount()
    await click(node('Varnessac SA'))
    await click(button('Modifier', box('Varnessac SA')))
    const listed = all('input[type="checkbox"]', panel() as Element).find((i) =>
      text(i.closest('label')).startsWith('Cotée'),
    ) as HTMLInputElement
    expect(listed.disabled).toBe(true)
    expect(listed.checked).toBe(false)
    const help = document.getElementById(listed.getAttribute('aria-describedby') ?? '')
    expect(text(help)).toBe('Non retenu par 1vest le 16/12/2026 : le motif est sur l’entité.')
    const regulated = all('input[type="checkbox"]', panel() as Element).find((i) =>
      text(i.closest('label')).startsWith('Régulée'),
    ) as HTMLInputElement
    expect(regulated.disabled).toBe(false)
    expect(text(panel())).toContain(
      'Un autre statut coché (régulée, publique) est déclaré à 1vest, qui le décide à la revue, comme le premier.',
    )
  })

  it('the branch completed: « Branche complétée », « Renvoyer pour revue », who holds it (20 e)', async () => {
    const odile = link({
      id: 'l-odile',
      from: 'p-odile',
      to: VARN,
      type: 'owns_capital',
      percentBp: 10000,
      origin: 'added',
      readAt: null,
      addedAt: '2026-12-17T10:00:00.000Z',
      can: { ...CAN, edit: true, remove: true },
    })
    read.file = file({
      status: 'in_review',
      sections: [
        section({
          state: 'in_review',
          sentAt: '2026-12-15T09:00:00.000Z',
          canSend: true,
          sendRefusal: null,
        }),
      ],
    })
    read.ownership = withVarnessac([NOT_RETAINED], {
      nodes: [
        ...NODES,
        varnessac([NOT_RETAINED]),
        {
          id: 'p-odile',
          kind: 'person',
          name: 'Odile Varnessac',
          firstNames: 'Odile',
          lastName: 'Varnessac',
        },
      ],
      links: [...BASE, varnSc, odile],
      refusedBranches: [],
      open: false,
    })
    await mount()
    expect(text(document.querySelector('.iv-journey__head .iv-badge'))).toBe('En préparation')
    expect(document.querySelector('.iv-banner--error')).toBeNull()
    expect(bar()).toBe('Branche complétée : la section est à renvoyer')
    expect(text(next())).toBe('Renvoyer pour revue')
    await click(node('Varnessac SA'))
    const b = box('Varnessac SA') as Element
    expect(text(b)).toContain('Non retenu')
    expect(text(b)).toContain('Détenue par Odile Varnessac (ajout du 17/12/2026).')
    expect(button('Ajouter qui la détient', b)).toBeUndefined()
    // Sent again since 1vest's word: the section is with 1vest, nothing to send again.
    act(() => root?.unmount())
    document.body.innerHTML = ''
    read.file = file({ sections: [section({ sentAt: '2026-12-17T10:00:00.000Z' })] })
    await mount()
    expect(document.querySelector('.iv-journey__head .iv-badge')).toBeNull()
    expect(bar()).not.toBe('Branche complétée : la section est à renvoyer')
  })

  const reported = (answer: OwnLink['answer'], over: Partial<OwnLink> = {}) =>
    link({
      ...LINKS.aurelieSc,
      state: 'validated',
      validatedAt: '2026-12-16T09:00:00.000Z',
      answer,
      can: { ...CAN, report: true },
      ...over,
    })
  const withReported = (l: OwnLink, over: Partial<EntityOwnership> = {}) =>
    ownership({
      links: [...BASE.filter((x) => x.id !== 'l-aur-sc'), l],
      proposals: [],
      ...over,
    })

  it('a report corrected: one mark per field retained, the note (21 a, 21 a’)', async () => {
    read.ownership = withReported(
      reported(
        {
          kind: 'corrected',
          at: '2026-12-18T09:00:00.000Z',
          reportedAt: '2026-12-17T09:00:00.000Z',
          fields: ['type', 'percent'],
          after: { from: AURELIE, type: 'usufruct', percentBp: 500, fromName: 'Aurélie Montclar' },
          documentTitle: 'acte-donation-2025.pdf',
        },
        { type: 'usufruct', percentBp: 500 },
      ),
    )
    await mount()
    await click(node('Aurélie Montclar'))
    const b = box('Aurélie Montclar') as Element
    expect(text(b)).toContain(
      'Validé par 1vest Corrigé par 1vest le 18/12/2026 : nature retenue, usufruit Corrigé par 1vest le 18/12/2026 : pourcentage retenu, 5 %',
    )
    expect(text(b.querySelector('.iv-note'))).toBe(
      'Corrigé par 1vest le 18/12/2026 Nature retenue : usufruit. Pourcentage retenu : 5 %. D’après acte-donation-2025.pdf. Votre signalement du 17/12/2026 est clos.',
    )
    expect(button('Signaler une erreur', b)).toBeTruthy()
  })

  it('a report kept: the mark, 1vest’s answer, the team’s report in grey (21 c)', async () => {
    read.ownership = withReported(
      reported({
        kind: 'kept',
        at: '2026-12-18T09:00:00.000Z',
        reportedAt: '2026-12-17T09:00:00.000Z',
        answer: 'Aurélie Montclar reste nue-propriétaire de 60 %.',
        text: 'La nue-propriété porte sur 55 %.',
        inexact: ['percent'],
        documentTitle: 'acte-donation-2025.pdf',
      }),
    )
    await mount()
    await click(node('Aurélie Montclar'))
    const b = box('Aurélie Montclar') as Element
    expect(text(b)).toMatch(
      /Lu sur [^;]+ ; déclaré par vous le [0-9/]+, validé par 1vest le 16\/12\/2026 ; gardé par 1vest le 18\/12\/2026/,
    )
    expect(text(b.querySelector('.iv-note'))).toBe(
      'Lien gardé par 1vest le 18/12/2026 « Aurélie Montclar reste nue-propriétaire de 60 %. » Votre signalement du 17/12/2026 est clos.',
    )
    expect(text(b)).toContain(
      'Votre signalement du 17/12/2026 (pourcentage) : « La nue-propriété porte sur 55 %. » Pièce jointe : acte-donation-2025.pdf.',
    )
  })

  it('a declared link reported, decided from the report: « accepté » in its words (D3 v238)', async () => {
    read.ownership = withReported(
      reported({
        kind: 'kept',
        at: '2026-12-18T09:00:00.000Z',
        reportedAt: '2026-12-17T09:00:00.000Z',
        answer: 'Le registre des titres confirme 60 %.',
        text: 'La nue-propriété porte sur 55 %.',
        inexact: ['percent'],
        documentTitle: null,
        accepted: true,
      }),
    )
    await mount()
    await click(node('Aurélie Montclar'))
    const b = box('Aurélie Montclar') as Element
    expect(text(b)).toContain('accepté tel quel par 1vest le 18/12/2026')
    expect(text(b.querySelector('.iv-note'))).toBe(
      'Accepté tel quel par 1vest le 18/12/2026 « Le registre des titres confirme 60 %. » Votre signalement du 17/12/2026 est clos.',
    )
    act(() => root?.unmount())
    document.body.innerHTML = ''
    read.ownership = withReported(
      reported({
        kind: 'corrected',
        at: '2026-12-18T09:00:00.000Z',
        reportedAt: '2026-12-17T09:00:00.000Z',
        fields: ['percent'],
        after: { from: null, type: 'bare_ownership', percentBp: 5500, fromName: null },
        documentTitle: null,
        accepted: true,
      }),
    )
    await mount()
    await click(node('Aurélie Montclar'))
    const c = box('Aurélie Montclar') as Element
    expect(text(c)).toContain(
      'Corrigé et accepté par 1vest le 18/12/2026 : pourcentage retenu, 55 %',
    )
    expect(text(c.querySelector('.iv-note'))).toContain(
      'Corrigé et accepté par 1vest le 18/12/2026',
    )
  })

  it('a piece requested: « Erreur signalée », the need and « Fournir » to its drop zone (21 d)', async () => {
    read.file = file({
      sections: [
        section({
          items: [ITEM],
        }),
      ],
    })
    read.ownership = withReported(
      reported(
        {
          kind: 'piece_requested',
          at: '2026-12-18T09:00:00.000Z',
          reportedAt: '2026-12-17T09:00:00.000Z',
          inexact: ['percent'],
          requestId: 'r-1',
          subject: 'l’acte de donation complet, avec ses annexes',
          requirementKind: 'deed_of_gift',
          itemId: 'i-donation',
          given: false,
        },
        { reported: { at: '2026-12-17T09:00:00.000Z', by: YOU }, can: CAN },
      ),
    )
    await mount()
    await click(node('Aurélie Montclar'))
    const b = box('Aurélie Montclar') as Element
    expect(text(b)).toContain(
      'Erreur signalée Pièce demandée par 1vest le 18/12/2026 : le lien compte tel quel',
    )
    expect(text(b)).toContain(
      'Pièce demandée le 18/12/2026 en réponse à votre signalement du 17/12/2026 (pourcentage).',
    )
    const need = b.querySelector('.iv-personcard__need')
    expect(text(need)).toBe(
      '1vest demande : l’acte de donation complet, avec ses annexes, pour vérifier le pourcentage. La demande est aussi dans le dossier de l’entité. Fournir',
    )
    // « Fournir » opens the drop zone in the box itself, not elsewhere.
    expect(b.querySelector('.iv-drop')).toBeNull()
    await click(button('Fournir', need as Element))
    expect(b.querySelector('.iv-drop')).not.toBeNull()
  })

  it('from INV-61, « Fournir » opens the link’s box on its drop zone (21 d’)', async () => {
    read.file = file({ sections: [section({ items: [ITEM] })] })
    read.ownership = withReported(
      reported(
        {
          kind: 'piece_requested',
          at: '2026-12-18T09:00:00.000Z',
          reportedAt: '2026-12-17T09:00:00.000Z',
          inexact: ['percent'],
          requestId: 'r-1',
          subject: 'l’acte de donation complet, avec ses annexes',
          requirementKind: 'deed_of_gift',
          itemId: 'i-donation',
          given: false,
        },
        { reported: { at: '2026-12-17T09:00:00.000Z', by: YOU }, can: CAN },
      ),
    )
    window.location.hash = '#lien-l-aur-sc'
    await mount()
    const b = box('Aurélie Montclar') as Element
    expect(b).toBeTruthy()
    expect(b.querySelector('.iv-drop')).not.toBeNull()
    window.location.hash = ''
  })

  it('a report removed: « Liens retirés » without « Rétablir », the answer on the node (21 b)', async () => {
    read.file = file(IN_REVIEW)
    read.ownership = ownership({
      links: BASE.filter((x) => x.id !== 'l-aur-sc'),
      proposals: [],
      open: false,
      removedByOnevest: [
        {
          linkId: 'l-aur-sc',
          from: AURELIE,
          type: 'bare_ownership',
          percentBp: 6000,
          fromName: 'Aurélie Montclar',
          to: SC,
          toName: 'SC Montclar Patrimoine',
          source: { documentId: 'd-statuts', title: 'statuts-sc.pdf', page: null },
          declaredBy: YOU,
          declaredAt: '2026-11-24T09:00:00.000Z',
          at: '2026-12-18T09:00:00.000Z',
          reportedAt: '2026-12-17T09:00:00.000Z',
          reason: 'La donation porte sur l’usufruit seul.',
        },
      ],
    })
    await mount()
    // The one-time banner (21 b), « d’ » before a vowel.
    expect(all('.iv-banner').map(text)).toContain(
      '1vest a répondu à votre signalement Le lien d’Aurélie Montclar est retiré. La réponse est sur le lien. Voir le lien',
    )
    await click(node('Aurélie Montclar'))
    const b = box('Aurélie Montclar') as Element
    expect(text(b)).toContain(
      'Son lien de nue-propriété est retiré par 1vest : il est dans « Liens retirés », avec la réponse.',
    )
    expect(text(b.querySelector('.iv-note'))).toBe(
      'Retiré par 1vest le 18/12/2026 « La donation porte sur l’usufruit seul. » Votre signalement du 17/12/2026 est clos.',
    )
    const removed = document.getElementById('ed-removed') as Element
    expect(text(removed)).toContain('Liens retirés (1)')
    expect(text(removed)).toContain(
      'Nue-propriété de 60 % de SC Montclar Patrimoine. Lu sur statuts-sc.pdf, déclaré par vous le 24/11/2026 ; retiré par 1vest le 18/12/2026, après votre signalement du 17/12/2026.',
    )
    // The reason is read on the node until the next send, then here.
    expect(text(removed)).not.toContain('Motif de 1vest')
    expect(all('button', removed).map(text)).not.toContain('Rétablir le lien')
  })

  it('under 600 px, a line carries the answer’s badge, its mark and the gesture left (22)', async () => {
    read.file = file(IN_REVIEW)
    read.ownership = withVarnessac([NOT_RETAINED], {
      incomplete: [{ organisationId: VARN, capitalBp: 3200, name: 'Varnessac SA' }],
      refusedBranches: [VARN],
      open: false,
    })
    await mount()
    const list = document.querySelector('.inv-ed-list') as Element
    const line = all('li > div', list).find((d) => text(d).startsWith('Varnessac SA')) as Element
    expect(text(line)).toBe(
      'Varnessac SA Pleine propriété 40 % Branche incomplète Statut coté non retenu par 1vest le 16/12/2026 Ajouter qui la détient',
    )
    await click(button('Ajouter qui la détient', line))
    expect(text(panel()?.querySelector('h2'))).toBe('Ajouter une personne ou une entité')
  })
})

describe('INV-63 outside any order, from INV-71 « Entités » (#1176, #1224)', () => {
  type Change = { kind: 'link'; how: 'added'; name: string }
  const H = 'h-aubrelle'
  const frame = (to: 'dossier' | 'update', changes?: Change[]) => ({
    key: `entity_${H}`,
    dossier: `/entites/${H}/dossier`,
    back:
      to === 'update'
        ? { href: `/entites/${H}/mise-a-jour`, to }
        : { href: `/entites/${H}/dossier`, to },
    phases: null,
    at: 0,
    who: null,
    contact: null,
    name: 'SC Montclar Patrimoine',
    approvedAt: null,
    line: 'SC · Lyon',
    nextReviewAt: null,
    update:
      to === 'update'
        ? {
            cards: [
              {
                key: 'ownership',
                edit: changes ? { startedAt: '2026-12-15T14:00:00Z', byYou: true, changes } : null,
              },
            ],
          }
        : null,
    order: null,
  })
  const render = async (to: 'dossier' | 'update', changes?: Change[]) => {
    const el = (await OwnershipView({ frame: frame(to, changes) as never })) as ReactElement
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    await act(async () => root?.render(el))
    return host
  }
  // Nothing owed: no proposal left, the branches as the graph holds them.
  const settled = () =>
    ownership({
      links: Object.values(LINKS).filter((l) => l.id !== 'l-hug-sas' && l.id !== 'l-bas-sc'),
      proposals: [],
    })
  const foot = () => all('.iv-journey__foot button').map((b) => text(b))

  it('has no phase bar nor risk line, and lands its send on INV-61 (v61 3 a, 3 c)', async () => {
    read.file = file({ sections: [section({ canSend: true, sendRefusal: null })] })
    read.ownership = settled()
    await render('dossier')
    expect(document.querySelector('.iv-phases')).toBeNull()
    expect(document.querySelector('.inv-tunnel-risk')).toBeNull()
    if (text(next()) === 'Envoyer pour revue') {
      await click(next())
      expect(actions.sendOwnership).toHaveBeenCalledWith(`entity_${H}`)
      expect(push).toHaveBeenCalledWith(`/entites/${H}/dossier?envoye=ownership`)
    } else throw new Error(`no send: ${bar()}`)
  })

  it('from the update, reads the graph until « Modifier » opened the change (v61 4)', async () => {
    await render('update')
    expect(foot()).toEqual(['Revenir à la mise à jour'])
    expect(button('Valider')).toBeUndefined()
    expect(button('Ajouter au graphe')).toBeUndefined()
  })

  it('once the change is open, saves it back to the update, locked while the graph owes (v61 4 a, 4 c)', async () => {
    await render('update', [{ kind: 'link', how: 'added', name: 'Paul Estève' }])
    expect(foot()).toEqual(['Revenir à la mise à jour', 'Enregistrer'])
    expect(next()?.className).toContain('is-locked')
    act(() => root?.unmount())
    document.body.innerHTML = ''
    read.ownership = settled()
    await render('update', [{ kind: 'link', how: 'added', name: 'Paul Estève' }])
    expect(bar()).toBe('1 changement : ajout du lien de Paul Estève')
    expect(next()?.className).not.toContain('is-locked')
    await click(next())
    expect(update.editEntityCard).toHaveBeenCalledWith(H, 'ownership', 'save')
    expect(push).toHaveBeenCalledWith(`/entites/${H}/mise-a-jour?enregistre=ownership`)
    expect(actions.sendOwnership).not.toHaveBeenCalled()
  })

  it('holds « Enregistrer » while the section owes a piece, after the change made (v67 6 b)', async () => {
    read.ownership = settled()
    read.file = file({
      sections: [
        section({
          items: [
            {
              id: 'i-chart',
              kind: 'ownership_chart',
              status: 'requested',
              on: 'file',
              can: { provide: true, replace: false },
            },
          ] as never,
          totals: { ...TOTALS, provided: 1, toProvide: 1 },
          sendRefusal: 'items_missing',
        }),
      ],
    })
    await render('update', [{ kind: 'link', how: 'added', name: 'Paul Estève' }])
    // The change first, then the piece owed, in the file's word (D1 (suite) v67 6 b).
    expect(bar()).toBe('1 changement, encore 1 pièce : organigramme du groupe')
    expect(next()?.className).toContain('is-locked')
    await click(next())
    expect(update.editEntityCard).not.toHaveBeenCalled()
  })
})
