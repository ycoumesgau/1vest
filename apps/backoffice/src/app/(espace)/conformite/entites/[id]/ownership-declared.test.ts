import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { formatsOf } from '../../../../../lib/formats'
import {
  type BeneficialOwner,
  declarationFlag,
  drawing,
  type Ownership,
  type OwnershipLink,
} from '../../../../../lib/ownership'

vi.mock('./actions', () => ({ ownershipAction: vi.fn() }))
vi.mock('../../../_parts/overlay', () => ({
  UrlPanel: ({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) =>
    createElement('section', { 'data-panel': title, 'data-sub': sub }, children),
}))
const { OwnershipBlock, OwnersBlock, acceptedToast } = await import('./ownership')
const { OwnershipPanels } = await import('./ownership-panels')

/**
 * BO-42 block 1 with a link the entity's team declared (D3 v224 `BO-42-lien-declare-etats`):
 * to decide, refused and back with the team, corrected, accepted.
 */
const w = { ...formatsOf('fr'), me: { user: { id: 'isabelle' } } } as unknown as Parameters<
  typeof OwnershipBlock
>[0]['w']
const me = { id: 'isabelle', name: 'Isabelle K.' }
const who = (u: { id: string; name: string | null } | null) =>
  u?.id === 'isabelle' ? 'vous' : (u?.name ?? '')
const DECLARED = '2026-11-06T10:20:00.000Z'
const REFUSED = '2026-11-07T09:00:00.000Z'
const CORRECTED = '2026-11-08T08:05:00.000Z'
const REASON = 'En assemblée, ses voix suivent ses parts, 10 %.'
const paul = { id: 'paul', name: 'Paul Estève', role: 'preparer' }
const piece = { documentId: 'd', title: 'Pacte d’associés de la SC', page: 2 }
const validated = (id: string, from: string, to: string, percentBp: number): OwnershipLink => ({
  id,
  from,
  to,
  type: 'owns_capital',
  percentBp,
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
})
const romane = (l: Partial<OwnershipLink> = {}): OwnershipLink => ({
  ...validated('r1', 'r', 'sc', 3000),
  type: 'owns_voting_rights',
  status: 'declared',
  proposedBy: 'client',
  source: piece,
  validatedBy: null,
  validatedAt: null,
  declared: { by: paul, at: DECLARED, modifiedAt: null },
  ...l,
})
const refused = { by: me, at: REFUSED, reason: REASON }
const graph = (l: OwnershipLink, o: Partial<Ownership> = {}): Ownership => ({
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
      id: 'r',
      kind: 'person',
      name: 'Romane Esquirol',
      firstNames: 'Romane',
      lastName: 'Esquirol',
      civility: 'Mme',
    },
  ],
  links: [validated('sc1', 'sc', 'sas', 8000), l],
  beneficialOwners: [],
  setAside: [],
  proposals: { validated: 0, corrected: 0, setAside: 0, open: 0 },
  declarations: { toDecide: 1, withClient: 0, accepted: 0 },
  pending: l.status === 'validated' ? [] : [{ personId: 'r', name: 'Romane Esquirol' }],
  open: { links: 1, owners: 0 },
  ...o,
})
/** The node flags of the drawing, where the team's icons go (D3 v224). */
const flags = (page: string) =>
  (page.match(/<span class="iv-node__flag">(?:<span [^>]*><\/span>)?[^<]*<\/span>/g) ?? []).join('')
const block1 = (o: Ownership) =>
  renderToStaticMarkup(
    createElement(OwnershipBlock, {
      ownership: o,
      name: 'Corbélie',
      fileId: 'f',
      who,
      open: 'r',
      w,
    }),
  ).replaceAll(' ', ' ')
const say = w.say
const nodeOf = (o: Ownership) => drawing(o, say, 'fr', (c) => c).nodes.find((n) => n.id === 'r')
const edgeOf = (o: Ownership) => drawing(o, say, 'fr', (c) => c).edges.find((e) => e.from === 'r')

