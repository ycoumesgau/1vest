/**
 * BO-33 « Fiche entité » for the accessibility test (lot 6): what the stand-in of `core` answers
 * for `GET holders/{id}` and `GET holders/{id}/entity-record`, on two invented entities: one of a
 * client group, its file approved and its graph validated; one of a household, its file in review,
 * its company not found in the register and its ownership waiting. Its shape is the domain API's
 * (`apps/backoffice/src/lib/entity-record.ts`).
 */
export const ENTITY_GROUP_ID = 'b0330a11-6d2e-4c8f-9a1b-2e3f4a5b6c71'
export const ENTITY_HOUSEHOLD_ID = 'b0330b22-7e3f-4d9a-8b2c-3f4a5b6c7d82'

const at = '2026-11-06T10:00:00.000Z'
const holderRead = (id, name) => ({
  id,
  type: 'legal_entity',
  personId: null,
  organisationId: id,
  person: null,
  organisation: { id, legalName: name },
  file: null,
})

const person = (id, name, first, last, civility) => ({
  id,
  kind: 'person',
  name,
  firstNames: first,
  lastName: last,
  civility,
  holderId: null,
})
const link = (id, from, to, type, percentBp) => ({
  id,
  from,
  to,
  type,
  percentBp,
  status: 'validated',
  proposedBy: 'staff',
  validatedAt: at,
  source: null,
  validatedBy: null,
  corrected: null,
  reopens: [],
  added: null,
  declared: null,
  refused: null,
  correctedByClient: null,
})

const GROUP_RECORD = {
  holder: {
    id: ENTITY_GROUP_ID,
    name: 'Audit Participations SAS',
    legalForm: 'Société par actions simplifiée',
    seat: { city: 'Lyon', country: 'FR' },
    channel: 'institutional',
    group: { id: 'b0330c33-8f4a-4eab-9c3d-4a5b6c7d8e93', name: 'Groupe Audit' },
    contact: { name: 'Contact Audit' },
    household: null,
    signature: { rule: 'two_of_n', limit: null, delegate: null },
    regulated: null,
    category: null,
  },
  file: { id: 'b0330d44-9a5b-4fbc-8d4e-5b6c7d8e9fa4', status: 'approved', since: at, by: 'Conformité Audit', nextReviewAt: '2027-11-06T00:00:00.000Z', asked: 0 },
  screening: { state: 'clear', at: '2026-11-03T08:00:00.000Z' },
  identity: {
    source: 'register',
    consultedAt: '2026-11-03T08:00:00.000Z',
    registrationNumber: '900000025',
    legalName: 'Audit Participations SAS',
    legalForm: 'Société par actions simplifiée',
    seat: { city: 'Lyon', country: 'FR' },
    shareCapital: 200000000,
    officers: [{ personId: 'p1', name: 'Hugo Audit', role: 'president', civility: 'M.' }],
    beneficialOwners: ['Hugo Audit', 'Alice Audit'],
  },
  ownership: {
    state: 'validated',
    validatedAt: at,
    view: {
      subject: 'o1',
      nodes: [
        person('p1', 'Hugo Audit', 'Hugo', 'Audit', 'M.'),
        person('p2', 'Alice Audit', 'Alice', 'Audit', 'Mme'),
        { id: 'o2', kind: 'organisation', name: 'SC Audit Patrimoine', legalForm: 'Société civile', place: { city: 'Lyon', country: 'FR' }, subscriber: false, holderId: null },
        { id: 'o1', kind: 'organisation', name: 'Audit Participations SAS', legalForm: 'Société par actions simplifiée', place: { city: 'Lyon', country: 'FR' }, subscriber: true, holderId: null },
      ],
      links: [
        link('l1', 'p1', 'o1', 'owns_capital', 2000),
        link('l2', 'o2', 'o1', 'owns_capital', 8000),
        link('l3', 'p2', 'o2', 'owns_capital', 6000),
      ],
      beneficialOwners: [
        { personId: 'p1', name: 'Hugo Audit', path: ['l1'], sharePercentBp: 2000, decision: 'confirmed', reopened: null },
        { personId: 'p2', name: 'Alice Audit', path: ['l3', 'l2'], sharePercentBp: 4800, decision: 'confirmed', reopened: null },
      ],
      pending: [],
      linkReports: [],
      entityStatuses: [],
      open: { links: 0, owners: 0 },
    },
  },
  people: [
    { personId: 'p1', name: 'Hugo Audit', civility: 'M.', functions: ['president'], position: null, representative: true, owner: { shareBp: 2000, via: null }, access: [{ scope: 'client_group', reference: null, role: 'team_admin', endsAt: null }], powers: { validatedAt: at, document: 'Extrait Kbis' } },
    { personId: 'p3', name: 'Paul Audit', civility: 'M.', functions: [], position: 'Directeur financier', representative: false, owner: null, access: [{ scope: 'subscription', reference: 'SOUS-2026-00031', role: 'preparer', endsAt: '2027-03-31T00:00:00.000Z' }], powers: null },
    { personId: 'p2', name: 'Alice Audit', civility: 'Mme', functions: [], position: null, representative: false, owner: { shareBp: 4800, via: 'SC Audit Patrimoine' }, access: [], powers: null },
  ],
}

const HOUSEHOLD_RECORD = {
  ...GROUP_RECORD,
  holder: {
    ...GROUP_RECORD.holder,
    id: ENTITY_HOUSEHOLD_ID,
    name: 'SC Audit Investissements',
    legalForm: 'Société civile',
    channel: 'advised',
    group: null,
    contact: null,
    household: { id: 'h1', name: 'Audit', firm: 'Cabinet Audit', adviser: 'Conseiller Audit', members: [{ holderId: 'b0330c33-0000-4000-8000-000000000001', name: 'Margaux Audit' }], companies: ['SC Audit Investissements'] },
    signature: { rule: 'delegation', limit: 50000000, delegate: 'Lucas Audit' },
    regulated: { value: 'aif', decision: 'to_confirm', by: null, at: null },
  },
  file: { id: 'b0330e55-ab6c-40cd-9e5f-6c7d8e9fa0b5', status: 'in_review', since: at, by: 'Conformité Audit', nextReviewAt: null, asked: 0 },
  screening: { state: 'review', at: '2026-11-03T08:00:00.000Z', hits: null, first: null },
  identity: { ...GROUP_RECORD.identity, source: 'not_found', consultedAt: null, legalName: 'SC Audit Investissements', legalForm: 'Société civile', shareCapital: null, officers: [], beneficialOwners: [] },
  ownership: { state: 'pending', proposed: 2, declared: 1 },
  people: [],
}

export const ENTITY_RECORD_READS = {
  [`holders/${ENTITY_GROUP_ID}`]: holderRead(ENTITY_GROUP_ID, 'Audit Participations SAS'),
  [`holders/${ENTITY_GROUP_ID}/entity-record`]: GROUP_RECORD,
  [`holders/${ENTITY_HOUSEHOLD_ID}`]: holderRead(ENTITY_HOUSEHOLD_ID, 'SC Audit Investissements'),
  [`holders/${ENTITY_HOUSEHOLD_ID}/entity-record`]: HOUSEHOLD_RECORD,
}

/** `/investisseurs/[id]` audited on both entities too (`AUDIT_RECORDS`). */
export const ENTITY_RECORDS = [ENTITY_GROUP_ID, ENTITY_HOUSEHOLD_ID]
