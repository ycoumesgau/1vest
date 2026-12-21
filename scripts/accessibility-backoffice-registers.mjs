/**
 * BO-42 reduced to « 3. Registres » (lot 6, D3 v174 `BO-42-entite`, v187 `BO-42-registres-etats`
 * and `BO-42-clore-point`), for the accessibility test: the audited file made an entity's, its
 * registers consulted at sending with two open points and one closed. People, firm and ids of
 * the audit; the shapes are the domain API's (`apps/backoffice/src/lib/core.ts`).
 */

/** The entity's file, audited bare and with « Clore le point » open (`AUDIT_STATES`). */
export const ENTITY_FILE_ID = '3a8d5f20-7b1c-4e9a-8d2f-6c4b0e1a9f37'
/** The same entity's file before its sending (v187 state 2), audited beside (`AUDIT_RECORDS`). */
export const ENTITY_DRAFT_ID = '4b9e6a31-8c2d-4f1a-9e3b-7d5c1f2a0e48'
/** The open point on the beneficial owners, the one « Divergence signalée au greffe » applies to. */
export const OWNERS_GAP_ID = '5e2c7a91-0d4b-4f8e-a3c6-1b9d7e2f4a58'
const BASE_FILE_ID = '1e49d390-01e7-4071-aaf3-4c033aede325'
const HOLDER_ID = '7d4b1e93-2c6a-4f0d-9b8e-3a5c7f1d2e64'
const ORGANISATION_ID = '9c1e4a7d-5b3f-4e2a-8d6c-0f2b4a6e8c13'
const OFFICER = { personId: 'a1c3e5f7-0000-4000-8000-0000000000a1', name: 'Hélène Marvaud', role: 'president', civility: 'Mme' }
const OWNER = { personId: 'a1c3e5f7-0000-4000-8000-0000000000a2', name: 'Bastien Orcel' }
const CONSULTED = '2026-11-29T13:52:30.000Z'

const gap = (id, element, closed) => ({
  id,
  element,
  outcome: closed ? 'explained' : null,
  reason: closed ? 'Transfert du siège voté le 12/11, pas encore inscrit au registre.' : null,
  closedAt: closed ? '2026-11-30T09:12:00.000Z' : null,
  closedBy: closed ? 'user-staff-compliance' : null,
  closedByName: closed ? 'Claire Dumontel' : null,
  requestId: null,
  requestStatus: null,
  requestCreatedAt: null,
})

/** Adds the entity's file and holder to the stand-in's reads, from the audited file's. */
export function withRegisterReads(reads) {
  const base = reads[`files/${BASE_FILE_ID}`]
  reads[`files/${ENTITY_FILE_ID}`] = {
    ...structuredClone(base),
    id: ENTITY_FILE_ID,
    holderId: HOLDER_ID,
    blocks: [],
    requirements: [],
    registers: {
      consultedAt: CONSULTED,
      registrationNumber: '900000017',
      found: true,
      rows: [
        { element: 'legal_name', declared: 'Holding Ardoise', registered: 'Holding Ardoise', result: 'same' },
        { element: 'legal_form', declared: 'SAS', registered: 'SAS', result: 'same' },
        {
          element: 'seat',
          declared: { city: 'Nantes', country: 'FR' },
          registered: { city: 'Angers', country: 'FR' },
          result: 'gap',
        },
        { element: 'officers', declared: [OFFICER], registered: [], result: 'gap' },
        { element: 'share_capital', declared: 100000, registered: 100000, result: 'same' },
        { element: 'beneficial_owners', declared: [OWNER], registered: [], result: 'gap' },
      ],
      gaps: [
        gap('2b7e9c14-6a3d-4f1b-8e5c-9d0a2f4b6c71', 'officers', false),
        gap(OWNERS_GAP_ID, 'beneficial_owners', false),
        gap('8f3a6d2c-1e5b-4a7f-9c0d-4b2e6a8f1d35', 'seat', true),
      ],
      open: 2,
    },
  }
  const consulted = reads[`files/${ENTITY_FILE_ID}`]
  reads[`files/${ENTITY_DRAFT_ID}`] = {
    ...structuredClone(consulted),
    id: ENTITY_DRAFT_ID,
    status: 'draft',
    sentToHolderAt: null,
    registers: {
      consultedAt: null,
      registrationNumber: '900000017',
      found: null,
      rows: consulted.registers.rows.map((r) => ({ ...r, registered: null, result: null })),
      gaps: [],
      open: 0,
    },
  }
  reads[`holders/${HOLDER_ID}`] = {
    ...structuredClone(reads['holders/845c9315-e0c9-4e43-a084-9874f07ab426']),
    id: HOLDER_ID,
    type: 'organisation',
    personId: null,
    organisationId: ORGANISATION_ID,
    mifidCategory: 'professional',
    person: null,
    organisation: { id: ORGANISATION_ID, legalName: 'Holding Ardoise' },
    file: { id: ENTITY_FILE_ID, status: 'in_review', nextReviewAt: null, dueOn: null, due: null, overdue: false },
  }
  return reads
}
