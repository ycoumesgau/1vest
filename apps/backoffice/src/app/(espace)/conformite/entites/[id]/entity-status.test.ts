import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { formatsOf } from '../../../../../lib/formats'
import type {
  BeneficialOwner,
  EntityStatusRow,
  Ownership,
  OwnershipLink,
} from '../../../../../lib/ownership'

const core = vi.hoisted(() => ({ write: vi.fn() }))
vi.mock('../../../../../lib/core', () => core)
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))
vi.mock('@1vest/portal/server', () => ({ PATHS: { signIn: '/connexion' } }))
vi.mock('../../../_parts/overlay', () => ({
  UrlPanel: ({
    title,
    sub,
    needs,
    children,
  }: {
    title: string
    sub?: string
    needs?: string[]
    children: ReactNode
  }) =>
    createElement(
      'section',
      { 'data-panel': title, 'data-sub': sub, 'data-needs': needs?.join(' ') },
      children,
    ),
}))
const { OwnershipBlock, OwnersBlock } = await import('./ownership')
const { OwnershipPanels } = await import('./ownership-panels')
const { ownershipAction } = await import('./actions')
const { statusSourceReady } = await import('./entity-status-fields')

/**
 * INV-63 B3 in BO-42 (D3 v232 points 3 to 4 quater): a control by other means the entity's team
 * declared, then accepted and a candidate of block 2; a status the team declared on an entity it
 * added, undecided, confirmed, not retained; their panels and what they send `core`.
 */
const w = { ...formatsOf('fr'), me: { user: { id: 'isabelle' } } } as unknown as Parameters<
  typeof OwnershipBlock
>[0]['w']
const me = { id: 'isabelle', name: 'Isabelle K.' }
const who = (u: { id: string; name: string | null } | null) =>
  u?.id === 'isabelle' ? 'vous' : (u?.name ?? '')
const DECLARED = '2026-11-10T13:30:00.000Z'
const DECIDED = '2026-11-11T09:00:00.000Z'
const DETAIL =
  'Le pacte d’associés de la SC (article 5) lui donne un droit de veto sur la nomination du gérant.'
const paul = { id: 'paul', name: 'Paul Estève', role: 'preparer' }
const link = (l: Partial<OwnershipLink> & Pick<OwnershipLink, 'id' | 'from' | 'to'>) =>
  ({
    type: 'owns_capital',
    percentBp: 8000,
    status: 'validated',
    proposedBy: null,
    source: null,
    validatedBy: me,
    validatedAt: DECLARED,
    corrected: null,
    reopens: [],
    added: null,
    declared: null,
    refused: null,
    correctedByClient: null,
    ...l,
  }) as OwnershipLink
const control = (l: Partial<OwnershipLink> = {}) =>
  link({
    id: 'c1',
    from: 'r',
    to: 'sc',
    type: 'controls',
    percentBp: null,
    status: 'declared',
    proposedBy: 'client',
    validatedBy: null,
    validatedAt: null,
    declared: { by: paul, at: DECLARED, modifiedAt: null },
    control: { means: 'veto', detail: DETAIL },
    ...l,
  })
const varnessac = (l: Partial<OwnershipLink> = {}) =>
  link({
    id: 'v1',
    from: 'v',
    to: 'sc',
    percentBp: 4000,
    status: 'declared',
    proposedBy: 'client',
    validatedBy: null,
    validatedAt: null,
    declared: { by: paul, at: DECLARED, modifiedAt: null },
    ...l,
  })
const row = (r: Partial<EntityStatusRow> = {}): EntityStatusRow => ({
  organisationId: 'v',
  declared: { by: paul, at: DECLARED },
  statuses: [{ status: 'listed', decision: null }],
  undecided: true,
  incomplete: false,
  ...r,
})
const graph = (links: OwnershipLink[], o: Partial<Ownership> = {}): Ownership => ({
  decidable: true,
  subject: 'sas',
  nodes: [
    {
      id: 'sas',
      kind: 'organisation',
      name: 'Corbélie Participations SAS',
      legalForm: null,
      place: null,
      subscriber: true,
    },
    {
      id: 'sc',
      kind: 'organisation',
      name: 'SC Montclar Patrimoine',
      legalForm: 'SC',
      place: null,
      subscriber: false,
    },
    {
      id: 'v',
      kind: 'organisation',
      name: 'Varnessac SA',
      legalForm: 'Société anonyme',
      place: null,
      subscriber: false,
    },
    {
      id: 'r',
      kind: 'person',
      name: 'Romane Esquirol',
      firstNames: 'Romane',
      lastName: 'Esquirol',
      civility: 'Mme',
    },
  ],
  links: [link({ id: 'sc1', from: 'sc', to: 'sas' }), ...links],
  beneficialOwners: [],
  setAside: [],
  proposals: { validated: 0, corrected: 0, setAside: 0, open: 0 },
  declarations: { toDecide: 1, withClient: 0, accepted: 0 },
  pending: [],
  open: { links: 1, owners: 0 },
  ...o,
})
const block1 = (o: Ownership, open: string) =>
  renderToStaticMarkup(
    createElement(OwnershipBlock, { ownership: o, name: 'Corbélie', fileId: 'f', who, open, w }),
  ).replaceAll(' ', ' ')