describe('state 1: a link declared by the client, to decide', () => {
  const o = graph(romane())
  it('is dashed with the team’s flag, never the assistant’s', () => {
    expect(nodeOf(o)).toMatchObject({ state: 'proposed', ai: false, flag: 'Déclaré par le client' })
    expect(edgeOf(o)?.state).toBe('proposed')
    const page = block1(o)
    expect(page.includes('Proposé ou déclaré, à décider')).toBe(true)
    expect(flags(page).includes('--iv-icon-group')).toBe(true)
  })

  it('counts it in its own box and names who declared it, when, on which piece', () => {
    const page = block1(o)
    expect(page.includes('Déclarés par le client')).toBe(true)
    expect(page.includes('1 à décider')).toBe(true)
    expect(
      page.includes(
        'Déclaré par Paul Estève, préparateur de l’équipe de Corbélie Participations SAS, le 06/11/2026 à 11:20. Pièce : Pacte d’associés de la SC, page 2.',
      ),
    ).toBe(true)
    expect(page.includes('Personne physique. Lien déclaré par le client, à décider')).toBe(true)
    expect(page.includes('Pas candidate dans le bloc 2 tant que son seul lien est déclaré')).toBe(
      true,
    )
  })

  it('offers « Accepter » and « Refuser », and no gesture of a proposal', () => {
    const page = block1(o)
    expect(page.includes('value="accept_link"')).toBe(true)
    expect(page.includes('href="/conformite/entites/f?refuser-lien=r1"')).toBe(true)
    expect(page.includes('corriger=r1')).toBe(false)
    expect(page.includes('value="validate_link"')).toBe(false)
    const closed = block1({ ...o, decidable: false })
    expect(closed.includes('value="accept_link"')).toBe(false)
    expect(closed.includes('refuser-lien=')).toBe(false)
  })

  it('says « Sans pièce. » when the team cited none', () => {
    expect(
      block1(graph(romane({ source: null }))).includes('le 06/11/2026 à 11:20. Sans pièce.'),
    ).toBe(true)
  })
})

describe('state 3: « Refuser »', () => {
  it('recalls the declaration and asks a reason of 2 000 characters at most', () => {
    const html = renderToStaticMarkup(
      createElement(OwnershipPanels, {
        ownership: graph(romane()),
        query: { 'refuser-lien': 'r1' },
        fileId: 'f',
        documents: [],
        w,
      }),
    ).replaceAll(' ', ' ')
    expect(html.includes('data-panel="Refuser le lien"')).toBe(true)
    expect(html.includes('data-sub="Romane Esquirol"')).toBe(true)
    expect(html.includes('value="refuse_link"')).toBe(true)
    expect(html.includes('maxLength="2000"') || html.includes('maxlength="2000"')).toBe(true)
    expect(html.includes('Paul Estève le lit sur ce lien')).toBe(true)
    expect(html.includes('Déclaré par Paul Estève le 06/11/2026.')).toBe(true)
  })

  it('opens on a declared link only', () => {
    const html = renderToStaticMarkup(
      createElement(OwnershipPanels, {
        ownership: graph(romane({ status: 'to_correct', refused })),
        query: { 'refuser-lien': 'r1' },
        fileId: 'f',
        documents: [],
        w,
      }),
    )
    expect(html).toBe('')
  })

  it('leaves the link with the team: its reason, no gesture, « 1 chez le client »', () => {
    const o = graph(romane({ status: 'to_correct', refused }), {
      declarations: { toDecide: 0, withClient: 1, accepted: 0 },
    })
    expect(nodeOf(o)).toMatchObject({ state: 'proposed', flag: 'À corriger par le client' })
    const page = block1(o)
    expect(flags(page).includes('--iv-icon-hourglass')).toBe(true)
    expect(page.includes('1 chez le client')).toBe(true)
    expect(page.includes('Aucun lien à décider. 1 à corriger par le client.')).toBe(true)
    expect(page.includes('Refusé, à corriger par le client')).toBe(true)
    expect(page.includes(`Refusé par vous le 07/11/2026 : « ${REASON} »`)).toBe(true)
    expect(page.includes('value="accept_link"')).toBe(false)
    expect(page.includes('refuser-lien=')).toBe(false)
  })
})

