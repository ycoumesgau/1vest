/**
 * BO-42 « 1. Détention et contrôle » and « 2. Bénéficiaires effectifs » (#889, D3 v174
 * `BO-42-entite`), for the accessibility test: the registers' entity file (Holding Ardoise SAS)
 * given the graph v174 draws, with invented people: a usufruct and a bare ownership of a family
 * company, a proposal read from its statutes, a direct holding; one owner confirmed, one
 * candidate; and D3 v210's states (`BO-42-graphe-etats`, `BO-42-beneficiaires-etats`): a link
 * compliance added, a proposal set aside, a control by other means with its reason. The panels
 * are audited open by their address (`OWNERSHIP_RECORDS`). The shapes are the domain API's
 * (`apps/backoffice/src/lib/ownership.ts`).
 */
import { ENTITY_DRAFT_ID, ENTITY_FILE_ID } from './accessibility-backoffice-registers.mjs'

const SUBJECT = '9c1e4a7d-5b3f-4e2a-8d6c-0f2b4a6e8c13'
const FAMILY = 'b2d4f6a8-0000-4000-8000-0000000000b1'
const HELENE = 'a1c3e5f7-0000-4000-8000-0000000000a1'
const BASTIEN = 'a1c3e5f7-0000-4000-8000-0000000000a2'
const LUCIE = 'a1c3e5f7-0000-4000-8000-0000000000a3'
const GAETAN = 'a1c3e5f7-0000-4000-8000-0000000000a4'
const ADDED = '2026-12-08T09:40:00.000Z'
const COMPLIANCE = { id: 'user-staff-compliance', name: 'Claire Dumontel' }
const VALIDATED = '2026-11-04T10:12:00.000Z'
const STATUTES = { documentId: 'c3e5a7b9-0000-4000-8000-0000000000c1', title: 'Statuts de la SC', page: 4 }
const TABLE = { documentId: 'c3e5a7b9-0000-4000-8000-0000000000c2', title: 'Table de capitalisation', page: 1 }

const link = (id, from, to, type, percentBp, extra = {}) => ({
  id: `d4f6b8c0-0000-4000-8000-0000000000${id}`,
  from,
  to,
  type,
  percentBp,
  status: 'validated',
  proposedBy: null,
  source: TABLE,
  validatedBy: COMPLIANCE,
  validatedAt: VALIDATED,
  corrected: null,
  reopens: [],
  added: null,
  declared: null,
  refused: null,
  correctedByClient: null,
  ...extra,
})

const LINKS = [
  link('d1', HELENE, FAMILY, 'usufruct', 6000),
  link('d2', BASTIEN, FAMILY, 'bare_ownership', 6000),
  link('d3', LUCIE, FAMILY, 'owns_capital', 4000, {
    status: 'proposed',
    proposedBy: 'reading',
    source: STATUTES,
    validatedBy: null,
    validatedAt: null,
  }),
  link('d4', FAMILY, SUBJECT, 'owns_capital', 8000, {
    // Withdrawing it re-opens Hélène Marvaud's confirmation (D3 v210 state 6's warning).
    reopens: [
      { personId: HELENE, name: 'Hélène Marvaud', decision: 'confirmed', shareBp: 6800, nextShareBp: 2000 },
    ],
  }),
  link('d5', HELENE, SUBJECT, 'owns_capital', 2000),
  link('d6', HELENE, SUBJECT, 'legal_representative', null),
  // Added by compliance, with no document (D3 v210 state 2).
  link('d7', BASTIEN, SUBJECT, 'owns_voting_rights', 1000, {
    proposedBy: 'staff',
    source: null,
    validatedAt: ADDED,
    added: { by: COMPLIANCE, at: ADDED },
  }),
  // Declared by the entity's team, to accept or refuse (INV-63, D3 v224 state 1).
  link('d8', LUCIE, SUBJECT, 'owns_voting_rights', 500, {
    status: 'declared',
    proposedBy: 'client',
    source: null,
    validatedBy: null,
    validatedAt: null,
    declared: { by: { id: 'user-lp-ardoise', name: 'Lucie Orcel', role: 'signatory' }, at: ADDED, modifiedAt: null },
  }),
]
const id = (suffix) => `d4f6b8c0-0000-4000-8000-0000000000${suffix}`

