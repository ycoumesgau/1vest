/**
 * BO-85 « Attributions » for the accessibility test (#575): what the stand-in of `core` answers
 * for the page (one transfer and one ended agreement to attribute, a change on instruction, a
 * transfer given to a firm, the holdings and firms the dialog offers) and for a holding's
 * history, so that the page, its two dialogs and « Sans cabinet » are audited drawn. People and
 * ids of the audit, on the fund of `accessibility-backoffice.mjs`; the shapes are the domain
 * API's (`apps/backoffice/src/lib/attributions.ts`). The query is not read: every holding gets
 * the same history.
 */
const CLASS = {
  shareClassId: '1d0f69f3-89f9-41f6-a43f-5ed6931fb23a',
  fundName: 'Fonds d’audit Croissance',
  fundShortName: 'FAC',
  classCode: 'A',
  unitDecimals: 4,
}
const HOLDER_A = '845c9315-e0c9-4e43-a084-9874f07ab426'
const HOLDER_B = '6b1f0d2e-4a3c-4e8b-9d7f-2c5a1e3b4f60'
const HOLDER_C = '2a8c4e6f-1b3d-4f5a-8c7e-9d0b1a2c3e40'
const HOLDER_D = '5e7a9c1b-2d4f-4a6c-8e0b-3f5d7a9c1e62'
const FIRM_A = { id: 'c3e5a7b9-0000-4000-8000-000000000003', name: 'Cabinet de l’audit' }
const FIRM_B = { id: 'd4f6b8c0-0000-4000-8000-000000000004', name: 'Ardéval Patrimoine' }
const FIRM_C = { id: 'e5a7c9d1-0000-4000-8000-000000000005', name: 'Cabinet Ostral' }

/** The transfer to attribute, opened by `?attribuer=`. */
export const ATTRIBUTION_TRANSFER = 't.7c1e5a90-3b2d-4f6e-8a1c-5d9e0f2b3a71'
/** The ended agreement's holding, opened by `?sans=`. */
export const ATTRIBUTION_ENDED = `c.${HOLDER_B}.${CLASS.shareClassId}.${FIRM_C.id}`

export const ATTRIBUTION_READS = {
  attributions: {
    asOf: '2026-11-12',
    earliestOn: '2026-10-01',
    toAttribute: [
      {
        kind: 'transfer',
        holderId: HOLDER_C,
        holderName: 'Lison Audit',
        class: CLASS,
        unitsScaled: 1_500_000,
        since: '2026-09-22',
        operationId: ATTRIBUTION_TRANSFER.slice(2),
        firm: null,
        from: { kind: 'donation', name: 'Gaston Audit', civility: 'M.', firm: FIRM_C },
      },
      {
        kind: 'agreement_ended',
        holderId: HOLDER_B,
        holderName: 'Marin Audit',
        class: CLASS,
        unitsScaled: 825_000,
        since: '2026-07-01',
        operationId: null,
        firm: { ...FIRM_C, endedOn: '2026-06-30' },
      },
    ],
    changes: [
      {
        holderId: HOLDER_A,
        holderName: 'Romane Audit',
        class: CLASS,
        firm: FIRM_B,
        before: FIRM_A,
        origin: 'change',
        effectiveOn: '2026-10-15',
        by: 'Camille Rochebrune',
        byUserId: 'a7c0a1e2-0000-4000-8000-000000000001',
        documentId: '0b9d7f5e-3c1a-4e2b-8d6f-7a5c3e1b9d02',
        instructionOn: '2026-10-08',
      },
      {
        holderId: HOLDER_D,
        holderName: 'Noé Audit',
        class: CLASS,
        firm: FIRM_A,
        before: null,
        origin: 'transfer',
        effectiveOn: '2026-10-01',
        by: 'Camille Rochebrune',
        byUserId: 'a7c0a1e2-0000-4000-8000-000000000001',
        documentId: null,
        instructionOn: null,
      },
    ],
    holdings: [
      {
        holderId: HOLDER_A,
        holderName: 'Romane Audit',
        class: CLASS,
        firm: FIRM_B,
        unitsScaled: 3_154_120,
        since: '2026-10-15',
      },
    ],
    firms: [FIRM_A, FIRM_B].map((f) => ({
      ...f,
      classes: [{ shareClassId: CLASS.shareClassId, startsOn: '2024-01-01', endsOn: null }],
    })),
  },
  'attributions/history': {
    holderId: HOLDER_A,
    holderName: 'Romane Audit',
    class: CLASS,
    rows: [
      {
        firm: FIRM_A,
        startsOn: '2025-03-12',
        endsOn: '2026-10-14',
        reason: 'subscription',
        instructionOn: null,
        note: null,
        by: null,
      },
      {
        firm: FIRM_B,
        startsOn: '2026-10-15',
        endsOn: null,
        reason: 'adviser_change',
        instructionOn: '2026-10-08',
        note: 'La cliente a rejoint le cabinet.',
        by: 'Agent Audit',
      },
    ],
    withoutFirm: null,
    split: {
      year: 2026,
      q: 4,
      firms: [
        { ...FIRM_A, days: 14 },
        { ...FIRM_B, days: 78 },
      ],
    },
  },
}
