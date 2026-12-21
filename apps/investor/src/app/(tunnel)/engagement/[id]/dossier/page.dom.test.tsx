// INV-61 « Dossier de l'entité » as a page, read and used (D1 v269 `DossierEntite`, D1 (suite)
// v20 `DossierEntiteEtats`, #723 point 22): the file's head and its sections in their order,
// each piece's line, the reader's line, a validated file, a section that asks nothing; the menu's
// « Attribuer » and « Non applicable », « À moi », a piece's thread. Nothing leads to a screen
// that is not built (#897).

import { act, type ReactElement, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EntityFile, EntityFileItem, EntityFileSection, TeamMember } from '@/lib/entity-file'
import type { Tunnel, Vehicle } from '@/lib/tunnel'

const read = vi.hoisted(() => ({
  tunnel: null as unknown,
  vehicle: null as unknown,
  file: null as unknown,
}))
const push = vi.fn()
const refresh = vi.fn()
vi.mock('@1vest/portal/server', () => ({
  locale: async () => 'fr',
  callCore: vi.fn(),
  caller: vi.fn(),
}))
// The space's head, as the portal's shell draws it around an entity's own file (D1 (suite) v61).
vi.mock('@1vest/portal/client', async (load) => ({
  ...(await load<object>()),
  PageHead: ({
    title,
    back,
    meta,
  }: {
    title: string
    back?: { href: string; label: string }
    meta?: ReactNode
  }) => (
    <header className="test-spacehead">
      {back && (
        <a className="iv-link iv-link--back" href={back.href}>
          {back.label}
        </a>
      )}
      <h1>{title}</h1>
      {meta}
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
  assignItem: vi.fn(async () => ({ ok: true }) as const),
  askWaiver: vi.fn(async () => ({ ok: true }) as const),
  replyItem: vi.fn(async () => ({ ok: true }) as const),
  startReview: vi.fn(async () => ({ ok: true }) as const),
  threadOf: vi.fn(
    async (): Promise<{
      lines: {
        id: string
        who: string
        initials?: string
        time: string
        dateTime: string
        mine: boolean
        body: string
      }[]
      canWrite: boolean
    } | null> => null,
  ),
}))
vi.mock('./actions', () => actions)
// INV-71's action, « Mettre à jour » outside an order: `core` opens the update first.
const opens = vi.hoisted(() => ({ openEntityUpdate: vi.fn(async () => ({ ok: true })) }))
vi.mock('@/app/(espace)/entites/actions', () => opens)
vi.mock('@/lib/tunnel', async (load) => {
  const real = await load<typeof import('@/lib/tunnel')>()
  return {
    ...real,
    readTunnel: async () => read.tunnel,
    readVehicle: async () => read.vehicle,
    readEntityFile: async () => read.file,
  }
})
vi.mock('@/lib/text', async (load) => {
  const real = await load<typeof import('@/lib/text')>()
  return { ...real, sayer: async () => real.texts('fr') }
})
const { default: Page } = await import('./page')
const { EntityFileView } = await import('./view')
const { ENTITIES, updateOf } = await import('@/lib/dossier-frame')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const ID = '6f1c0d2e-3a4b-4c5d-8e6f-7a8b9c0d1e2f'
const nb = /[\u00a0\u202f]/g

const member = (over: Partial<TeamMember> & Pick<TeamMember, 'userId' | 'name'>): TeamMember => ({
  role: 'signatory',
  officer: null,
  civility: 'M.',
  until: null,
  fills: true,
  you: false,
  ...over,
})
const PAUL = member({ userId: 'u-paul', name: 'Paul Estève', role: 'preparer', you: true })
const HUGUES = member({
  userId: 'u-hugues',
  name: 'Hugues Montclar',
  role: 'team_admin',
  officer: 'president',
})
const AURELIE = member({
  userId: 'u-aurelie',
  name: 'Aurélie Montclar',
  officer: 'chief_executive',
  civility: 'Mme',
})
const LIONEL = member({
  userId: 'u-lionel',
  name: 'Lionel Faverolle',
  role: 'outside_adviser',
  until: '2027-03-31T22:00:00.000Z',
  fills: false,
})

const CAN = { provide: false, replace: false, assign: false, waive: false, write: false }
const item = (
  over: Partial<EntityFileItem> & Pick<EntityFileItem, 'id' | 'kind' | 'section' | 'status'>,
): EntityFileItem => ({
  on: 'file',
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
const totals = (items: EntityFileItem[], mine = 'u-paul') => {
  const owed = items.filter((i) => i.status === 'requested')
  return {
    total: items.length,
    provided: items.filter((i) => !['requested', 'refused', 'waiver_requested'].includes(i.status))
      .length,
    toProvide: owed.length,
    toProvideMine: owed.filter((i) => i.addressee?.userId === mine).length,
    refused: items.filter((i) => i.status === 'refused').length,
    inReview: items.filter((i) => i.status === 'in_review').length,
    waiverRequested: items.filter((i) => i.status === 'waiver_requested').length,
  }
}
const section = (
  key: EntityFileSection['key'],
  items: EntityFileItem[],
  over: Partial<EntityFileSection> = {},
): EntityFileSection => ({
  key,
  totals: totals(items),
  items,
  canSend: false,
  sendRefusal: 'items_missing',
  state: 'open',
  sentAt: null,
  acceptedAt: null,
  ...over,
})

const FULL = { ...CAN, provide: true, assign: true, waive: true }
/** D1 v269's file: a refused deed, a chart received, two pieces to provide, others in review. */
const OWNERSHIP = [
  item({
    id: 'r-deed',
    kind: 'dismemberment_deed',
    section: 'ownership',
    status: 'refused',
    dueOn: '2026-12-04',
    messages: 2,
    providedAt: '2026-11-24T10:00:00Z',
    rejection: {
      code: 'incomplete',
      message:
        'Document incomplet. Les pages de signature de l’acte manquent. Déposez l’acte complet.',
    },
    can: { ...CAN, replace: true },
  }),
  item({
    id: 'r-chart',
    kind: 'ownership_chart',
    section: 'ownership',
    status: 'received',
    providedAt: '2026-11-24T10:00:00Z',
    linksProposed: 1,
  }),
  item({
    id: 'r-vote',
    kind: 'voting_rights_clause',
    section: 'ownership',
    status: 'requested',
    addressee: LIONEL,
    dueOn: '2026-12-11',
    can: FULL,
  }),
  item({
    id: 'r-bo',
    kind: 'beneficial_owners_declaration',
    section: 'ownership',
    status: 'requested',
    addressee: HUGUES,
    dueWhen: 'graph_validated',
    can: FULL,
  }),
  item({
    id: 'r-register',
    kind: 'share_register',
    section: 'ownership',
    status: 'in_review',
    providedAt: '2026-11-24T10:00:00Z',
  }),
]
const PEOPLE = [
  item({
    id: 'r-ids',
    kind: 'people_identity_documents',
    section: 'people',
    status: 'requested',
    dueOn: '2026-12-11',
    can: FULL,
  }),
  item({
    id: 'r-powers',
    kind: 'signatory_powers',
    section: 'people',
    status: 'in_review',
    providedAt: '2026-11-24T10:00:00Z',
  }),
]
const IDENTITY = [
  item({
    id: 'r-articles',
    kind: 'articles_of_association',
    section: 'identity',
    status: 'in_review',
    providedAt: '2026-11-24T10:00:00Z',
  }),
  item({
    id: 'r-kbis',
    kind: 'registration_extract',
    section: 'identity',
    status: 'accepted',
    source: 'register',
    addressee: null,
    providedAt: '2026-11-23T10:00:00Z',
    acceptedAt: '2026-11-23T10:00:00Z',
  }),
]
const TAX = [
  item({
    id: 'r-tax',
    kind: 'tax_self_certification',
    section: 'tax',
    status: 'accepted',
    providedAt: '2026-11-24T10:00:00Z',
    acceptedAt: '2026-11-25T10:00:00Z',
  }),
]

const file = (sections: EntityFileSection[], over: Partial<EntityFile> = {}): EntityFile => {
  const items = sections.flatMap((s) => s.items)
  return {
    subscriptionId: ID,
    holderId: 'h-corbelie',
    fileId: 'f-1',
    status: 'draft',
    kind: 'holding',
    savedAt: '2026-12-08T14:02:00.000Z',
    totals: totals(items),
    sections,
    team: [PAUL, LIONEL, HUGUES, AURELIE],
    canFill: true,
    ...over,
  }
}
const v269 = () =>
  file([
    section('ownership', OWNERSHIP),
    section('people', PEOPLE),
    section('identity', IDENTITY, {
      state: 'in_review',
      sentAt: '2026-11-24T10:00:00Z',
      sendRefusal: 'already_in_review',
    }),
    section('tax', TAX, {
      state: 'complete',
      acceptedAt: '2026-11-25T10:00:00Z',
      sendRefusal: 'nothing_to_send',
    }),
    section('funds_and_account', [], { sendRefusal: 'nothing_to_send' }),
  ])

const tunnel = (over: Partial<Tunnel> = {}): Tunnel => ({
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
    items: { choosing: false, entities: [], toReplace: 1, toProvide: 1 } as never,
  },
  contact: { name: 'Grégoire Aubertin-Lesueur', email: 'g@exemple.fr', phone: '01 00 00 00 17' },
  ...over,
})
const vehicle = (approvedAt: string | null = null): Vehicle =>
  ({
    subscriptionId: ID,
    chosen: 'h-corbelie',
    entities: [
      {
        holderId: 'h-corbelie',
        name: 'Corbélie Participations SAS',
        file: { status: 'draft', approvedAt, nextReviewAt: null, sentAt: null, rejectedAt: null },
      },
    ],
  }) as Vehicle

let root: Root | undefined
beforeEach(() => {
  read.tunnel = tunnel()
  read.vehicle = vehicle()
  read.file = v269()
  for (const f of Object.values(actions)) f.mockClear()
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  push.mockReset()
  refresh.mockReset()
  document.body.innerHTML = ''
})

const element = async () => (await Page({ params: Promise.resolve({ id: ID }) })) as ReactElement
const page = async () => {
  document.body.innerHTML = renderToStaticMarkup(await element())
  return document.body
}
/** The page mounted, to use it. */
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
const lineOf = (title: string) =>
  all('.iv-req').find((r) => text(r.querySelector('.iv-req__title')) === title)
const button = (label: string, from: ParentNode = document) =>
  all('button', from).find((b) => text(b) === label) as HTMLButtonElement | undefined
/** The « … » of a piece, by its title. */
const menuOf = (title: string, from: ParentNode = document) =>
  all('[aria-haspopup="menu"]', from).find((b) =>
    b.getAttribute('aria-label')?.replace(nb, ' ').startsWith(`Autres actions pour ${title} :`),
  )
const click = async (el: Element | undefined) => {
  expect(el).toBeTruthy()
  await act(async () => (el as HTMLElement).click())
}

describe('INV-61 as D1 v269 draws it', () => {
  it('opens on the entity’s file in phase 2, saved, its head counting what remains', async () => {
    const body = await page()
    expect(text(body.querySelector('h1'))).toBe('Dossier de Corbélie Participations SAS')
    expect(text(body.querySelector('.iv-phases__item.is-current'))).toContain('Dossier de l’entité')
    expect(text(body.querySelector('.iv-filehead__progress'))).toBe(
      '6 pièces sur 10 sont fournies. Holding patrimoniale ou familiale.',
    )
    expect(all('.iv-filehead__blocks li').map(text)).toEqual([
      '3 pièces à fournir, dont 1 par vous',
      '1 pièce refusée, à remplacer',
      '1 pièce reçue, à envoyer avec sa section',
      '3 pièces en cours de contrôle chez 1vest',
    ])
    expect(text(body.querySelector('.iv-filehead'))).toContain('Tout')
  })

  it('lists what waits for the reader open and first, then 1vest’s, then the complete', async () => {
    const body = await page()
    const cards = all('.iv-foldcard', body)
    expect(cards.map((c) => text(c.querySelector('.iv-foldcard__title')))).toEqual([
      'Détention et contrôle',
      'Personnes',
      'Identité de l’entité',
      'Auto-certification fiscale',
      'Origine des fonds et compte',
    ])
    expect(cards.map((c) => (c as HTMLDetailsElement).open)).toEqual([
      true,
      true,
      false,
      false,
      false,
    ])
    expect(cards.map((c) => text(c.querySelector('.iv-foldcard__state')))).toEqual([
      '1 pièce à remplacer',
      '1 pièce à fournir',
      'En cours de revue',
      'Complète',
      'Rien à fournir',
    ])
    expect(text(cards[2]?.querySelector('.iv-foldcard__meta'))).toBe(
      '2 pièces, envoyées le 24/11/2026, rien de nouveau depuis',
    )
    // A section that asks nothing does not unfold (v20 state 5).
    expect(text(cards[4]?.querySelector('.iv-foldcard__meta'))).toBe(
      'Aucune pièce demandée pour cette entité',
    )
    expect(cards[4]?.querySelector('.iv-foldcard__chev')).toBeNull()
    expect(text(cards[0]?.querySelector('.iv-foldcard__foot'))).toBe(
      'Ouvrir la sectionEnvoi possible quand les 3 pièces à fournir seront déposées.',
    )
  })

  it('words each piece: its state, who, its date, why, a refusal’s reason', async () => {
    await page()
    const deed = lineOf('Acte de démembrement des parts')
    expect(text(deed?.querySelector('.iv-req__meta'))).toBe(
      'RefuséPEVous · Avant le 04/12/2026 · 2 messages',
    )
    expect(text(deed?.querySelector('.iv-req__reason'))).toBe(
      'Document incomplet. Les pages de signature de l’acte manquent. Déposez l’acte complet.',
    )
    expect(text(deed?.querySelector('.iv-req__reason b'))).toBe('Document incomplet.')
    expect(text(lineOf('Organigramme de détention, signé par le représentant légal'))).toContain(
      'Déposé le 24/11/2026 · un lien proposé reste à valider',
    )
    expect(text(lineOf('Clause des statuts sur les droits de vote'))).toContain(
      'Lionel Faverolle, conseil externe · Avant le 11/12/2026',
    )
    expect(text(lineOf('Déclaration des bénéficiaires effectifs'))).toContain(
      'Hugues Montclar, président · Une fois le graphe validé',
    )
    // A register's piece names nobody.
    const kbis = lineOf('Extrait d’immatriculation de moins de trois mois')
    expect(text(kbis?.querySelector('.iv-req__meta'))).toBe(
      'AcceptéRepris du registre public le 23/11/2026',
    )
    expect(kbis?.querySelector('.iv-req__who')).toBeNull()
  })

  it('offers no way to a screen not built yet; each gesture leads to its page (#897)', async () => {
    const body = await page()
    // The ownership section's pieces lead to INV-63's page; the organigram read, to its graph (v269).
    expect(
      all('a, button', body)
        .filter((b) => ['Remplacer', 'Ouvrir le graphe'].includes(text(b)))
        .map((b) => `${text(b)} ${b.getAttribute('href')}`),
    ).toEqual([
      `Remplacer /engagement/${ID}/dossier/detention#piece-r-deed`,
      `Ouvrir le graphe /engagement/${ID}/dossier/detention`,
    ])
    // « Fournir » only where the piece is deposited: a person's, on their card (INV-64, v29 11 a).
    expect(
      all('a, button', body)
        .filter((b) => text(b) === 'Fournir')
        .map((b) => b.getAttribute('href')),
    ).toEqual([`/engagement/${ID}/dossier/personnes#piece-r-ids`])
    // « Ouvrir la section » on INV-62's to INV-65's sections, INV-66's not shown here.
    const open = all('a', body).filter((a) => text(a) === 'Ouvrir la section')
    expect(open.map((a) => a.getAttribute('href')).sort()).toEqual([
      `/engagement/${ID}/dossier/detention`,
      `/engagement/${ID}/dossier/fiscalite`,
      `/engagement/${ID}/dossier/identite`,
      `/engagement/${ID}/dossier/personnes`,
    ])
    expect(
      open.map((a) => a.closest('.iv-foldcard')?.querySelector('.iv-foldcard__title')?.textContent),
    ).toContain('Identité de l’entité')
    // Only the « … » of a piece still to provide, to who may act on it.
    expect(
      all('[aria-haspopup="menu"]', body).map((b) =>
        b.getAttribute('aria-label')?.replace(nb, ' '),
      ),
    ).toEqual([
      'Autres actions pour Clause des statuts sur les droits de vote : attribuer, non applicable',
      'Autres actions pour Déclaration des bénéficiaires effectifs : attribuer, non applicable',
      'Autres actions pour Pièce d’identité de chaque représentant légal, signataire et bénéficiaire effectif : attribuer, non applicable',
    ])
  })

  it('leads on to the commitment, open beside the file; the aside names the team', async () => {
    const body = await page()
    expect(text(body.querySelector('.iv-journey__next'))).toBe('Continuer')
    const team = all('.iv-pagecols__side .iv-box', body).find((b) =>
      text(b).includes('personnes sur ce dossier'),
    )
    expect(text(team?.querySelector('h2'))).toBe('4 personnes sur ce dossier')
    expect(text(team?.querySelector('p'))).toBe(
      'Paul Estève, préparateur. Lionel Faverolle, conseil externe, jusqu’au 01/04/2027. Hugues Montclar, administrateur de l’équipe. Aurélie Montclar, signataire.',
    )
    // « Équipe et droits » waits for its screen (INV-72, #897): no link to it.
    expect(team?.querySelector('a')).toBeNull()
  })

  it('« Voir la première » leads to the first piece left to the reader, on its section’s page', async () => {
    const host = await mount()
    const link = [...host.querySelectorAll<HTMLAnchorElement>('.iv-whoacts a')].find(
      (a) => text(a) === 'Voir la première',
    )
    // The deed, of « Détention et contrôle », is replaced on INV-63's page.
    expect(link?.getAttribute('href')).toBe(`/engagement/${ID}/dossier/detention#piece-r-deed`)
  })

  it('locks « Continuer » with why while the commitment is not open', async () => {
    read.tunnel = tunnel({
      phases: (tunnel().phases ?? []).map((p) =>
        p.key === 'commitment' ? { ...p, state: 'locked', lockedBy: 'commitment' } : p,
      ),
    })
    const body = await page()
    const next = body.querySelector('.iv-journey__next')
    expect(next?.getAttribute('aria-disabled') ?? next?.hasAttribute('disabled')).toBeTruthy()
  })

  it('goes back to the current phase before the file opens, and says not found without a file', async () => {
    read.tunnel = tunnel({
      current: 'vehicle',
      phases: (tunnel().phases ?? []).map((p) =>
        p.key === 'entity_file'
          ? { ...p, state: 'locked', lockedBy: 'vehicle' }
          : p.key === 'vehicle'
            ? { ...p, state: 'current' }
            : p,
      ),
    })
    await expect(element()).rejects.toThrow(`redirect /engagement/${ID}/entite`)
    read.tunnel = tunnel()
    read.file = null
    await expect(element()).rejects.toThrow('not found')
  })
})

describe('INV-61’s states (D1 (suite) v20)', () => {
  it('says a waiver asked, who decides, and why the section waits (states 2, 5)', async () => {
    const asked = item({
      id: 'r-vote',
      kind: 'voting_rights_clause',
      section: 'ownership',
      status: 'waiver_requested',
      messages: 1,
      waiverAsked: {
        reason: 'La SAS ne détient aucune part démembrée.',
        at: '2026-12-08T09:12:00Z',
        by: { name: 'Paul Estève', you: true },
      },
    })
    read.file = file([
      section('ownership', [asked, ...OWNERSHIP.slice(4)], { sendRefusal: 'waiver_pending' }),
    ])
    const body = await page()
    const line = lineOf('Clause des statuts sur les droits de vote')
    expect(all('.iv-req__meta', line).map(text)).toEqual([
      'Dispense demandéePEVous · le 08/12/2026 · 1 message',
      'Votre motif : « La SAS ne détient aucune part démembrée. »',
      'La conformité de 1vest décide : rien à faire d’ici là.',
    ])
    expect(line?.querySelector('[aria-haspopup]')).toBeNull()
    const card = body.querySelector('.iv-foldcard')
    expect(text(card?.querySelector('.iv-foldcard__state'))).toBe('Attend 1vest')
    expect(text(card?.querySelector('.iv-foldcard__foot'))).toBe(
      'Ouvrir la sectionEnvoi possible après la réponse de 1vest sur la dispense.',
    )
    // Asked by someone else: their name, and « Motif » (« qui l'a demandée »).
    read.file = file([
      section(
        'ownership',
        [
          {
            ...asked,
            waiverAsked: {
              reason: 'La SAS ne détient aucune part démembrée.',
              at: '2026-12-08T09:12:00Z',
              by: { name: 'Hugues Montclar', you: false },
            },
          },
          ...OWNERSHIP.slice(4),
        ],
        { sendRefusal: 'waiver_pending' },
      ),
    ])
    await page()
    expect(
      all('.iv-req__meta', lineOf('Clause des statuts sur les droits de vote')).map(text),
    ).toEqual([
      'Dispense demandéeHMHugues Montclar · le 08/12/2026 · 1 message',
      'Motif : « La SAS ne détient aucune part démembrée. »',
      'La conformité de 1vest décide : rien à faire d’ici là.',
    ])
  })

  it('says a waiver refused, with its message to read, the piece to provide again (state 3)', async () => {
    const back = item({
      id: 'r-vote',
      kind: 'voting_rights_clause',
      section: 'ownership',
      status: 'requested',
      messages: 2,
      waiverRefused: { message: 'Les statuts prévoient l’usufruit.', at: '2026-12-09T14:40:00Z' },
      can: FULL,
    })
    read.file = file([section('ownership', [back])])
    await page()
    expect(
      text(lineOf('Clause des statuts sur les droits de vote')?.querySelector('.iv-req__reason')),
    ).toBe('Dispense refusée. Les statuts prévoient l’usufruit. Lire le message')
  })

  it('says a file 1vest validated, and « Continuer » sends the order to its review (state 7)', async () => {
    const accepted = (i: EntityFileItem) => ({
      ...i,
      status: 'accepted' as const,
      providedAt: '2026-03-10T10:00:00Z',
      acceptedAt: '2026-03-12T10:00:00Z',
      rejection: null,
      linksProposed: 0,
      can: CAN,
    })
    read.file = file(
      [
        section('ownership', OWNERSHIP.map(accepted), {
          state: 'complete',
          acceptedAt: '2026-03-12T10:00:00Z',
        }),
        section('tax', TAX.map(accepted), {
          state: 'complete',
          acceptedAt: '2026-03-12T10:00:00Z',
        }),
      ],
      { status: 'approved' },
    )
    read.file = { ...(read.file as EntityFile), servedFor: { fund: '1vest Direct Lending VIII' } }
    // Before 1vest's review starts, the commitment is not open yet.
    read.tunnel = tunnel({
      status: 'vehicle_selected',
      phases: (tunnel().phases ?? []).map((p) =>
        p.key === 'commitment' ? { ...p, state: 'locked', lockedBy: 'commitment' } : p,
      ),
    })
    read.vehicle = vehicle('2026-03-12T10:00:00Z')
    const host = await mount()
    const banner = host.querySelector('.iv-banner--success')
    expect(text(banner)).toContain('Dossier validé par 1vest le 12/03/2026')
    expect(text(banner).replace(nb, ' ')).toContain(
      'Il a servi à la souscription de Corbélie Participations SAS à 1vest Direct Lending VIII.',
    )
    expect(text(banner)).toContain('Rien n’est à fournir ni à envoyer')
    expect(text(host.querySelector('.iv-filehead__progress'))).toBe(
      '6 pièces sur 6 sont fournies et acceptées. Holding patrimoniale ou familiale.',
    )
    expect(text(host.querySelector('.iv-journey__foot'))).toContain('Dossier validé')
    expect(all('.iv-foldcard', host).every((c) => !(c as HTMLDetailsElement).open)).toBe(true)
    await click(host.querySelector('.iv-journey__next') ?? undefined)
    expect(actions.startReview).toHaveBeenCalledWith(ID)
    expect(push).toHaveBeenCalledWith(`/engagement/${ID}/engagement`)
    // A reader of the same validated file may not start 1vest's review: « Continuer » is
    // locked with why, before any click (#897, v20 state 8).
    act(() => root?.unmount())
    actions.startReview.mockClear()
    read.file = { ...(read.file as EntityFile), canFill: false }
    const reader = await mount()
    const next = reader.querySelector('.iv-journey__next')
    expect(next?.getAttribute('aria-disabled')).toBe('true')
    await click(next ?? undefined)
    expect(actions.startReview).not.toHaveBeenCalled()
  })

  it('gives a reader a line that says why, and nothing to act with (state 8)', async () => {
    // The outside adviser reads it so too, though core lets him give a piece (#721 28.8): no
    // drawn state offers him the menu.
    const readOnly = (i: EntityFileItem) => ({ ...i, can: { ...CAN, assign: true, waive: true } })
    read.file = file(
      [section('ownership', OWNERSHIP.map(readOnly)), section('people', PEOPLE.map(readOnly))],
      { canFill: false, team: [{ ...PAUL, you: false }, HUGUES] },
    )
    const body = await page()
    expect(text(body.querySelector('.iv-pagecols__main .iv-whoacts'))).toBe(
      'Vous consultez ce dossier : Paul Estève le prépare, avec les signataires de l’entité. Pour une pièce, écrivez-lui dans ses échanges.',
    )
    expect(body.querySelector('.iv-segmented')).toBeNull()
    expect(body.querySelector('[aria-haspopup="menu"]')).toBeNull()
    // The people's page reads to him too (v29 point 2): only « Ouvrir la section », no « Fournir ».
    expect(
      all('a', body)
        .filter((a) => text(a) === 'Ouvrir la section')
        .map((a) => a.getAttribute('href')),
    ).toEqual([`/engagement/${ID}/dossier/detention`, `/engagement/${ID}/dossier/personnes`])
    expect(all('a, button', body).some((b) => text(b) === 'Fournir')).toBe(false)
    expect(text(body.querySelector('.iv-filehead__blocks li'))).toBe('3 pièces à fournir')
  })
})

describe('INV-61 beside INV-62', () => {
  it('says why the identity section waits while an answer is owed (#573)', async () => {
    read.file = file([
      section('identity', IDENTITY, { sendRefusal: 'answers_missing' }),
      section('tax', TAX, { state: 'complete', sendRefusal: 'nothing_to_send' }),
    ])
    const body = await page()
    const card = all('.iv-foldcard', body).find(
      (c) => text(c.querySelector('.iv-foldcard__title')) === 'Identité de l’entité',
    )
    expect(text(card?.querySelector('.iv-foldcard__foot'))).toBe(
      'Ouvrir la sectionEnvoi possible une fois toutes les réponses de la section données.',
    )
  })

  it('names on « Détention et contrôle » the owners added with no link yet ((suite) v34 2 b)', async () => {
    read.file = file([
      section('ownership', OWNERSHIP, {
        sendRefusal: 'answers_missing',
        linksOwed: ['Sacha Delorme'],
      }),
    ])
    const body = await page()
    const card = all('.iv-foldcard', body).find(
      (c) => text(c.querySelector('.iv-foldcard__title')) === 'Détention et contrôle',
    )
    expect(text(card?.querySelector('.iv-foldcard__foot'))).toBe(
      'Ouvrir la sectionEncore 1 lien à déclarer : Sacha Delorme',
    )
  })

  it('opens INV-62’s page to a reader and once the file went whole, none past the review', async () => {
    const opens = async () =>
      all('a', await page())
        .filter((a) => text(a) === 'Ouvrir la section')
        .map((a) => a.getAttribute('href'))
    // Gone whole to 1vest: its page says so ((suite) v29 point 3).
    read.file = file([section('identity', IDENTITY)], { status: 'submitted' })
    expect(await opens()).toEqual([`/engagement/${ID}/dossier/identite`])
    // A reader reads it ((suite) v29 point 2).
    read.file = file([section('identity', IDENTITY)], { canFill: false })
    expect(await opens()).toEqual([`/engagement/${ID}/dossier/identite`])
    // Past 1vest's review, which D1 does not draw there (#897).
    read.file = file([section('identity', IDENTITY)], { status: 'approved' })
    expect(await opens()).toEqual([])
  })

  it('leads « Fournir », « Remplacer » and « Voir la première » to the piece on INV-62’s page (v29 point 1)', async () => {
    const owed = [
      item({
        id: 'r-statuts',
        kind: 'articles_of_association',
        section: 'identity',
        status: 'requested',
        dueOn: '2026-12-18',
        can: { ...CAN, provide: true, assign: true, waive: true },
      }),
      item({
        id: 'r-accounts',
        kind: 'annual_accounts',
        section: 'identity',
        status: 'refused',
        rejection: { code: 'incomplete', message: 'Document incomplet. Les annexes manquent.' },
        can: { ...CAN, replace: true },
      }),
      ...IDENTITY,
    ]
    read.file = file([section('identity', owed), section('tax', TAX)])
    const host = await mount()
    const inv62 = `/engagement/${ID}/dossier/identite`
    const provide = all('a', host.querySelector('#piece-r-statuts')?.closest('li') ?? host).find(
      (a) => text(a) === 'Fournir',
    )
    expect(provide?.getAttribute('href')).toBe(`${inv62}#piece-r-statuts`)
    expect(provide?.className.includes('iv-button--primary')).toBe(true)
    // Its « … » stays beside it.
    expect(
      host
        .querySelector('#piece-r-statuts')
        ?.closest('li')
        ?.querySelector('[aria-haspopup="menu"]'),
    ).toBeTruthy()
    const replace = all('a', host.querySelector('#piece-r-accounts')?.closest('li') ?? host).find(
      (a) => text(a) === 'Remplacer',
    )
    expect(replace?.getAttribute('href')).toBe(`${inv62}#piece-r-accounts`)
    expect(replace?.className.includes('iv-button--secondary')).toBe(true)
    // Never a file picker here.
    expect(host.querySelector('input[type="file"], .iv-drop')).toBeNull()
    const first = all('.iv-whoacts a', host).find((a) => text(a) === 'Voir la première')
    // A piece to replace before one to provide ((suite) v29 1g).
    expect(first?.getAttribute('href')).toBe(`${inv62}#piece-r-accounts`)
    // A reader has no gesture.
    read.file = file([section('identity', owed)], { canFill: false })
    const body = await page()
    for (const label of ['Fournir', 'Remplacer'])
      expect(all('a, button', body).some((b) => text(b) === label)).toBe(false)
  })

  it('opens INV-66’s page, and leads « Fournir » to its piece there (v29 points 22, 25)', async () => {
    const evidence = item({
      id: 'r-evidence',
      kind: 'source_of_funds_statement',
      section: 'funds_and_account',
      status: 'requested',
      can: { ...CAN, provide: true },
    })
    read.file = file([section('funds_and_account', [evidence])])
    const host = await mount()
    const inv66 = `/engagement/${ID}/dossier/origine`
    expect(
      all('a', host)
        .filter((a) => text(a) === 'Ouvrir la section')
        .map((a) => a.getAttribute('href')),
    ).toEqual([inv66])
    const provide = all('a', host.querySelector('#piece-r-evidence')?.closest('li') ?? host).find(
      (a) => text(a) === 'Fournir',
    )
    expect(provide?.getAttribute('href')).toBe(`${inv66}#piece-r-evidence`)
  })

  it('lists a piece asked after a report in the person’s name, « Fournir » to the card ((suite) v33 2 b)', async () => {
    const asked = item({
      id: 'r-asked',
      kind: 'people_identity_documents',
      section: 'people',
      status: 'requested',
      dueOn: '2026-12-21',
      messages: 1,
      askedFor: {
        personId: 'p-hugues',
        name: 'Hugues Montclar',
        info: 'identity',
        field: 'birth_date',
        reportedAt: '2026-12-13T09:00:00Z',
        askedAt: '2026-12-14T10:00:00Z',
      },
      can: { ...CAN, provide: true },
    })
    read.file = file([section('people', [asked])])
    const body = await page()
    const line = body.querySelector('#piece-r-asked')?.closest('li') ?? body
    expect(text(line)).toContain('Pièce d’identité plus récente de Hugues Montclar')
    expect(text(line)).toContain('Demandée le 14/12/2026')
    expect(text(line)).not.toContain('Avant le')
    expect(text(line)).toContain(
      'Pour vérifier sa date de naissance, après votre signalement du 13/12/2026.',
    )
    const go = all('a', line).filter((a) => text(a) === 'Fournir')
    expect(go.map((a) => a.getAttribute('href'))).toEqual([
      `/engagement/${ID}/dossier/personnes#personne-p-hugues`,
    ])
    // Who may not give it reads the line, with no gesture.
    read.file = file([section('people', [{ ...asked, can: CAN }])])
    const none = await page()
    expect(
      all('a', none.querySelector('#piece-r-asked')?.closest('li') ?? none).some(
        (a) => text(a) === 'Fournir',
      ),
    ).toBe(false)
  })

  it('lists a piece asked after a report on a link, « Fournir » to the link (D1 (suite) v62 21 d’)', async () => {
    const asked = item({
      id: 'r-deed',
      kind: 'dismemberment_deed',
      section: 'ownership',
      status: 'requested',
      dueOn: '2026-12-21',
      messages: 1,
      askedForLink: {
        linkId: 'l-aur-sc',
        name: 'Aurélie Montclar',
        reportedAt: '2026-12-17T09:00:00Z',
        askedAt: '2026-12-18T10:00:00Z',
      },
      can: { ...CAN, provide: true },
    })
    read.file = file([section('ownership', [asked])])
    const body = await page()
    const line = body.querySelector('#piece-r-deed')?.closest('li') ?? body
    expect(text(line)).toContain('Demandée le 18/12/2026')
    expect(text(line)).toContain(
      'Pour vérifier le lien d’Aurélie Montclar dans Détention et contrôle, après votre signalement du 17/12/2026.',
    )
    const go = all('a', line).filter((a) => text(a) === 'Fournir')
    expect(go.map((a) => a.getAttribute('href'))).toEqual([
      `/engagement/${ID}/dossier/detention#lien-l-aur-sc`,
    ])
  })

  it('leads the refused people’s item to the refusal on INV-64, never « Remplacer » ((suite) v32 2 a)', async () => {
    const refused = [
      item({
        id: 'r-ids',
        kind: 'people_identity_documents',
        section: 'people',
        status: 'refused',
        rejection: { code: 'illegible', message: 'Copie illisible.' },
        can: { ...CAN, replace: true },
      }),
    ]
    read.file = file([section('people', refused)])
    const body = await page()
    const line = body.querySelector('#piece-r-ids')?.closest('li') ?? body
    const see = all('a', line).filter((a) => text(a) === 'Voir les personnes')
    expect(see.map((a) => a.getAttribute('href'))).toEqual([
      `/engagement/${ID}/dossier/personnes#refus`,
    ])
    expect(see[0]?.className.includes('iv-button--secondary')).toBe(true)
    expect(all('a, button', line).some((b) => text(b) === 'Remplacer')).toBe(false)
    expect(text(line)).not.toContain('Votre contact 1vest vous explique la raison.')
    // No message the team reads (an adviser's, a code alone): a neutral note, no reason (v34 7 b).
    const bareItems = [
      { ...(refused[0] as EntityFileItem), rejection: { code: 'illegible', message: null } },
    ]
    read.file = file([section('people', bareItems)], { team: [] })
    const bare = await page()
    const bareLine = bare.querySelector('#piece-r-ids')?.closest('li') ?? bare
    expect(text(bareLine)).toContain('Votre contact 1vest vous explique la raison.')
    expect(text(bareLine)).not.toContain('Copie illisible.')
    expect(all('a', bareLine).some((a) => text(a) === 'Voir les personnes')).toBe(true)
    // The only note drawn on this line, whoever is on the file.
    read.file = file([section('people', bareItems)])
    const viaAdviser = await page()
    expect(text(viaAdviser.querySelector('#piece-r-ids')?.closest('li'))).toContain(
      'Votre contact 1vest vous explique la raison.',
    )
    // Another item refused with no message reads no such note (v34 7 covers the people's).
    read.file = file([
      section('identity', [
        item({
          id: 'r-kbis',
          kind: 'kbis',
          section: 'identity',
          status: 'refused',
          rejection: { code: 'illegible', message: null },
        }),
      ]),
    ])
    const other = await page()
    expect(text(other.querySelector('#piece-r-kbis')?.closest('li'))).not.toContain(
      'vous explique la raison',
    )
    // Nobody to replace it (`core`'s `can.replace`), or a reader: no gesture.
    for (const over of [
      { items: [{ ...(refused[0] as EntityFileItem), can: CAN }], canFill: true },
      { items: refused, canFill: false },
    ]) {
      read.file = file([section('people', over.items)], { canFill: over.canFill })
      const other = await page()
      expect(all('a', other).some((a) => text(a) === 'Voir les personnes')).toBe(false)
    }
  })
})

describe('INV-61’s gestures', () => {
  it('gives a piece to someone who fills the file, never the adviser, and says so (point 1)', async () => {
    const host = await mount()
    await click(menuOf('Déclaration des bénéficiaires effectifs', host))
    expect(all('[role="menuitem"]', host).map(text)).toEqual([
      'Attribuer à quelqu’un d’autre',
      'Non applicableDemander à 1vest une dispense',
    ])
    await click(button('Attribuer à quelqu’un d’autre', host))
    const dialog = document.querySelector('[role="dialog"]') as HTMLElement
    expect(all('.iv-radiocard', dialog).map(text)).toEqual([
      'Paul Estève (vous)Prépare le dossier de l’entité',
      'Hugues MontclarPrésident',
      'Aurélie MontclarDirectrice générale, signataire',
    ])
    // The current one is ticked, and the button waits for another choice.
    const go = button('Attribuer à Hugues Montclar', dialog)
    expect(go?.getAttribute('aria-disabled')).toBe('true')
    await click(all('.iv-radiocard input', dialog)[2])
    await click(button('Attribuer à Aurélie Montclar', dialog))
    expect(actions.assignItem).toHaveBeenCalledWith(ID, 'r-bo', 'u-aurelie')
    expect(text(document.querySelector('.iv-toasts'))).toContain(
      'Pièce attribuée à Aurélie Montclar.',
    )
    expect(refresh).toHaveBeenCalled()
  })

  it('asks a waiver only with a reason, said at the click (point 1)', async () => {
    const host = await mount()
    await click(menuOf('Clause des statuts sur les droits de vote', host))
    await click(all('[role="menuitem"]', host)[1])
    const dialog = document.querySelector('[role="dialog"]') as HTMLElement
    expect(text(dialog)).toContain('0 caractère sur 2 000')
    await click(button('Demander la dispense', dialog))
    expect(actions.askWaiver).not.toHaveBeenCalled()
    expect(text(dialog.querySelector('.iv-field__error'))).toBe(
      'Indiquez pourquoi cette pièce ne vous concerne pas : 1vest en a besoin pour décider.',
    )
    const area = dialog.querySelector('textarea') as HTMLTextAreaElement
    expect(document.activeElement).toBe(area)
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
      set?.call(area, 'Sans objet pour la SAS.')
      area.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await click(button('Demander la dispense', dialog))
    expect(actions.askWaiver).toHaveBeenCalledWith(ID, 'r-vote', 'Sans objet pour la SAS.')
  })

  it('« À moi » keeps the reader’s pieces to provide, else says what is left to the others (point 6)', async () => {
    const host = await mount()
    await click(button('À moi', host))
    expect(all('.iv-req__title', host).map(text)).toEqual([
      'Acte de démembrement des parts',
      'Pièce d’identité de chaque représentant légal, signataire et bénéficiaire effectif',
    ])
    act(() => root?.unmount())
    read.file = file([section('ownership', OWNERSHIP.slice(1))])
    const again = await mount()
    await click(button('À moi', again))
    expect(text(again.querySelector('.iv-empty'))).toContain(
      'Il reste 2 pièces à fournir, attribuées à d’autres personnes de l’équipe.',
    )
    await click(button('Voir tout le dossier', again))
    expect(again.querySelector('.iv-empty')).toBeNull()
  })

  it('opens a piece’s thread in a window, its field only where 1vest asked (point 4)', async () => {
    actions.threadOf.mockResolvedValueOnce({
      canWrite: false,
      lines: [
        {
          id: 'm-1',
          who: 'Vous',
          time: '08/12/2026 à 10:12',
          dateTime: '2026-12-08T09:12:00Z',
          mine: true,
          body: 'Demande de dispense : Sans objet.',
        },
        {
          id: 'm-2',
          who: '1vest, conformité',
          initials: '1V',
          time: '09/12/2026 à 15:40',
          dateTime: '2026-12-09T14:40:00Z',
          mine: false,
          body: 'Merci de la déposer.',
        },
      ],
    })
    const host = await mount()
    await click(button('2 messages', host))
    const dialog = document.querySelector('[role="dialog"]') as HTMLElement
    expect(actions.threadOf).toHaveBeenCalledWith('r-deed')
    expect(text(dialog.querySelector('h2'))).toBe('Acte de démembrement des parts')
    expect(text(dialog.querySelector('.iv-thread__meta'))).toBe(
      'Détention et contrôle · attribuée à vous. Réponse attendue avant le 04/12/2026.',
    )
    expect(all('.iv-msg', dialog).map((m) => text(m.querySelector('.iv-msg__body')))).toEqual([
      'Demande de dispense : Sans objet.',
      'Merci de la déposer.',
    ])
    expect(dialog.querySelector('textarea')).toBeNull()
    expect(text(dialog.querySelector('.iv-thread__closed'))).toBe(
      'Vous pourrez répondre ici si 1vest vous pose une question sur cette pièce.',
    )
  })
})

describe('INV-61 outside any order, from INV-71 « Entités » (#1176)', () => {
  const frame = {
    key: 'entity_h-aubrelle',
    dossier: '/entites/h-aubrelle/dossier',
    back: { href: '/entites/h-aubrelle/dossier', to: 'dossier' as const },
    phases: null,
    at: 0,
    who: null,
    contact: null,
    name: 'Montclar Aubrelle SAS',
    approvedAt: null,
    line: 'SAS · SIREN (fictif) 900 000 033 · Lyon',
    nextReviewAt: null,
    update: null,
    order: null,
  }

  const show = async (sent?: string) => {
    // One page at a time: the toast sits in a region of the document, not of the page.
    await act(async () => root?.unmount())
    document.body.innerHTML = ''
    const el = (await EntityFileView({ frame, sent })) as ReactElement
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    await act(async () => root?.render(el))
    return host
  }
  const footOf = (host: HTMLElement) =>
    all('button', host.querySelector('.iv-journey__foot') ?? undefined).map(text)

  it('heads the space with « Entités », the title, INV-71’s badge and the card’s line (v61 1 a)', async () => {
    read.vehicle = null
    read.file = v269()
    const host = await show()
    const head = host.querySelector('.test-spacehead')
    expect(text(head?.querySelector('h1'))).toBe('Dossier de Montclar Aubrelle SAS')
    const back = head?.querySelector('a.iv-link--back')
    expect([back?.getAttribute('href'), text(back)]).toEqual([ENTITIES, 'Entités'])
    expect(text(head?.querySelector('.iv-badge--plain'))).toBe('À compléter')
    expect(text(head).replace(nb, ' ')).toContain('SAS · SIREN (fictif) 900 000 033 · Lyon')
    // Neither the tunnel's title, its phases, its risk caption nor « Non applicable »'s box.
    expect(host.querySelector('.iv-journey__head h1')).toBeNull()
    expect(host.querySelector('.iv-phases')).toBeNull()
    expect(host.querySelector('.inv-tunnel-risk')).toBeNull()
    expect(host.querySelector('#h-na')).toBeNull()
    expect(text(host.querySelector('#h-ordre'))).toBe('Dans l’ordre que vous voulez')
    expect(text(host).replace(nb, ' ')).toContain(
      'Une question sur ce dossier ? Votre contact chez 1vest vous répond.',
    )
    // « Reprendre plus tard » alone, back to « Entités »: no « Continuer », no « sur mobile ».
    expect(host.querySelector('.iv-journey__next')).toBeNull()
    expect(footOf(host)).toEqual(['Reprendre plus tard'])
    await click(button('Reprendre plus tard', host))
    expect(push).toHaveBeenCalledWith(ENTITIES)
  })

  it('names 1vest’s correction, « Corriger » to the section to correct (v61 1 b)', async () => {
    read.file = file([section('ownership', OWNERSHIP)], { status: 'info_requested' })
    const host = await show()
    expect(text(host.querySelector('.test-spacehead .iv-badge--warning'))).toBe('À corriger')
    const banner = host.querySelector('.iv-banner--warning')
    expect(text(banner)).toContain('1vest demande une correction')
    const refused = OWNERSHIP.find((i) => i.status === 'refused')?.rejection?.message
    expect(refused && text(banner).includes(refused)).toBe(true)
    const fix = banner?.querySelector('a')
    // INV-63 has its page outside an order too (#1224): the section, at the refused piece.
    expect([text(fix), fix?.getAttribute('href')]).toEqual([
      'Corriger',
      '/entites/h-aubrelle/dossier/detention#piece-r-deed',
    ])
    expect(footOf(host)).toEqual(['Reprendre plus tard'])
  })

  it('« Corriger » opens the section of the refused piece at that piece, when it has a page', async () => {
    const refused = item({
      id: 'r-statuts',
      kind: 'articles_of_association',
      section: 'identity',
      status: 'refused',
      rejection: { code: 'incomplete', message: 'Statuts non signés.' },
      can: { ...CAN, replace: true },
    })
    read.file = file([section('identity', [refused])], { status: 'info_requested' })
    const host = await show()
    const fix = host.querySelector('.iv-banner--warning a')
    expect([text(fix), fix?.getAttribute('href')]).toEqual([
      'Corriger',
      '/entites/h-aubrelle/dossier/identite#piece-r-statuts',
    ])
  })

  it('in review, says so with « Écrire à 1vest », and leads back to the entities alone (v61 1 c)', async () => {
    // A piece still given to the reader, with every gesture `core` would allow on an open file:
    // 1vest holds the file, so none of them shows (« aucun bouton qui modifie »).
    const owed = item({
      id: 'r-owed',
      kind: 'articles_of_association',
      section: 'identity',
      status: 'requested',
      can: FULL,
    })
    read.file = file([section('identity', [...IDENTITY, owed])], {
      status: 'in_review',
      submittedAt: '2026-12-10T09:00:00Z',
    })
    const host = await show()
    expect(text(host.querySelector('.test-spacehead .iv-badge--info'))).toBe('En revue par 1vest')
    const banner = host.querySelector('.iv-banner')
    expect(text(banner)).toContain('Le dossier est en revue chez 1vest depuis le 10/12/2026')
    expect(banner?.querySelector('.iv-i')?.getAttribute('style')).toContain('hourglass')
    // No « À vous », no piece's « … » menu, no « Fournir » (v61 1 c).
    expect(host.querySelector('.iv-whoacts')).toBeNull()
    expect(host.querySelector('.inv-ef-menucell')).toBeNull()
    expect(all('a, button', host).map(text).includes('Fournir')).toBe(false)
    // « Écrire à 1vest » to the contact page on the file (INV-105), as the frame draws it.
    const write = banner?.querySelector('a')
    expect([text(write), write?.getAttribute('href')]).toEqual([
      'Écrire à 1vest',
      '/profil/aide?sujet=investor_file',
    ])
    // Nothing to change: no save time in the head (v61 1 c).
    expect(text(host.querySelector('.test-spacehead')).includes('Enregistré')).toBe(false)
    expect(footOf(host)).toEqual(['Revenir aux entités'])
    await click(button('Revenir aux entités', host))
    expect(push).toHaveBeenCalledWith(ENTITIES)
  })

  it('not validated, says so and writes to the contact (v61 1 d)', async () => {
    read.file = file([section('identity', IDENTITY)], { status: 'rejected' })
    const el = (await EntityFileView({
      frame: { ...frame, contact: { name: 'G. A.', email: 'contact@exemple.fr', phone: null } },
    })) as ReactElement
    document.body.innerHTML = renderToStaticMarkup(el)
    const banner = document.querySelector('.iv-banner--error')
    expect(text(banner)).toContain('1vest n’a pas validé ce dossier')
    expect(banner?.querySelector('a')?.getAttribute('href')).toBe(
      '/profil/aide?sujet=investor_file',
    )
    expect(document.querySelector('.iv-journey__next')).toBeNull()
  })

  it('validated, offers « Mettre à jour » beside « Dossier validé » (v61 2)', async () => {
    const accepted = (i: EntityFileItem) => ({
      ...i,
      status: 'accepted' as const,
      acceptedAt: '2026-12-14T10:00:00Z',
      rejection: null,
      can: CAN,
    })
    read.file = file([section('tax', TAX.map(accepted), { state: 'complete' })], {
      status: 'approved',
      holderId: 'h-aubrelle',
    })
    const host = await show()
    expect(text(host.querySelector('.test-spacehead .iv-badge--success'))).toBe('À jour')
    expect(text(host.querySelector('.iv-banner--success')).replace(nb, ' ')).toContain(
      'le dossier se confirme à la prochaine souscription de l’entité',
    )
    expect(host.querySelector('#h-ordre')).toBeNull()
    expect(footOf(host)).toEqual(['Revenir aux entités', 'Mettre à jour'])
    expect(host.querySelector('.iv-journey__next')?.className).toContain('iv-button--secondary')
    // As INV-71's card: `core` opens the update, then its page (#1225).
    await click(button('Mettre à jour', host))
    expect(opens.openEntityUpdate).toHaveBeenCalledWith('h-aubrelle')
    expect(push).toHaveBeenCalledWith(updateOf('h-aubrelle'))
    // Refused (the file moved on): no page that would send back to « Entités », a fresh read.
    opens.openEntityUpdate.mockResolvedValueOnce({ ok: false })
    push.mockClear()
    await click(button('Mettre à jour', await show()))
    expect(push).not.toHaveBeenCalled()
    // To a reader, no « Mettre à jour »: `core` would refuse it.
    read.file = { ...(read.file as EntityFile), canFill: false }
    expect(footOf(await show())).not.toContain('Mettre à jour')
  })

  it('names in a toast the section a page just sent, and only one with a page (v61 3 c)', async () => {
    read.file = v269()
    await show('tax')
    expect(text(document.querySelector('.iv-toast'))).toContain(
      'Auto-certification fiscale envoyée à 1vest pour revue.',
    )
    await show('ownership')
    expect(text(document.querySelector('.iv-toast'))).toContain(
      'Détention et contrôle envoyés à 1vest pour revue.',
    )
    await show('constructor')
    expect(document.querySelector('.iv-toast')).toBeNull()
    await show('javascript:alert(1)')
    expect(document.querySelector('.iv-toast')).toBeNull()
  })

  it('opens its sections under the entity’s address', async () => {
    read.file = file([section('identity', IDENTITY)], { status: 'submitted' })
    document.body.innerHTML = renderToStaticMarkup(
      (await EntityFileView({ frame })) as ReactElement,
    )
    expect(
      all('a')
        .filter((a) => text(a) === 'Ouvrir la section')
        .map((a) => a.getAttribute('href')),
    ).toEqual(['/entites/h-aubrelle/dossier/identite'])
  })
})