describe('state 4: the link the team corrected', () => {
  it('comes back to decide, the version refused folded with the reason', () => {
    const o = graph(
      romane({
        percentBp: 1000,
        refused,
        declared: { by: paul, at: DECLARED, modifiedAt: null },
        // Corrected by another member of the team than the one who declared it.
        correctedByClient: {
          type: 'owns_voting_rights',
          percentBp: 3000,
          declaredAt: DECLARED,
          by: { id: 'marc', name: 'Marc Lunel' },
          at: CORRECTED,
        },
      }),
    )
    expect(nodeOf(o)?.flag).toBe('Corrigé par le client')
    const page = block1(o)
    expect(page.includes('Un lien corrigé par le client après votre refus.')).toBe(true)
    expect(page.includes('Corrigé par Marc Lunel le 08/11/2026 à 09:05.')).toBe(true)
    expect(page.includes('Avant la correction')).toBe(true)
    expect(
      page.includes('Droits de vote de 30 % de SC Montclar Patrimoine, déclaré le 06/11/2026.'),
    ).toBe(true)
    expect(page.includes(`Refusé par vous le 07/11/2026 : « ${REASON} »`)).toBe(true)
    expect(page.includes('value="accept_link"')).toBe(true)
    expect(page.includes('Pas candidate')).toBe(false)
  })
})

describe('state 2: « Accepter »', () => {
  const accepted = romane({ status: 'validated', validatedBy: me, validatedAt: REFUSED })
  const o = graph(accepted, {
    declarations: { toDecide: 0, withClient: 0, accepted: 1 },
    open: { links: 0, owners: 0 },
  })
  it('draws the link solid, « Déclaré, accepté », its line saying who declared and accepted it', () => {
    expect(nodeOf(o)).toMatchObject({ flag: 'Déclaré, accepté' })
    expect(nodeOf(o)?.state).toBeUndefined()
    expect(edgeOf(o)?.state).toBe('validated')
    const page = block1(o)
    expect(flags(page).includes('--iv-icon-check-circle')).toBe(true)
    expect(page.includes('Proposé ou déclaré, à décider')).toBe(true)
    expect(page.includes('<p class="bo-sub" style="margin:0">Personne physique</p>')).toBe(true)
    expect(page.includes('Aucun lien à décider. 1 accepté.')).toBe(true)
    expect(
      page.includes(
        'Pacte d’associés de la SC, page 2. Déclaré par Paul Estève le 06/11/2026, accepté par vous le 07/11/2026',
      ),
    ).toBe(true)
    expect(page.includes('href="/conformite/entites/f?modifier=r1"')).toBe(true)
    expect(page.includes('href="/conformite/entites/f?retirer=r1"')).toBe(true)
  })

  it('says the link accepted in a toast, once it reads validated', () => {
    expect(acceptedToast(o, 'r1', w)).toEqual({
      title: 'Lien accepté.',
      text: 'Romane Esquirol, droits de vote de 30 % de SC Montclar Patrimoine',
    })
    expect(acceptedToast(graph(romane()), 'r1', w)).toBeNull()
  })
})

