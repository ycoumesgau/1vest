/**
 * BO-32 « Fiche groupe client » and BO-34 « Modifier un accès », « Qui voit quoi » (lot 6, D3
 * v174, v226), for the accessibility test: a client group of two entities, a team with an
 * administrator, a preparer, a signatory with accepted powers, an outside adviser on one
 * subscription, an open invitation, an ended access and a revoked one, and its history. Invented
 * people; the shapes are the domain API's (`apps/backoffice/src/lib/groups.ts`). The record's
 * tabs, « Inviter » and « Révoquer » are audited by their address (`AUDIT_STATES`).
 */

export const GROUP_ID = '6e2c9a41-7d3b-4f5e-8a1c-2b4d6f8e0a51'
const CORB = '6e2c9a41-0000-4000-8000-0000000000e1'
const SCMP = '6e2c9a41-0000-4000-8000-0000000000e2'
const SUB_CORB = '6e2c9a41-0000-4000-8000-0000000000c1'
const SUB_SCMP = '6e2c9a41-0000-4000-8000-0000000000c2'
export const GROUP_INVITATION = '6e2c9a41-0000-4000-8000-0000000000a1'
export const GROUP_ENDED = 'g-cordeil'
const NOW = '2026-12-12T09:40:00.000Z'
const GROUP = { kind: 'client_group', id: GROUP_ID, name: 'Groupe Orsenne', holder: null }
const CORBELIE = { id: CORB, name: 'Valdrôme Participations SAS' }
const SC = { id: SCMP, name: 'SC Orsenne Patrimoine' }

const member = (grantId, name, role, scope, extra = {}) => ({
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
  signing: [],
  ...extra,
})

const TEAM = {
  group: { id: GROUP_ID, name: 'Groupe Orsenne' },
  reader: { managesGroup: true, managesHolders: [CORB, SCMP] },
  members: [
    member('g-orsenne', 'Bérénice Orsenne', 'team_admin', GROUP, { position: 'président' }),
    member('g-malaret', 'Quentin Malaret', 'preparer', GROUP, {
      position: 'directeur financier',
      grantedBy: { kind: 'member', name: 'Bérénice Orsenne' },
    }),
    member('g-ondine', 'Ondine Orsenne', 'signatory', { kind: 'holder', ...CORBELIE, holder: null }, {
      powers: [{ holderId: CORB, type: 'authorised_signatory', validatedAt: '2026-10-28T10:00:00.000Z', documentId: null }],
      signing: [{ state: 'accepted', holderId: CORB, at: '2026-10-28T10:00:00.000Z', document: 'Délégation de pouvoirs', reason: null }],
    }),
    member('g-lhermite', 'Mathis Lhermite', 'viewer', { kind: 'holder', ...SC, holder: null }, {
      since: '2026-10-28T09:00:00.000Z',
    }),
    member(
      'g-vernaz',
      'Maître Éloi Vernaz',
      'viewer',
      { kind: 'subscription', id: SUB_CORB, name: '1vest Scale-up Fund IV', holder: CORBELIE },
      { outside: true, position: 'avocat', endsAt: '2027-03-31T22:00:00.000Z' },
    ),
  ],
  ended: [
    member(GROUP_ENDED, 'Damien Cordeil', 'viewer', GROUP, {
      since: '2026-09-01T09:00:00.000Z',
      endsAt: '2026-11-10T23:00:00.000Z',
    }),
  ],
  invitations: [
    {
      id: GROUP_INVITATION,
      name: 'Léa Ferrat',
      position: 'trésorière',
      email: 'lea.ferrat@example.test',
      role: 'viewer',
      scope: { kind: 'client_group', id: GROUP_ID },
      outside: false,
      endsOn: null,
      state: 'open',
      sentAt: '2026-12-10T09:00:00.000Z',
      expiresAt: '2026-12-24T09:00:00.000Z',
      invitedBy: { kind: 'onevest' },
    },
  ],
  entities: [
    {
      holderId: CORB,
      name: CORBELIE.name,
      subscriptions: [{ id: SUB_CORB, fund: '1vest Scale-up Fund IV', status: 'units_issued' }],
      people: [],
    },
    {
      holderId: SCMP,
      name: SC.name,
      subscriptions: [{ id: SUB_SCMP, fund: '1vest Direct Lending VIII', status: 'under_review' }],
      people: [],
    },
  ],
  past: [
    {
      kind: 'grant_revoked',
      id: 'g-varo',
      name: 'Lucien Varo',
      email: 'lucien.varo@example.test',
      role: 'preparer',
      scope: { kind: 'holder', id: SCMP },
      since: '2026-09-01T09:00:00.000Z',
      at: '2026-10-01T09:00:00.000Z',
      by: { kind: 'onevest' },
      reason: 'Départ de l’entreprise.',
    },
  ],
}