const text = (html: string) => html.replace(/<[^>]+>/g, '')
const flagOf = (html: string, name: string) =>
  text(
    html.match(
      new RegExp(
        `${name}<\\/span>(?:(?!iv-node__name).)*?<span class="iv-node__flag">((?:<span [^>]*></span>)?[^<]*)</span>`,
      ),
    )?.[1] ?? '',
  )

describe('a control by other means the team declared (D3 v232 3, 3 bis)', () => {
  it('reads the means in bold, its « Précisions », and why the person is not a candidate yet', () => {
    const page = block1(graph([control()]), 'r')
    expect(page).toContain(
      'Contrôle de SC Montclar Patrimoine par un autre moyen : <b>un droit de veto</b>.',
    )
    expect(text(page)).toContain(`Précisions : « ${DETAIL} »`)
    expect(text(page)).toContain(
      'Pas candidate dans le bloc 2 tant que ce contrôle n’est pas accepté.',
    )
    expect(text(page).includes('Pas candidate dans le bloc 2 tant que son seul lien')).toBe(false)
    // Declared by the team with no civility: no gendered word guessed.
    const unknown = graph([control()], {
      nodes: graph([]).nodes.map((n) =>
        n.id === 'r' && n.kind === 'person' ? { ...n, civility: null } : n,
      ),
    })
    expect(text(block1(unknown, 'r'))).toContain(
      'Pas de candidature dans le bloc 2 tant que ce contrôle n’est pas accepté.',
    )
    // « Accepter » and « Refuser », as any declared link (v224).
    expect(page).toContain('name="action" value="accept_link"')
    expect(page).toContain('refuser-lien=c1')
  })

  it('reads accepted as a line of the node, and in block 2 by its means and the entity controlled', () => {
    const accepted = control({
      status: 'validated',
      validatedBy: me,
      validatedAt: DECIDED,
    })
    const owner: BeneficialOwner = {
      personId: 'r',
      name: 'Romane Esquirol',
      path: ['c1'],
      paths: [['c1']],
      sharePercentBp: null,
      capitalBp: 0,
      votesBp: 0,
      basis: 'other_means',
      legalRepresentative: false,
      decision: 'candidate',
      decidedBy: null,
      decidedAt: null,
      reason: null,
      reopened: null,
      cancelled: null,
    }
    const o = graph([accepted], { beneficialOwners: [owner] })
    expect(text(block1(o, 'r'))).toContain(
      'Contrôle de SC Montclar Patrimoine par un autre moyen : un droit de veto',
    )
    const block2 = text(
      renderToStaticMarkup(createElement(OwnersBlock, { ownership: o, fileId: 'f', who, w })),
    ).replaceAll(' ', ' ')
    expect(block2).toContain(
      'Contrôle par d’autres moyens : un droit de veto sur SC Montclar Patrimoine, qui détient 80 % de Corbélie Participations SAS.',
    )
    expect(block2).toContain(`Déclaré par le client, accepté par vous le 11/11/2026. « ${DETAIL} »`)
  })
})