describe('the team’s flag gives way', () => {
  it('to a validated link the same person holds: no flag, the node solid', () => {
    const o = graph(romane())
    const both = { ...o, links: [...o.links, validated('r2', 'r', 'sas', 1000)] }
    expect(declarationFlag(both, 'r')).toBeNull()
    expect(nodeOf(both)?.state).toBeUndefined()
    expect(flags(block1(both)).includes('--iv-icon-group')).toBe(false)
  })

  it('to a candidate’s, once accepted: « Candidate, à confirmer », not the check', () => {
    const accepted = romane({ status: 'validated', validatedBy: me, validatedAt: REFUSED })
    const candidate = {
      personId: 'r',
      name: 'Romane Esquirol',
      path: ['r1', 'sc1'],
      paths: [['r1', 'sc1']],
      sharePercentBp: 3000,
      capitalBp: 0,
      votesBp: 3000,
      basis: 'votes',
      legalRepresentative: false,
      decision: 'candidate',
      decidedBy: null,
      decidedAt: null,
      reason: null,
      reopened: null,
      cancelled: null,
    } as unknown as BeneficialOwner
    const o = graph(accepted, {
      beneficialOwners: [candidate],
      declarations: { toDecide: 0, withClient: 0, accepted: 1 },
      open: { links: 0, owners: 1 },
    })
    expect(declarationFlag(o, 'r')).toBeNull()
    expect(nodeOf(o)?.flag).toBe('Candidate, à confirmer')
    expect(flags(block1(o)).includes('--iv-icon-check-circle')).toBe(false)
  })
})