const RECORD = {
  group: { id: GROUP_ID, name: 'Groupe Orsenne', createdAt: '2026-09-01T09:00:00.000Z', salesforceId: '001AUDIT0000GRP' },
  counts: { entities: 2, people: 6, withAccess: 5 },
  entities: [
    {
      holderId: CORB,
      name: CORBELIE.name,
      legalForm: 'sas',
      file: { status: 'approved', approvedAt: '2026-10-15T09:00:00.000Z' },
      subscriptions: { open: 0, done: 1 },
      funds: 1,
    },
    {
      holderId: SCMP,
      name: SC.name,
      legalForm: 'sc',
      file: { status: 'in_review', approvedAt: null },
      subscriptions: { open: 1, done: 0 },
      funds: 0,
    },
  ],
  admins: ['Bérénice Orsenne'],
  owner: { name: 'Sarah Bellanger', email: 'sarah.bellanger@example.test', phone: null },
  // A correction over the account (D3 v240 `BO-32-contact-etats` 1): the form, its origin line,
  // the account's values under the fields, « Reprendre les valeurs de Salesforce », the preview.
  contact: {
    name: 'Sarah Bellanger',
    position: 'Relations investisseurs',
    email: 'sarah.bellanger@example.test',
    phone: '01 00 00 00 17',
    source: 'corrected',
    at: '2026-12-11T09:00:00.000Z',
    by: 'Paul Mercadier',
    syncedAt: '2026-12-01T08:30:00.000Z',
  },
  fromSalesforce: {
    name: 'Sarah Bellanger',
    position: null,
    email: 'sarah.bellanger@example.test',
    phone: null,
  },
  mayCorrect: true,
  salesforce: {
    state: 'synced',
    lastAt: NOW,
    lastSuccessAt: NOW,
    opportunities: [
      {
        subscriptionId: SUB_CORB,
        salesforceId: '006AUDIT0000OPP',
        reference: 'SOU-2026-0412',
        fund: '1vest Scale-up Fund IV',
        amount: 500000000,
        currency: 'EUR',
        status: 'units_issued',
      },
    ],
  },
}

const line = (id, action, family, extra = {}) => ({
  id,
  action,
  at: NOW,
  actorName: 'Sarah Bellanger',
  actorSide: 'staff',
  service: 'middle_office',
  source: 'backoffice',
  reason: null,
  family,
  person: null,
  role: null,
  scope: null,
  subscription: null,
  before: null,
  onRequest: false,
  ...extra,
})

const HISTORY = {
  createdAt: '2026-09-01T09:00:00.000Z',
  items: [
    line('h1', 'team.changed_by_house', 'access', {
      person: 'Quentin Malaret',
      role: 'preparer',
      scope: { kind: 'client_group', name: 'Groupe Orsenne' },
      before: { role: 'viewer', scope: 'Groupe Orsenne' },
      reason: 'Il prépare les souscriptions du groupe.',
      onRequest: true,
    }),
    line('h2', 'invitation.sent', 'access', {
      at: '2026-12-10T09:00:00.000Z',
      actorName: 'Bérénice Orsenne',
      actorSide: 'investor',
      service: null,
      source: 'investor',
      person: 'Léa Ferrat',
      role: 'viewer',
      scope: { kind: 'client_group', name: 'Groupe Orsenne' },
    }),
    line('h3', 'salesforce.account_owner_set', 'salesforce', {
      at: '2026-12-01T09:00:00.000Z',
      actorName: null,
      actorSide: null,
      service: null,
      source: 'salesforce',
    }),
  ],
}

/** Adds the group's reads to the stand-in's. */
export function withGroupReads(reads) {
  const g = `client-groups/${GROUP_ID}`
  reads['client-groups'] = { items: [{ id: GROUP_ID, name: 'Groupe Orsenne', entities: 2, people: 6 }] }
  reads[g] = RECORD
  reads[`${g}/team`] = TEAM
  reads[`${g}/history`] = HISTORY
}