describe('a status the team declared on an entity it added (D3 v232 4 to 4 quater)', () => {
  it('flags the entity, decides the status apart from its link, and says the branch stops', () => {
    const o = graph([varnessac()], {
      entityStatuses: [row()],
      declarations: { toDecide: 2, withClient: 0, accepted: 0 },
    })
    const page = block1(o, 'v')
    expect(flagOf(page, 'Varnessac SA')).toBe('Déclarée cotée, à confirmer')
    expect(page).toContain('iv-icon-group)" aria-hidden="true"></span>Déclarée cotée')
    expect(text(page)).toContain('Un lien et un statut, sur Varnessac SA.')
    expect(text(page)).toContain(
      'Cotée, ou filiale d’une société cotée. L’équipe n’a déclaré personne au-dessus.',
    )
    expect(text(page)).toContain(
      'Déclaré par Paul Estève, préparateur de l’équipe, le 10/11/2026 à 14:30, en ajoutant l’entité. Sans pièce.',
    )
    expect(page).toContain('confirmer-statut=v')
    expect(page).toContain('ne-pas-retenir=v')
    expect(text(page)).toContain(
      'Branche arrêtée sur un statut à confirmer : personne n’est recherché au-dessus de Varnessac SA.',
    )
    // Under its name, its form and place, added by the client (frame 4).
    const placed = graph([varnessac()], {
      entityStatuses: [row()],
      nodes: graph([]).nodes.map((n) =>
        n.id === 'v' && n.kind === 'organisation'
          ? { ...n, place: { city: 'Bordeaux', country: 'FR' } }
          : n,
      ),
    })
    expect(text(block1(placed, 'v'))).toContain(
      'Société anonyme, Bordeaux, France. Ajoutée par le client',
    )
  })

  it('says a status alone, and holds no gesture out of review', () => {
    const o = graph([varnessac({ status: 'validated', validatedBy: me, validatedAt: DECIDED })], {
      entityStatuses: [row()],
    })
    expect(text(block1(o, 'v'))).toContain('Un statut, sur Varnessac SA.')
    const closed = block1({ ...o, decidable: false }, 'v')
    expect(closed.includes('confirmer-statut=v')).toBe(false)
    expect(closed.includes('ne-pas-retenir=v')).toBe(false)
  })

  it('reads confirmed on its source, with « Annuler », and no note of the branch', () => {
    const o = graph([varnessac({ status: 'validated', validatedBy: me, validatedAt: DECIDED })], {
      entityStatuses: [
        row({
          undecided: false,
          statuses: [
            {
              status: 'listed',
              decision: {
                kind: 'confirmed',
                by: me,
                at: DECIDED,
                reason: null,
                source: {
                  kind: 'public',
                  name: 'Liste des valeurs admises sur Euronext Paris',
                  consultedOn: '2026-11-11',
                },
              },
            },
            {
              status: 'regulated',
              decision: {
                kind: 'confirmed',
                by: me,
                at: DECIDED,
                reason: null,
                source: { kind: 'document', documentId: 'd1', title: 'Agrément de l’AMF' },
              },
            },
          ],
        }),
      ],
      declarations: { toDecide: 0, withClient: 0, accepted: 1 },
    })
    const page = block1(o, 'v')
    expect(flagOf(page, 'Varnessac SA')).toBe('Cotée, confirmé')
    expect(text(page)).toContain(
      'Liste des valeurs admises sur Euronext Paris, consultée le 11/11/2026. Déclaré par le client, confirmé par vous le 11/11/2026',
    )
    // One flag, the first listed (4 quater); a line per status, one « Annuler » for both.
    expect(text(page)).toContain('RéguléeAgrément de l’AMF. Déclaré par le client')
    expect(page.match(/value="cancel_entity_status"/g)?.length).toBe(1)
    expect(page).toContain('name="organisationId" value="v"')
    expect(text(page).includes('Branche arrêtée')).toBe(false)
    expect(page.includes('confirmer-statut=v')).toBe(false)
  })

  it('reads not retained back with the team, and the branch incomplete', () => {
    const o = graph([varnessac({ status: 'validated', validatedBy: me, validatedAt: DECIDED })], {
      entityStatuses: [
        row({
          undecided: false,
          incomplete: true,
          statuses: [
            {
              status: 'listed',
              decision: {
                kind: 'not_retained',
                by: me,
                at: DECIDED,
                reason: 'Absente de la liste des valeurs admises.',
                source: null,
              },
            },
          ],
        }),
      ],
      declarations: { toDecide: 0, withClient: 1, accepted: 1 },
    })
    const page = block1(o, 'v')
    expect(flagOf(page, 'Varnessac SA')).toBe('Branche incomplète')
    expect(text(page)).toContain('Statut non retenu, chez le client')
    expect(text(page)).toContain(
      'Non retenu par vous le 11/11/2026 : « Absente de la liste des valeurs admises. »',
    )
    expect(text(page)).toContain(
      'Branche incomplète : personne n’est déclaré au-dessus de Varnessac SA.',
    )
    expect(page.includes('cancel_entity_status')).toBe(false)
  })
})

