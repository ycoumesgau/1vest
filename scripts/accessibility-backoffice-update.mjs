/**
 * BO-41 on an update the holder sent, for the accessibility test (#574, D3 v172
 * `BO-41-mise-a-jour`): the audited file under review, made an update instead. She moved to
 * Belgium: her contact and her tax residence changed (before and after), the other blocks are
 * confirmed as they stood, the update asked one new piece, and her adviser joined a proof of the
 * new residence that reads another country (D3 v196). People and ids of the audit; the
 * shapes are the domain API's (`apps/backoffice/src/lib/core.ts`).
 */

/** The update in review, audited beside the new file (`BACKOFFICE_RECORDS`). */
export const UPDATE_FILE_ID = '6c2f8e14-3a5b-4d7c-9e1f-2b4a6d8c0e17'
const BASE_FILE_ID = '1e49d390-01e7-4071-aaf3-4c033aede325'
/**
 * Her new country declared and not sent: her new self-certification is owed before she can (D3
 * v196 `BO-41-mise-a-jour-justificatif-etats` state 1), with the adviser's proof beside it.
 */
export const DECLARED_FILE_ID = '9b4d2f61-7c3e-4a85-b1d6-5e8f0a2c4b39'

const SINCE = '2026-11-02T09:00:00.000Z'
const SENT = '2026-11-11T17:40:00.000Z'
const CONFIRMED = '2026-11-11T17:38:00.000Z'

