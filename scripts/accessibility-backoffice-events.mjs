/**
 * BO-82 « Échéances » for the accessibility test (#439, under #479): what the stand-in of `core`
 * answers for the fund events, one of them confirmed, the audience of an announcement, and
 * BO-80's payments to send (a distribution's to send, a surplus refunded).
 * People and ids of the audit, on the fund of `accessibility-backoffice.mjs`; the shapes are the
 * domain API's (`apps/backoffice/src/lib/events.ts`). The query is not read: both sides of the
 * list get the same events.
 */
const FUND = {
  id: '9d675f72-3fec-49c4-a04c-f4195305cee5',
  name: '1vest Capital Europe 3',
  shortName: 'VCE 3',
}
const CLASS = { id: '1d0f69f3-89f9-41f6-a43f-5ed6931fb23a', code: 'A' }
const STAFF = { id: 'a7c0a1e2-0000-4000-8000-000000000001', name: 'Camille Rochebrune' }
export const EVENT_ID = '5c2e8a41-7d3b-4f96-a1e0-8b4d2c6f9e17'

const summary = {
  id: EVENT_ID,
  fund: FUND,
  shareClass: CLASS,
  kind: 'distribution',
  status: 'confirmed',
  announcedOn: '2026-11-20',
  dueDate: '2026-12-15',
  amount: { basis: 'per_unit', perUnit: '50' },
  example: true,
  holders: 2,
  total: 1_250_000,
  currency: 'EUR',
  open: 2,
  late: 0,
  cancelReason: null,
  concerned: 2,
  payments: 2,
  settled: 0,
  createdBy: STAFF,
  cancelledAt: null,
}
const line = (n, holder, units, amount, adviser) => ({
  id: `6a1f0c3e-2b4d-4e8f-9a70-${String(n).padStart(12, '0')}`,
  holder,
  shareClass: { ...CLASS, unitDecimals: 3 },
  origin: adviser ? 'advised' : 'direct',
  unitsScaled: units,
  commitmentId: null,
  commitmentAmount: null,
  amount,
  currency: 'EUR',
  payment: {
    id: `7b2a1d4f-3c5e-4f90-8b81-${String(n).padStart(12, '0')}`,
    direction: 'outgoing',
    status: 'expected',
    reference: `DIST-AUDIT-${n}`,
    late: false,
    method: 'transfer',
    settledAt: null,
  },
  noticeId: null,
  adviser: adviser?.adviser ?? null,
  firm: adviser?.firm ?? null,
  group: null,
})

export const EVENT_READS = {
  'fund-events': {
    items: [
      summary,
      {
        ...summary,
        id: '8d3b9f52-4e1a-4c07-b2f8-9c5e3d7a0f28',
        kind: 'assembly',
        status: 'announced',
        dueDate: '2026-12-18',
        amount: null,
        holders: null,
        total: null,
        open: 0,
        payments: 0,
        shareClass: null,
      },
    ],
    next: null,
  },
  [`fund-events/${EVENT_ID}`]: {
    ...summary,
    notice: {
      id: '0e4c7b63-5f2a-4d18-a3c9-1b6e8f2d4a39',
      title: 'Avis de distribution du 15/12/2026',
      mimeType: 'application/pdf',
      sizeBytes: 184_320,
      uploadedAt: '2026-11-25T10:00:00.000Z',
      uploadedBy: STAFF,
    },
    announcedAmount: null,
    confirmedAt: '2026-11-25T10:00:00.000Z',
    confirmedBy: STAFF,
    closedAt: null,
    cancelledBy: null,
    noticesFiled: 2,
    entitlements: [
      line(1, { id: 'b1d4e7a0-1c3f-4a6b-9d2e-5f8a0b3c6d91', name: 'Camille Vasseur' }, 100_000, 500_000, {
        adviser: { id: 'c2e5f8b1-2d4a-4b7c-8e3f-6a9b1c4d7e02', name: 'Nadia Ferrand' },
        firm: { id: 'd3f6a9c2-3e5b-4c8d-9f4a-7b0c2d5e8f13', name: 'Cabinet Audit Patrimoine' },
      }),
      line(2, { id: 'e4a7b0d3-4f6c-4d9e-8a5b-8c1d3e6f9a24', name: 'Florent Aubry' }, 150_000, 750_000),
    ],
    convoked: [],
  },
  'fund-events/audience': { holders: 2, advisers: 1, firms: 1 },
  'payments/outgoing': {
    items: [
      {
        id: '7b2a1d4f-3c5e-4f90-8b81-000000000001',
        reference: 'DIST-AUDIT-1',
        object: 'distribution',
        status: 'expected',
        amount: 500_000,
        currency: 'EUR',
        dueDate: '2026-12-15',
        sentAt: null,
        sentBy: null,
        holder: { id: 'b1d4e7a0-1c3f-4a6b-9d2e-5f8a0b3c6d91', name: 'Camille Vasseur' },
        event: { id: EVENT_ID, kind: 'distribution', dueDate: '2026-12-15', example: true },
        fund: FUND,
        shareClass: CLASS,
        subscription: null,
        firm: null,
        statement: null,
      },
      {
        id: '9c4b2e6a-5d7f-4a01-9c92-000000000003',
        reference: 'DEMO-SUB-AUDIT-R1',
        object: 'refund',
        status: 'sent',
        amount: 50_000,
        currency: 'EUR',
        dueDate: '2026-11-28',
        sentAt: '2026-11-28T10:00:00.000Z',
        sentBy: STAFF,
        holder: { id: 'e4a7b0d3-4f6c-4d9e-8a5b-8c1d3e6f9a24', name: 'Florent Aubry' },
        event: null,
        fund: null,
        shareClass: null,
        subscription: { id: '95c2a137-6332-4490-a0bd-0c249932a021', reference: 'SUB-AUDIT-0001' },
        firm: null,
        statement: null,
      },
    ],
    next: null,
  },
}
