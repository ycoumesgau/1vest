/**
 * « Dossier de la société » read by its representative (D1 (suite) v64, #1247) in the
 * accessibility test: a company of the audit's investor, its file prepared by her adviser, one
 * block corrected by him and still to confirm, the others confirmed, so that the page shows a
 * card with its gestures and the comparison of 2 d; and a second company whose blocks are all
 * confirmed, its forms still to read, for the signature page (3 a). Invented names the seed does
 * not use. `investorRead` (`accessibility-investor.mjs`) asks it the reads it holds, the
 * sections' reads lent by the audit's entity file.
 */

/** The company whose file is to confirm (2 a to 2 e). */
export const COMPANY_DUE = 'audit-company-due'
/** The company whose file is to sign (3 a). */
export const COMPANY_SIGN = 'audit-company-sign'

const SENT = '2026-12-14T10:20:00.000Z'
const ADVISER = { userId: 'user-audit-adviser', name: 'Julien Abadie' }

const section = (key, state, extra = {}) => ({
  key,
  state,
  confirmedAt: state === 'confirmed' ? '2026-12-15T08:30:00.000Z' : null,
  report: null,
  corrected: null,
  answer: null,
  transmittedAt: null,
  onevest: null,
  changedAt: null,
  changedBy: null,
  before: null,
  ...extra,
})

const review = (holderId, name, sections, lock) => ({
  holderId,
  fileId: `${holderId}-file`,
  name,
  registrationNumber: '900000025',
  status: 'awaiting_holder',
  sentAt: SENT,
  approvedAt: null,
  preparedBy: ADVISER,
  signer: {
    personId: 'person-audit-signer',
    name: 'Claire Morvan',
    role: 'legal_representative',
    powersAcceptedAt: '2026-12-14T10:25:00.000Z',
    office: 'president',
  },
  update: null,
  sections,
  documents: [
    { key: 'beneficial_owners_declaration', version: 'audit-print', readAt: null },
    { key: 'tax_self_certification', version: 'audit-print', readAt: null },
  ],
  signed: null,
  extract: null,
  lock,
  // The register of beneficial owners as 1vest consulted it: the note under Détention (2 a).
  beneficialOwners: { consultedAt: SENT, same: true, names: ['Claire Morvan'] },
})

const DUE = review(
  COMPANY_DUE,
  'Ardoise Conseil',
  [
    section('identity', 'confirmed'),
    section('people', 'confirmed'),
    section('ownership', 'confirmed'),
    section('tax', 'confirmed'),
    // Corrected by the adviser after her report: its value before and after (2 d).
    section('funds_and_account', 'to_confirm', {
      corrected: { at: '2026-12-15T09:10:00.000Z', by: ADVISER },
      changedAt: '2026-12-15T09:10:00.000Z',
      changedBy: ADVISER,
      before: {
        at: SENT,
        by: ADVISER,
        approved: false,
        changes: [
          {
            kind: 'wealth_and_source_of_funds',
            field: 'origin',
            before: 'Trésorerie d’exploitation',
            after: 'Trésorerie d’exploitation et cession d’un actif',
          },
        ],
      },
    }),
  ],
  'sections',
)

const SIGN = review(
  COMPANY_SIGN,
  'Brisants Participations',
  ['identity', 'people', 'ownership', 'tax', 'funds_and_account'].map((key) =>
    section(key, 'confirmed'),
  ),
  'documents',
)

/** « Vos sociétés » (1 a) and the home's lines (1 b): the two companies, as `core` lists them. */
const COMPANIES = [DUE, SIGN].map((r) => ({
  holderId: r.holderId,
  name: r.name,
  fileId: r.fileId,
  state: 'to_sign',
  preparedBy: ADVISER.name,
  sentAt: SENT,
  approvedAt: null,
  role: 'legal_representative',
  office: 'president',
  changed: [],
}))

const SECTION_READS = ['identity', 'people', 'ownership', 'tax', 'funds']

/**
 * The reads of both companies, keyed as `investorRead` finds them. `entity` holds the audit's
 * entity-file reads by their path's last word, lent to each company under its own holder.
 */
export function companyReads(entity) {
  const reads = { companies: COMPANIES }
  for (const r of [DUE, SIGN]) {
    reads[`holders/${r.holderId}/company-file`] = r
    reads[`files/${r.fileId}`] = { blocks: [], requirements: [] }
    for (const read of SECTION_READS)
      reads[`holders/${r.holderId}/entity-file/${read}`] = {
        ...entity[read],
        subscriptionId: null,
        holderId: r.holderId,
      }
  }
  return reads
}