describe('what part A leaves out or holds back', () => {
  it('never puts « IA » on a reading the team declared', () => {
    const o = graph(romane({ proposedBy: 'reading' }))
    expect(nodeOf(o)).toMatchObject({ state: 'proposed', ai: false })
  })

  it('offers no gesture in block 1 on a legal representative the team declared: block 4 decides it (D3 v228)', () => {
    const rep = romane({ id: 'r2', to: 'sas', type: 'legal_representative', percentBp: null })
    const o = graph(romane())
    const both = { ...o, links: [...o.links, rep] }
    const page = block1(both)
    expect(page.includes('value="r2"')).toBe(false)
    expect(page.includes('refuser-lien=r2')).toBe(false)
  })

  it('keeps « Fait » off the block under 600 px while a link is with the team', () => {
    const o = graph(romane({ status: 'to_correct', refused }), {
      declarations: { toDecide: 0, withClient: 1, accepted: 0 },
      proposals: { validated: 1, corrected: 0, setAside: 0, open: 0 },
    })
    const head = (page: string) =>
      (page.split('bo-graphlist__head')[1] ?? '').split('</div>')[0] ?? ''
    expect(head(block1(o)).includes('Détention et contrôle')).toBe(true)
    expect(head(block1(o)).includes('Fait')).toBe(false)
    // The box « Propositions » says its own proposals done, whatever the team's links.
    expect(block1(o).includes('>Fait<')).toBe(true)
    // Once nothing waits, « Fait » as before.
    const done = graph(romane({ status: 'validated', validatedBy: me, validatedAt: REFUSED }), {
      declarations: { toDecide: 0, withClient: 0, accepted: 1 },
      proposals: { validated: 1, corrected: 0, setAside: 0, open: 0 },
    })
    expect(head(block1(done)).includes('Fait')).toBe(true)
  })

  it('counts under 600 px what compliance decides and what waits on the team (D3 v228 2)', () => {
    const badges = (o: ReturnType<typeof graph>) =>
      [
        ...(
          (block1(o).split('bo-graphlist__head')[1] ?? '').split('bo-graphlist__add')[0] ?? ''
        ).matchAll(/iv-badge--(\w+)">([^<]+)</g),
      ].map((m) => `${m[1]} ${m[2]}`)
    const proposals = { validated: 0, corrected: 0, setAside: 0, open: 0 }
    expect(
      badges(
        graph(romane(), { declarations: { toDecide: 1, withClient: 0, accepted: 0 }, proposals }),
      ),
    ).toEqual(['warning 1 à décider'])
    expect(
      badges(
        graph(romane({ status: 'to_correct', refused }), {
          declarations: { toDecide: 1, withClient: 1, accepted: 0 },
          proposals,
        }),
      ),
    ).toEqual(['warning 1 à décider', 'info 1 chez le client'])
    expect(
      badges(
        graph(romane({ status: 'to_correct', refused }), {
          declarations: { toDecide: 0, withClient: 1, accepted: 0 },
          proposals,
        }),
      ),
    ).toEqual(['info 1 chez le client'])
  })

  it('says on a declared link’s line under 600 px where it waits (D3 v228 2)', () => {
    const line = (o: ReturnType<typeof graph>) =>
      (block1(o).split('bo-graphlist__state')[1] ?? '').split('</small>')[0] ?? ''
    expect(line(graph(romane())).includes('Déclaré par le client, à décider')).toBe(true)
    expect(
      line(graph(romane({ status: 'to_correct', refused }))).includes('Refusé, chez le client'),
    ).toBe(true)
    // The team's icon on the refused line too, never the hourglass (D3 v228 2).
    const back = line(graph(romane({ status: 'to_correct', refused })))
    expect(back.includes('--iv-icon-group')).toBe(true)
    expect(back.includes('--iv-icon-hourglass')).toBe(false)
  })

  it('says each line’s own link under 600 px: « IA » on the read proposal only (D3 v228 2)', () => {
    const read: OwnershipLink = {
      ...validated('r3', 'r', 'sas', 4000),
      status: 'proposed',
      proposedBy: 'reading',
      validatedBy: null,
      validatedAt: null,
    }
    const o = graph(romane())
    const both = { ...o, links: [...o.links, read] }
    const lines = block1(both)
      .split('bo-graphlist__state')
      .slice(1)
      .map((l) => l.split('</small>')[0] ?? '')
    const declared = lines.filter((l) => l.includes('Déclaré par le client, à décider'))
    const proposal = lines.filter((l) => l.includes('Proposée, à valider'))
    expect(declared.length).toBe(1)
    expect(proposal.length).toBe(1)
    expect(declared[0]?.includes('iv-aitag')).toBe(false)
    expect(declared[0]?.includes('--iv-icon-group')).toBe(true)
    expect(proposal[0]?.includes('iv-aitag')).toBe(true)
    // The drawing's node names the team's flag, without « IA » (D3 v228).
    expect(nodeOf(both)).toMatchObject({ flag: 'Déclaré par le client', ai: false })
  })

  it('adds « Déclaré par le client » to the legend under 600 px, with the team’s icon', () => {
    const legend = (o: ReturnType<typeof graph>) =>
      (block1(o).split('bo-graphlist__legend')[1] ?? '').split('</p>')[0] ?? ''
    expect(legend(graph(romane()))).toMatch(/--iv-icon-group[^<]*"><\/span>Déclaré par le client</)
    const none = graph(validated('r1', 'r', 'sc', 3000), {
      declarations: { toDecide: 0, withClient: 0, accepted: 0 },
      pending: [],
    })
    expect(legend(none).includes('Déclaré par le client')).toBe(false)
  })
})

describe('the second pass', () => {
  it('names a signatory as such, and anyone else of the team as one of it', () => {
    const as = (role: string | null) =>
      block1(graph(romane({ declared: { by: { ...paul, role }, at: DECLARED, modifiedAt: null } })))
    expect(as('signatory').includes('Déclaré par Paul Estève, signataire de')).toBe(true)
    expect(as(null).includes('Déclaré par Paul Estève, de l’équipe de')).toBe(true)
  })

  it('gives an entity no team flag: D3 v224 draws a person’s', () => {
    const o = graph(romane())
    const sc = {
      ...o,
      links: [
        {
          ...validated('sc1', 'sc', 'sas', 8000),
          status: 'declared' as const,
          proposedBy: 'client' as const,
          declared: { by: paul, at: DECLARED, modifiedAt: null },
        },
        romane(),
      ],
    }
    expect(declarationFlag(sc, 'sc')).toBeNull()
  })

  it('says « son lien est proposé, à valider » of a proposal only', () => {
    const o = graph(romane())
    expect(o.pending.length).toBe(1)
    const block2 = (x: Ownership) =>
      renderToStaticMarkup(
        createElement(OwnersBlock, { ownership: x, fileId: 'f', who, w }),
      ).replaceAll('\u00a0', ' ')
    expect(block2(o).includes('pas encore candidate : son lien est proposé')).toBe(false)
    const proposal = graph(romane({ status: 'proposed', proposedBy: 'reading', declared: null }))
    expect(block2(proposal).includes('pas encore candidate : son lien est proposé')).toBe(true)
  })
})
