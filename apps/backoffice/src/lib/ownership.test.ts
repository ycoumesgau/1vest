import { describe, expect, it } from 'vitest'
import { formatsOf } from './formats'
import {
  closedOf,
  drawing,
  linkWords,
  nodeLinks,
  type Ownership,
  type OwnershipLink,
  otherMeansPeople,
  pathWords,
  percent,
  returnedOn,
  reviewEnded,
  roomOf,
  splitWords,
} from './ownership'

/**
 * BO-42 blocks 1 and 2 (D3 v174 `BO-42-entite`): the words and the drawing the page makes from
 * `core`'s read, on the graph the canvas draws (Corbélie Participations SAS, BO-94's third
 * checkpoint).
 */
const { say } = formatsOf('fr')
const SAS = 'sas'
const SC = 'sc'
const HUGUES = 'hugues'
const AURELIE = 'aurelie'
const BASTIEN = 'bastien'
const link = (
  id: string,
  from: string,
  to: string,
  type: OwnershipLink['type'],
  percentBp: number | null,
  status: OwnershipLink['status'] = 'validated',
): OwnershipLink => ({
  id,
  from,
  to,
  type,
  percentBp,
  status,
  proposedBy: status === 'proposed' ? 'reading' : null,
  source: null,
  validatedBy: null,
  validatedAt: null,
  corrected: null,
  reopens: [],
  added: null,
  declared: null,
  refused: null,
  correctedByClient: null,
})
const montclar = (): Ownership => ({
  decidable: true,
  subject: SAS,
  nodes: [
    {
      id: SAS,
      kind: 'organisation',
      name: 'Corbélie Participations SAS',
      legalForm: 'Société par actions simplifiée',
      place: { city: 'Lyon', country: 'FR' },
      subscriber: true,
    },
    {
      id: SC,
      kind: 'organisation',
      name: 'SC Montclar Patrimoine',
      legalForm: 'Société civile',
      place: { city: 'Lyon', country: 'FR' },
      subscriber: false,
    },
    {
      id: AURELIE,
      kind: 'person',
      name: 'Aurélie Montclar',
      firstNames: 'Aurélie',
      lastName: 'Montclar',
      civility: 'Mme',
    },
    {
      id: BASTIEN,
      kind: 'person',
      name: 'Bastien Montclar',
      firstNames: 'Bastien',
      lastName: 'Montclar',
      civility: 'M.',
    },
    {
      id: HUGUES,
      kind: 'person',
      name: 'Hugues Montclar',
      firstNames: 'Hugues',
      lastName: 'Montclar',
      civility: 'M.',
    },
  ],
  links: [
    link('u', HUGUES, SC, 'usufruct', 6000),
    link('n', AURELIE, SC, 'bare_ownership', 6000),
    link('b', BASTIEN, SC, 'owns_capital', 4000, 'proposed'),
    link('c', SC, SAS, 'owns_capital', 8000),
    link('d', HUGUES, SAS, 'owns_capital', 2000),
    link('r', AURELIE, SAS, 'legal_representative', null, 'proposed'),
  ],
  beneficialOwners: [
    {
      personId: HUGUES,
      name: 'Hugues Montclar',
      path: ['c', 'd', 'u'],
      paths: [['u', 'c'], ['d']],
      sharePercentBp: 6800,
      capitalBp: 6800,
      votesBp: 6800,
      basis: 'capital',
      legalRepresentative: true,
      decision: 'confirmed',
      decidedBy: null,
      decidedAt: null,
      reason: null,
      reopened: null,
      cancelled: null,
    },
    {
      personId: AURELIE,
      name: 'Aurélie Montclar',
      path: ['c', 'n'],
      paths: [['n', 'c']],
      sharePercentBp: 4800,
      capitalBp: 4800,
      votesBp: 4800,
      basis: 'capital',
      legalRepresentative: false,
      decision: 'candidate',
      decidedBy: null,
      decidedAt: null,
      reason: null,
      reopened: null,
      cancelled: null,
    },
  ],
  setAside: [],
  proposals: { validated: 0, corrected: 0, setAside: 0, open: 1 },
  declarations: { toDecide: 0, withClient: 0, accepted: 0 },
  pending: [{ personId: BASTIEN, name: 'Bastien Montclar' }],
  open: { links: 1, owners: 1 },
})
const country = (iso2: string) => (iso2 === 'FR' ? 'France' : iso2)