describe('the panels of a status (D3 v232 4 bis, 4 ter)', () => {
  const o = graph([varnessac()], { entityStatuses: [row()] })
  const panels = (query: Record<string, string>) =>
    renderToStaticMarkup(
      createElement(OwnershipPanels, {
        ownership: o,
        query,
        fileId: 'f',
        documents: [{ id: 'd1', title: 'Extrait Kbis de Varnessac SA' }],
        w,
      }),
    ).replaceAll(' ', ' ')

  it('asks on what the status is confirmed, and waits until it is said', () => {
    const page = panels({ 'confirmer-statut': 'v' })
    expect(page).toContain('data-panel="Confirmer le statut"')
    expect(page).toContain('data-sub="Varnessac SA, déclarée cotée"')
    expect(page).toContain('data-needs="ready"')
    expect(page).toContain('name="organisationId" value="v"')
    expect(page).toContain('Pièce du dossier')
    expect(page).toContain('Source publique')
    expect(text(page)).toContain('personne n’est recherché au-dessus de Varnessac SA')
  })

  it('asks a reason the declarer reads, and opens on a decided status no panel', () => {
    const page = panels({ 'ne-pas-retenir': 'v' })
    expect(page).toContain('data-panel="Ne pas retenir le statut"')
    expect(page).toContain('data-needs="reason"')
    expect(text(page)).toContain('Paul Estève le lit sur l’entité')
    expect(page).toContain('maxLength="2000"')
    const decided = renderToStaticMarkup(
      createElement(OwnershipPanels, {
        ownership: { ...o, entityStatuses: [row({ undecided: false, statuses: [] })] },
        query: { 'ne-pas-retenir': 'v' },
        fileId: 'f',
        documents: [],
        w,
      }),
    )
    expect(decided).toBe('')
  })

  it('is ready on a piece chosen, or a source named on a day up to today', () => {
    const base = {
      on: 'public' as const,
      documentId: '',
      sourceName: 'Liste des valeurs admises',
      consultedOn: '11/11/2026',
      today: '2026-12-15',
    }
    expect(statusSourceReady(base)).toBe(true)
    expect(statusSourceReady({ ...base, sourceName: ' ' })).toBe(false)
    expect(statusSourceReady({ ...base, consultedOn: '31/12/2026' })).toBe(false)
    expect(statusSourceReady({ ...base, consultedOn: '11-11-2026' })).toBe(false)
    expect(statusSourceReady({ ...base, on: null })).toBe(false)
    expect(statusSourceReady({ ...base, on: 'document' })).toBe(false)
    expect(statusSourceReady({ ...base, on: 'document', documentId: 'd1' })).toBe(true)
  })
})

describe('what a status’s gestures send `core`', () => {
  const form = (values: Record<string, string>) => {
    const data = new FormData()
    for (const [k, v] of Object.entries(values)) data.set(k, v)
    return data
  }
  const sent = () => core.write.mock.calls[0]?.[1] as Record<string, unknown>
  beforeEach(() => {
    core.write.mockReset()
    core.write.mockResolvedValue({ status: 200, body: {} })
  })

  it('sends a public source and its day as ISO, and no piece', async () => {
    await expect(
      ownershipAction(
        form({
          file: 'f1',
          action: 'confirm_entity_status',
          organisationId: 'v',
          on: 'public',
          documentId: 'd1',
          sourceName: 'Liste des valeurs admises sur Euronext Paris',
          consultedOn: '11/11/2026',
        }),
      ),
    ).rejects.toThrow('redirect /conformite/entites/f1?fait=file.confirm_entity_status')
    expect(core.write.mock.calls[0]?.[0]).toBe('files/f1/actions/confirm_entity_status')
    expect(sent()).toEqual({
      organisationId: 'v',
      sourceName: 'Liste des valeurs admises sur Euronext Paris',
      consultedOn: '2026-11-11',
    })
  })

  it('sends a piece alone, a reason to not retain, and the entity to cancel', async () => {
    await expect(
      ownershipAction(
        form({
          file: 'f1',
          action: 'confirm_entity_status',
          organisationId: 'v',
          on: 'document',
          documentId: 'd1',
          sourceName: 'stale',
          consultedOn: '11/11/2026',
        }),
      ),
    ).rejects.toThrow('fait=file.confirm_entity_status')
    expect(sent()).toEqual({ organisationId: 'v', documentId: 'd1' })
    core.write.mockClear()
    await expect(
      ownershipAction(
        form({
          file: 'f1',
          action: 'not_retain_entity_status',
          organisationId: 'v',
          reason: 'Absente.',
        }),
      ),
    ).rejects.toThrow('fait=file.not_retain_entity_status')
    expect(sent()).toEqual({ organisationId: 'v', reason: 'Absente.' })
    core.write.mockClear()
    await expect(
      ownershipAction(form({ file: 'f1', action: 'cancel_entity_status', organisationId: 'v' })),
    ).rejects.toThrow('fait=file.cancel_entity_status')
    expect(sent()).toEqual({ organisationId: 'v' })
  })
})
