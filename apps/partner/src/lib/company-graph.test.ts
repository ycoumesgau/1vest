import { describe, expect, it } from 'vitest'
import type { CompanyOwnership } from './company-core'
import { companyGraph, percentOf } from './company-graph'

const OWNERSHIP: CompanyOwnership = {
  subject: 'co',
  nodes: [
    { id: 'co', kind: 'organisation', name: 'Société Témoin', legalForm: 'SAS', subscriber: true },
    { id: 'hold', kind: 'organisation', name: 'Holding Témoin', legalForm: 'SARL' },
    { id: 'p1', kind: 'person', name: 'Personne Une' },
    { id: 'p2', kind: 'person', name: 'Personne Deux' },
    { id: 'alone', kind: 'person', name: 'Sans lien' },
  ],
  links: [
    {
      id: 'l1',
      from: 'hold',
      to: 'co',
      type: 'owns_capital',
      percentBp: 6_000,
      state: 'validated',
    },
    {
      id: 'l2',
      from: 'p1',
      to: 'hold',
      type: 'owns_capital',
      percentBp: 10_000,
      state: 'validated',
    },
    {
      id: 'l3',
      from: 'p1',
      to: 'hold',
      type: 'legal_representative',
      percentBp: null,
      state: 'validated',
    },
    { id: 'l4', from: 'p2', to: 'co', type: 'owns_capital', percentBp: 4_000, state: 'proposed' },
    {
      id: 'l5',
      from: 'p1',
      to: 'hold',
      type: 'owns_voting_rights',
      percentBp: 10_000,
      state: 'validated',
    },
    {
      id: 'l6',
      from: 'p2',
      to: 'co',
      type: 'owns_voting_rights',
      percentBp: 5_000,
      state: 'proposed',
    },
  ],
  candidates: [{ personId: 'p1', name: 'Personne Une', shareBp: 6_000, linkIds: ['l1', 'l2'] }],
  canFill: true,
}

/** PAR-22 step 2 (D2 v198 `PAR-22-societe-etats` 1), drawn as INV-63 draws it. */
describe("the company's ownership drawing", () => {
  const { nodes, edges } = companyGraph(OWNERSHIP, 'fr')
  const node = (id: string) => nodes.find((n) => n.id === id)

  it('puts each holder above what it holds, the company at the foot, an unlinked party out', () => {
    expect([node('p1')?.level, node('hold')?.level, node('p2')?.level, node('co')?.level]).toEqual([
      0, 1, 1, 2,
    ])
    expect(node('co')?.state).toBe('subject')
    expect(node('alone')).toBeUndefined()
  })

  it('flags the beneficial owner with its share, and lights its chain', () => {
    expect(node('p1')?.state).toBe('ubo')
    expect(node('p1')?.flag).toContain(percentOf(6_000, 'fr'))
    expect(node('p2')?.state).toBeUndefined()
    const edge = (from: string, to: string) => edges.find((e) => e.from === from && e.to === to)
    expect([edge('hold', 'co')?.state, edge('p2', 'co')?.state]).toEqual(['ubo', 'proposed'])
  })

  it('makes one edge of the links between the same two parties, holdings only', () => {
    const between = (from: string, to: string) =>
      edges.filter((e) => e.from === from && e.to === to)
    // Capital and votes of one share read as one; the representative's role is step 3's.
    expect(between('p1', 'hold').map((e) => e.label)).toEqual([
      `Capital et droits de vote ${percentOf(10_000, 'fr')}`,
    ])
    // Different shares: both named, the capital first.
    expect(between('p2', 'co').map((e) => e.label)).toEqual([
      `Capital ${percentOf(4_000, 'fr')} · Droits de vote ${percentOf(5_000, 'fr')}`,
    ])
    expect(edges).toHaveLength(3)
  })

  it('names the capital first and lights the edge, whatever order core lists the links in', () => {
    const graph = companyGraph(
      {
        subject: 'co',
        nodes: [OWNERSHIP.nodes[0], OWNERSHIP.nodes[2]] as CompanyOwnership['nodes'],
        links: [
          {
            id: 'r',
            from: 'p1',
            to: 'co',
            type: 'legal_representative',
            percentBp: null,
            state: 'validated',
          },
          { id: 'u', from: 'p1', to: 'co', type: 'usufruct', percentBp: 2_000, state: 'validated' },
          {
            id: 'c',
            from: 'p1',
            to: 'co',
            type: 'owns_capital',
            percentBp: 6_000,
            state: 'validated',
          },
        ],
        candidates: [{ personId: 'p1', name: 'Personne Une', shareBp: 6_000, linkIds: ['c'] }],
        canFill: true,
      },
      'fr',
    )
    expect(graph.edges).toEqual([
      {
        from: 'p1',
        to: 'co',
        label: `Capital ${percentOf(6_000, 'fr')} · Usufruit ${percentOf(2_000, 'fr')}`,
        state: 'ubo',
      },
    ])
  })

  it('draws a role alone when no holding links the two parties', () => {
    const roleOnly = companyGraph(
      {
        ...OWNERSHIP,
        links: [
          ...OWNERSHIP.links,
          {
            id: 'l7',
            from: 'p2',
            to: 'hold',
            type: 'legal_representative',
            percentBp: null,
            state: 'validated',
          },
        ],
      },
      'fr',
    )
    const edge = roleOnly.edges.find((e) => e.from === 'p2' && e.to === 'hold')
    expect(edge?.label).toBe('Représentant légal')
  })
})

describe('a link the adviser declared (D2 v215 2)', () => {
  const declared = { by: { name: null, you: true }, at: '2026-12-15T10:00:00Z' }
  const o: CompanyOwnership = {
    subject: 'co',
    nodes: [
      { id: 'co', kind: 'organisation', name: 'Rouvière Participations SAS' },
      { id: 'e', kind: 'person', name: 'Étienne Rouvière' },
      { id: 'lou', kind: 'person', name: 'Lou Ferrazane' },
    ],
    links: [
      { id: 'a', from: 'e', to: 'co', type: 'owns_capital', percentBp: 9_000, state: 'validated' },
      {
        id: 'b',
        from: 'lou',
        to: 'co',
        type: 'owns_capital',
        percentBp: 1_000,
        state: 'validated',
        declared,
      },
    ],
    candidates: [{ personId: 'e', name: null, shareBp: 9_000, linkIds: ['a'] }],
    canFill: true,
  }

  it('is dashed « Saisi par vous », its holder flagged so, without « IA »', () => {
    const { nodes, edges } = companyGraph(o, 'fr')
    const lou = nodes.find((n) => n.id === 'lou')
    expect(lou?.state).toBe('proposed')
    expect(lou?.flag).toBe('Saisi par vous')
    expect(lou?.ai).toBe(false)
    expect(edges.find((e) => e.from === 'lou')?.state).toBe('proposed')
    expect(edges.find((e) => e.from === 'e')?.state).toBe('ubo')
  })
})