describe('the drawing of block 1', () => {
  it('places each holder above what it holds, the entity at the bottom, as v174 draws them', () => {
    const { nodes } = drawing(montclar(), say, 'fr', country)
    const at = (id: string) => nodes.find((n) => n.id === id)
    expect([
      at(HUGUES)?.level,
      at(AURELIE)?.level,
      at(BASTIEN)?.level,
      at(SC)?.level,
      at(SAS)?.level,
    ]).toEqual([0, 0, 0, 1, 2])
    // The persons' row: the owner confirmed, the candidate, the proposal last.
    expect(nodes.filter((n) => n.level === 0).map((n) => n.id)).toEqual([HUGUES, AURELIE, BASTIEN])
    expect(at(HUGUES)).toMatchObject({ state: 'ubo', flag: 'Bénéficiaire effectif' })
    expect(at(AURELIE)?.flag).toBe('Candidate, à confirmer')
    expect(at(BASTIEN)).toMatchObject({ state: 'proposed', flag: 'Proposé, à valider', ai: true })
    expect(at(SC)).toMatchObject({ flag: 'Lyon, France', kind: { label: 'Société civile' } })
    expect(at(SAS)).toMatchObject({ state: 'subject', kind: { label: 'Souscripteur' } })
  })

  it('labels each link, stands out the owner’s chain, dashes the proposal, leaves the powers out', () => {
    const { edges } = drawing(montclar(), say, 'fr', country)
    const edge = (from: string, to: string) => edges.find((e) => e.from === from && e.to === to)
    expect(edge(HUGUES, SC)).toMatchObject({ label: 'Usufruit 60 %', state: 'ubo' })
    expect(edge(AURELIE, SC)).toMatchObject({ label: 'Nue-propriété 60 %', state: 'validated' })
    expect(edge(BASTIEN, SC)).toMatchObject({ label: 'Pleine propriété 40 %', state: 'proposed' })
    expect(edge(SC, SAS)).toMatchObject({ label: 'Capital 80 %', state: 'ubo' })
    expect(edge(HUGUES, SAS)).toMatchObject({ label: 'Capital 20 %', state: 'ubo' })
    expect(edge(AURELIE, SAS) === undefined).toBe(true)
    expect(edges.length).toBe(5)
  })

  it('stands out no chain while the owner’s decision is re-opened by a change of the graph', () => {
    const o = montclar()
    const hugues = o.beneficialOwners[0]
    if (hugues)
      hugues.reopened = {
        decision: 'confirmed',
        decidedBy: null,
        decidedAt: null,
        shareBp: 6800,
        changes: [],
      }
    const { nodes, edges } = drawing(o, say, 'fr', country)
    expect(nodes.find((n) => n.id === HUGUES)?.state === 'ubo').toBe(false)
    expect(edges.some((e) => e.state === 'ubo')).toBe(false)
  })
})

describe('the drawing of block 1 in D3 v210', () => {
  it('marks « IA » only a node a reading proposed, not one its preparer declared', () => {
    const o = montclar()
    for (const l of o.links) if (l.from === BASTIEN) l.proposedBy = null
    const { nodes } = drawing(o, say, 'fr', country)
    expect(nodes.find((n) => n.id === BASTIEN)).toMatchObject({ state: 'proposed', ai: false })
  })

  it('puts a person controlling by other means on the entity’s row, with no link, as an owner', () => {
    const o = montclar()
    o.nodes.push({
      id: 'gaetan',
      kind: 'person',
      name: 'Gaëtan Ferlac',
      firstNames: 'Gaëtan',
      lastName: 'Ferlac',
      civility: 'M.',
    })
    o.beneficialOwners.push({
      ...(o.beneficialOwners[0] as Ownership['beneficialOwners'][number]),
      personId: 'gaetan',
      name: 'Gaëtan Ferlac',
      path: [],
      paths: [],
      basis: 'other_means',
      decision: 'other_means',
      reopened: null,
    })
    const { nodes, edges } = drawing(o, say, 'fr', country)
    const gaetan = nodes.find((n) => n.id === 'gaetan')
    expect(gaetan?.level).toBe(nodes.find((n) => n.id === SAS)?.level)
    expect(gaetan?.state).toBe('ubo')
    expect(edges.some((e) => e.from === 'gaetan')).toBe(false)
  })
})