/** Adds the update's reads to the stand-in's, from the audited file's. */
export function withUpdateReads(reads) {
  const base = reads[`files/${BASE_FILE_ID}`]
  const file = structuredClone(base)
  const changed = {
    contact: (data) => ({
      ...data,
      address: { line1: 'Rue de la Démonstration 8', postalCode: '1050', city: 'Ixelles', country: 'BE' },
    }),
    tax_residence: (data) => ({
      ...data,
      residences: [{ country: 'BE', tin: 'DEMO-TIN-0002' }],
      selfCertification: true,
    }),
  }
  // The tax residence entered by the adviser for her, then confirmed and signed by her (D3 v172).
  const entered = {
    contact: { source: 'holder', enteredBy: null, confirmedByHolderAt: null },
    tax_residence: {
      source: 'adviser_on_behalf',
      enteredBy: 'd1d1d1d1-0000-4000-8000-000000000001',
      enteredByName: 'Paul Verdier, Ardéval Patrimoine',
      confirmedByHolderAt: CONFIRMED,
      createdAt: '2026-11-10T09:00:00.000Z',
    },
  }
  reads[`files/${UPDATE_FILE_ID}`] = {
    ...file,
    id: UPDATE_FILE_ID,
    version: 2,
    approvedAt: '2024-03-14T10:00:00.000Z',
    approvedBy: 'user-staff-compliance',
    nextReviewAt: '2027-03-14',
    sentToHolderAt: null,
    metInPersonOn: null,
    noteToCompliance: null,
    updatedAt: SENT,
    update: {
      since: SINCE,
      change: { kind: 'country', residenceCountry: 'BE', previousCountry: 'FR', declaredOn: '2026-11-02' },
      answerBy: null,
      sentAt: SENT,
    },
    blocks: file.blocks.map((b) =>
      changed[b.kind]
        ? {
            ...b,
            investorFileId: UPDATE_FILE_ID,
            version: 2,
            data: changed[b.kind](b.data),
            previous: b.data,
            changedKeys: b.kind === 'contact' ? ['address'] : ['residences', 'selfCertification'],
            status: 'pending_validation',
            validatedBy: null,
            validatedAt: null,
            createdAt: '2026-11-11T17:30:00.000Z',
            ...entered[b.kind],
          }
        : { ...b, investorFileId: UPDATE_FILE_ID, confirmedByHolderAt: CONFIRMED },
    ),
    requirements: [
      {
        ...file.requirements[0],
        investorFileId: UPDATE_FILE_ID,
        status: 'in_review',
        decidedAt: null,
        decidedBy: null,
        createdAt: SINCE,
        piece: { addedAt: '2026-11-11T17:20:00.000Z', addedBy: 'investor' },
        reading: {
          state: 'proposed',
          at: '2026-11-11T17:21:00.000Z',
          decision: 'accept',
          reason: null,
          rule: 'conform',
          warning: null,
          missing: [],
          facts: { type: 'utility_bill', issuedOn: null, expiresOn: null, documentDate: '2026-10-28' },
        },
      },
    ],
    nextReviewOnApproval: '2029-11-12',
    reviewPeriods: { enhanced: 1, standard: 3, simplified: 5 },
    requests: [],
    // The adviser's proof of her new residence, reading another country than the one she
    // declared (D3 v196 `BO-41-mise-a-jour-justificatif-etats` state 3): its box, the banner, the
    // gap on the country's line, its row in « Pièces » and the head's count are audited.
    residenceProof: {
      documentId: '7a3c9e51-2d4b-4f68-9a1c-3e5b7d9f1a24',
      title: 'attestation-residence-demo.pdf',
      pages: 1,
      source: 'meeting',
      receivedOn: '2026-11-09',
      joinedAt: '2026-11-09T15:05:00.000Z',
      fields: { type: 'residence_certificate', country: 'CH', name: 'Jeanne Laborderie', date: '2026-11-04' },
      marks: { type: 'read', country: 'read', name: 'read', date: 'corrected' },
      read: { type: 'residence_certificate', country: 'CH', name: 'Jeanne Laborderie', date: '2026-11-05' },
      declared: 'BE',
      matches: false,
      knowingly: true,
      by: { name: 'Paul Verdier', firm: 'Ardéval Patrimoine' },
    },
    reminded: { at: '2026-11-09T15:05:00.000Z', side: 'partner' },
    // Screened again when she sent it: nothing found.
    screening: [{ ...file.screening[0], trigger: 'file_submitted', ranAt: '2026-11-11T17:41:00.000Z' }],
  }
  reads[`files/${DECLARED_FILE_ID}`] = {
    ...structuredClone(base),
    id: DECLARED_FILE_ID,
    status: 'update_due',
    // Her block as `core` reopens it at the declaration: a new version, the certification due,
    // `up_to_date` and never validated, its previous version beside it.
    blocks: base.blocks.map((b) =>
      b.kind === 'tax_residence'
        ? {
            ...b,
            investorFileId: DECLARED_FILE_ID,
            version: b.version + 1,
            data: { ...b.data, selfCertification: undefined, certificationDue: true },
            previous: b.data,
            changedKeys: ['certificationDue'],
            status: 'up_to_date',
            validatedAt: null,
            validatedBy: null,
            confirmedByHolderAt: null,
            createdAt: SINCE,
          }
        : { ...b, investorFileId: DECLARED_FILE_ID },
    ),
    requirements: [],
    requests: [],
    update: {
      since: SINCE,
      change: { kind: 'country', residenceCountry: 'BE', previousCountry: 'FR', declaredOn: '2026-11-02' },
      answerBy: '2027-01-01',
      sentAt: null,
    },
    residenceProof: {
      documentId: '2e6a8c40-1b3d-4f57-8a9c-0d2e4f6a8b13',
      title: 'attestation-residence-demo.pdf',
      pages: 1,
      source: 'email',
      receivedOn: '2026-11-08',
      joinedAt: '2026-11-09T15:05:00.000Z',
      fields: { type: 'residence_certificate', country: 'BE', name: 'Jeanne Laborderie', date: '2026-11-04' },
      marks: { type: 'read', country: 'read', name: 'read', date: 'read' },
      read: { type: 'residence_certificate', country: 'BE', name: 'Jeanne Laborderie', date: '2026-11-04' },
      declared: 'BE',
      matches: true,
      knowingly: false,
      by: { name: 'Paul Verdier', firm: 'Ardéval Patrimoine' },
    },
    reminded: { at: '2026-11-09T15:05:00.000Z', side: 'partner' },
  }
  reads[`files/${DECLARED_FILE_ID}/timeline`] = []
  reads[`files/${UPDATE_FILE_ID}/timeline`] = [
    {
      id: '4d1e7a20-5b3c-4f6d-8e90-1a2b3c4d5e01',
      action: 'file.update_due',
      actorUserId: null,
      actorName: null,
      actorSide: null,
      onBehalfOfHolderId: null,
      source: 'system',
      before: { status: 'approved' },
      after: { status: 'update_due' },
      reason: null,
      occurredAt: SINCE,
    },
    {
      id: '4d1e7a20-5b3c-4f6d-8e90-1a2b3c4d5e03',
      action: 'file.review_started',
      actorUserId: 'user-staff-compliance',
      actorName: 'Isabelle Kerjean',
      actorSide: 'staff',
      onBehalfOfHolderId: null,
      source: 'in_app',
      before: { status: 'submitted' },
      after: { status: 'in_review' },
      reason: null,
      occurredAt: '2026-11-12T08:00:00.000Z',
    },
    {
      id: '4d1e7a20-5b3c-4f6d-8e90-1a2b3c4d5e02',
      action: 'file.confirmed_by_holder',
      actorUserId: null,
      actorName: 'Jeanne Laborderie',
      actorSide: 'investor',
      onBehalfOfHolderId: null,
      source: 'in_app',
      before: { status: 'update_due' },
      after: { status: 'submitted' },
      reason: null,
      occurredAt: SENT,
    },
  ]
}
