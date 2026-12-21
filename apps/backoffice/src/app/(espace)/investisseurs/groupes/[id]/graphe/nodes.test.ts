import { describe, expect, it } from 'vitest'
import { formatsOf } from '../../../../../../lib/formats'
import type { Team, TeamMember } from '../../../../../../lib/groups'
import { groupGraph } from './nodes'

// BO-32 « Vue en graphe » (D3 v174 `BO-32-graphe`): the people of the whole group beside it, each
// node under the one it hangs from, and the kinds as drawn (« Entité, SAS », « Avocat externe »).
const w = { ...formatsOf('fr'), me: null }
const scope = (kind: TeamMember['scope']['kind'], id: string) => ({
  kind,
  id,
  name: id,
  holder: null,
})
const member = (grantId: string, extra: Partial<TeamMember>): TeamMember => ({
  grantId,
  user: { id: grantId, name: grantId, email: null, personId: null },
  position: null,
  role: 'viewer',
  scope: scope('client_group', 'g'),
  since: '2026-11-01T00:00:00.000Z',
  grantedBy: null as unknown as TeamMember['grantedBy'],
  endsAt: null,
  outside: false,
  reaches: { holderIds: [], subscriptionIds: [] },
  manageable: true,
  changed: null,
  powers: [],
  ...extra,
})
const team: Team = {
  group: { id: 'g', name: 'Groupe' },
  reader: { managesGroup: true, managesHolders: [] },
  members: [
    member('a', { role: 'team_admin', position: 'président' }),
    member('b', { role: 'preparer', position: 'directeur financier' }),
    member('c', { role: 'signatory', scope: scope('holder', 'e1') }),
    member('d', { scope: scope('subscription', 's1'), outside: true, position: 'avocat' }),
  ],
  ended: [],
  invitations: [],
  entities: [
    {
      holderId: 'e1',
      name: 'E1',
      subscriptions: [{ id: 's1', fund: 'F1', status: 'draft' }],
      people: [],
    },
    {
      holderId: 'e2',
      name: 'E2',
      subscriptions: [{ id: 's2', fund: 'F2', status: 'draft' }],
      people: [],
    },
  ],
}
const facts = { files: new Map(), orders: new Map(), forms: new Map([['e1', 'sas']]) }

describe('groupGraph', () => {
  const { nodes } = groupGraph(team, facts, true, w)
  const row = (level: number) => nodes.filter((n) => n.level === level).map((n) => n.id)
  it('puts the group between the people of its whole scope', () => {
    expect(row(0)).toEqual(['p-b', 'g', 'p-a'])
  })
  it('keeps each node under the one it hangs from', () => {
    expect(row(2)).toEqual(['s1', 'p-c', 's2'])
  })
  it('names the kinds as drawn', () => {
    const label = (id: string) => nodes.find((n) => n.id === id)?.kind.label
    expect([label('e1'), label('e2'), label('p-b'), label('p-d')]).toEqual([
      'Entité, SAS',
      'Entité',
      'Directeur financier',
      'Avocat externe',
    ])
  })
})