const ownership = (decidable) => ({
  decidable,
  subject: SUBJECT,
  nodes: [
    { id: SUBJECT, kind: 'organisation', name: 'Holding Ardoise', legalForm: 'SAS', place: { city: 'Nantes', country: 'FR' }, subscriber: true },
    { id: FAMILY, kind: 'organisation', name: 'SC Marvaud Famille', legalForm: 'Société civile', place: { city: 'Nantes', country: 'FR' }, subscriber: false },
    { id: HELENE, kind: 'person', name: 'Hélène Marvaud', firstNames: 'Hélène', lastName: 'Marvaud', civility: 'Mme' },
    { id: BASTIEN, kind: 'person', name: 'Bastien Orcel', firstNames: 'Bastien', lastName: 'Orcel', civility: 'M.' },
    { id: LUCIE, kind: 'person', name: 'Lucie Orcel', firstNames: 'Lucie', lastName: 'Orcel', civility: 'Mme' },
    { id: GAETAN, kind: 'person', name: 'Gaëtan Ferlac', firstNames: 'Gaëtan', lastName: 'Ferlac', civility: 'M.' },
  ],
  links: LINKS,
  beneficialOwners: [
    {
      personId: HELENE,
      name: 'Hélène Marvaud',
      path: [id('d1'), id('d4'), id('d5')],
      paths: [[id('d1'), id('d4')], [id('d5')]],
      sharePercentBp: 6800,
      capitalBp: 6800,
      votesBp: 6800,
      basis: 'capital',
      legalRepresentative: true,
      decision: 'confirmed',
      decidedBy: COMPLIANCE,
      decidedAt: VALIDATED,
      reason: null,
      reopened: null,
      cancelled: null,
    },
    {
      personId: BASTIEN,
      name: 'Bastien Orcel',
      path: [id('d2'), id('d4')],
      paths: [[id('d2'), id('d4')]],
      sharePercentBp: 4800,
      capitalBp: 4800,
      votesBp: 5800,
      basis: 'votes',
      legalRepresentative: false,
      decision: 'candidate',
      decidedBy: null,
      decidedAt: null,
      reason: null,
      reopened: null,
      cancelled: null,
    },
    {
      personId: GAETAN,
      name: 'Gaëtan Ferlac',
      path: [],
      paths: [],
      sharePercentBp: null,
      capitalBp: 0,
      votesBp: 0,
      basis: 'other_means',
      legalRepresentative: false,
      decision: 'other_means',
      decidedBy: COMPLIANCE,
      decidedAt: ADDED,
      reason: 'Pacte d’associés : droit de veto sur les décisions de gestion.',
      reopened: null,
      cancelled: null,
    },
  ],
  setAside: [
    {
      linkId: id('d8'),
      from: LUCIE,
      to: SUBJECT,
      type: 'owns_voting_rights',
      percentBp: 900,
      fromName: 'Lucie Orcel',
      toName: 'Holding Ardoise',
      reason: 'Doublon du capital déclaré.',
      by: COMPLIANCE,
      at: ADDED,
    },
  ],
  proposals: { validated: 2, corrected: 0, setAside: 1, open: decidable ? 1 : 0 },
  declarations: { toDecide: 1, withClient: 0, accepted: 0 },
  pending: [{ personId: LUCIE, name: 'Lucie Orcel' }],
  open: decidable ? { links: 2, owners: 1 } : { links: 0, owners: 0 },
})

/** The panels of blocks 1 and 2 (D3 v210), each audited open on the file in review. */
export const OWNERSHIP_RECORDS = [
  `${ENTITY_FILE_ID}?lien=ajouter`,
  `${ENTITY_FILE_ID}?corriger=${id('d3')}`,
  `${ENTITY_FILE_ID}?modifier=${id('d5')}`,
  `${ENTITY_FILE_ID}?ecarter=${id('d3')}`,
  `${ENTITY_FILE_ID}?retirer=${id('d4')}`,
  `${ENTITY_FILE_ID}?ecarter-candidat=${BASTIEN}`,
  `${ENTITY_FILE_ID}?autres-moyens=1`,
  `${ENTITY_FILE_ID}?refuser-lien=${id('d8')}`,
]

/** Adds blocks 1 and 2 to the stand-in's reads: the file in review, and its draft beside. */
export function withOwnershipReads(reads) {
  reads[`files/${ENTITY_FILE_ID}/ownership`] = ownership(true)
  // The review's counts, as `core` adds blocks 1 and 2 to them (« Avant la décision »).
  reads[`files/${ENTITY_FILE_ID}`].review = {
    clientGroup: null,
    preparedBy: [],
    category: null,
    open: { registers: 2, category: 0, ownership: 2 },
  }
  reads[`files/${ENTITY_DRAFT_ID}/ownership`] = ownership(false)
  // The holder's documents « Pièce » offers (D3 v210 state 1).
  const holder = reads[`files/${ENTITY_FILE_ID}`].holderId
  const doc = (d, category) => ({
    id: d.documentId,
    class: 'kyc',
    category,
    title: d.title,
    subscriptionId: null,
    investorFileId: ENTITY_FILE_ID,
    mimeType: 'application/pdf',
    sizeBytes: 182_000,
    source: 'upload',
  })
  reads[`holders/${holder}/documents`] ??= [doc(STATUTES, 'statutes'), doc(TABLE, 'cap_table')]
}