describe('the words of blocks 1 and 2', () => {
  it('tells a chain, a direct holding and a split as v174 writes them', () => {
    const o = montclar()
    expect(pathWords(o, ['u', 'c'], say, 'fr')).toBe(
      'Usufruit de 60 % de SC Montclar Patrimoine, qui détient 80 % de Corbélie Participations SAS.',
    )
    expect(pathWords(o, ['d'], say, 'fr')).toBe('20 % de Corbélie Participations SAS en direct.')
    expect(splitWords(o, o.beneficialOwners[1] as Ownership['beneficialOwners'][number], say)).toBe(
      'Parts démembrées : l’usufruitier et la nue-propriétaire sont tous deux candidats pour ces parts. Vous décidez d’après l’acte et les statuts.',
    )
    expect(
      splitWords(o, o.beneficialOwners[0] as Ownership['beneficialOwners'][number], say),
    ).toBeNull()
  })

  it('tells a node’s links and a proposal from the holder’s side', () => {
    const o = montclar()
    expect(nodeLinks(o, HUGUES, say, 'fr')).toBe(
      'Usufruit de 60 % de SC Montclar Patrimoine ; 20 % du capital de Corbélie Participations SAS',
    )
    const proposal = o.links.find((l) => l.id === 'b') as OwnershipLink
    expect(linkWords(o, proposal, say, 'fr')).toBe(
      'Pleine propriété de 40 % de SC Montclar Patrimoine',
    )
    expect([percent(2550, 'fr'), percent(2550, 'en')]).toEqual(['25,5 %', '25.5%'])
  })
})

describe('what a file out of review says, and what a panel still offers', () => {
  it('names why blocks 1 and 2 offer no gesture, the returned file included', () => {
    expect(closedOf('in_review', true)).toBe(null)
    expect(closedOf('info_requested', false)).toBe('returned')
    expect(closedOf('approved', false)).toBe('approved')
    expect(closedOf('restricted', false)).toBe('approved')
    expect(closedOf('rejected', false)).toBe('rejected')
    expect(closedOf('draft', false)).toBe('draft')
    expect(reviewEnded('info_requested')).toBe(false)
    expect(reviewEnded('update_due')).toBe(true)
    expect(reviewEnded('rejected')).toBe(true)
  })
  it('dates « Retourné » from the latest request still open', () => {
    expect(
      returnedOn([
        { status: 'open', createdAt: '2026-12-01T09:00:00Z' },
        { status: 'answered', createdAt: '2026-12-05T09:00:00Z' },
        { status: 'open', createdAt: '2026-12-03T09:00:00Z' },
      ]),
    ).toBe('2026-12-03T09:00:00Z')
    expect(returnedOn([{ status: 'answered', createdAt: '2026-12-05T09:00:00Z' }])).toBe(null)
  })
  it('offers for other means the graph’s people who are no candidate yet', () => {
    // Hugues and Aurélie are candidates by capital; Bastien is in the graph by a proposal.
    expect(otherMeansPeople(montclar()).map((p) => p.id)).toEqual([BASTIEN])
    const o = montclar()
    o.beneficialOwners = []
    expect(
      otherMeansPeople(o)
        .map((p) => p.id)
        .sort(),
    ).toEqual([AURELIE, BASTIEN, HUGUES].sort())
  })
  it('leaves each family what its validated links have not taken', () => {
    // SC: usufruct 60 % and bare ownership 60 % validated, Bastien's 40 % only proposed.
    expect(roomOf(montclar(), SC, null)).toEqual({
      owns_capital: 4000,
      usufruct: 4000,
      bare_ownership: 4000,
      owns_voting_rights: 10_000,
    })
    // SAS: 80 % + 20 % of capital; the link corrected is not counted against itself.
    expect(roomOf(montclar(), SAS, null).owns_capital).toBe(0)
    expect(roomOf(montclar(), SAS, 'd').owns_capital).toBe(2000)
  })
})
