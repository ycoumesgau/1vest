import type { Team, TeamMember } from './groups'

/** A client group of invented people, for the tests of BO-32 and BO-34. */
export const G = 'a0000000-0000-4000-8000-000000000001'
export const SC = 'b0000000-0000-4000-8000-000000000001'
export const CORB = 'b0000000-0000-4000-8000-000000000002'
export const SUB_SC = 'c0000000-0000-4000-8000-000000000001'
export const SUB_CORB = 'c0000000-0000-4000-8000-000000000002'

const member = (
  grantId: string,
  name: string,
  role: TeamMember['role'],
  scope: TeamMember['scope'],
  extra: Partial<TeamMember> = {},
): TeamMember => ({
  grantId,
  user: { id: `u-${grantId}`, name, email: `${grantId}@example.test`, personId: null },
  position: null,
  role,
  scope,
  since: '2026-10-20T09:00:00.000Z',
  grantedBy: { kind: 'onevest' },
  endsAt: null,
  outside: false,
  reaches: { holderIds: [], subscriptionIds: [] },
  manageable: true,
  changed: null,
  powers: [],
  ...extra,
})

const group = { kind: 'client_group' as const, id: G, name: 'Groupe Montclar', holder: null }

export function montclar(): Team {
  return {
    group: { id: G, name: 'Groupe Montclar' },
    reader: { managesGroup: true, managesHolders: [SC, CORB] },
    members: [
      member('g-hugues', 'Hugues Montclar', 'team_admin', group),
      member('g-paul', 'Paul Estève', 'preparer', group),
      member(
        'g-aurelie',
        'Aurélie Montclar',
        'signatory',
        { kind: 'holder', id: CORB, name: 'Corbélie Participations SAS', holder: null },
        {
          signing: [{ state: 'accepted', holderId: CORB, at: null, document: null, reason: null }],
        },
      ),
      member('g-nadege', 'Nadège Fournel', 'viewer', {
        kind: 'holder',
        id: SC,
        name: 'SC Montclar Patrimoine',
        holder: null,
      }),
    ],
    ended: [
      member('g-thomas', 'Thomas Revel', 'viewer', group, {
        endsAt: '2026-11-10T23:00:00.000Z',
      }),
    ],
    invitations: [
      {
        id: 'i-ines',
        name: 'Inès Varlin',
        position: null,
        email: 'ines@example.test',
        role: 'viewer',
        scope: { kind: 'client_group', id: G },
        outside: false,
        endsOn: null,
        state: 'open',
        sentAt: '2026-11-10T09:00:00.000Z',
        expiresAt: '2026-11-24T09:00:00.000Z',
        invitedBy: { kind: 'onevest' },
      },
    ],
    entities: [
      {
        holderId: CORB,
        name: 'Corbélie Participations SAS',
        subscriptions: [{ id: SUB_CORB, fund: '1vest Scale-up Fund IV', status: 'units_issued' }],
        people: [],
      },
      {
        holderId: SC,
        name: 'SC Montclar Patrimoine',
        subscriptions: [{ id: SUB_SC, fund: '1vest Capital Europe 3', status: 'units_issued' }],
        people: [],
      },
    ],
    past: [
      {
        kind: 'grant_revoked',
        id: 'g-old',
        name: 'Lucien Varo',
        email: 'lucien@example.test',
        role: 'preparer',
        scope: { kind: 'holder', id: SC },
        since: '2026-09-01T09:00:00.000Z',
        at: '2026-10-01T09:00:00.000Z',
        by: { kind: 'onevest' },
        reason: 'Départ',
      },
    ],
  }
}
