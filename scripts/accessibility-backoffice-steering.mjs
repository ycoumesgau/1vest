/**
 * BO-12 « Pilotage » for the accessibility test (#576): what the stand-in of `core` answers for
 * `GET steering`, figures of every block, so the audit sees the page full. Its shape is the
 * domain API's (`apps/backoffice/src/lib/steering.ts`); the query is not read.
 */
const FUND = { fundId: '9d675f72-3fec-49c4-a04c-f4195305cee5', name: '1vest Capital Europe 3' }

export const STEERING_READS = {
  steering: {
    asOf: '2026-12-12T09:40:00.000Z',
    period: { from: '2026-12-01', to: '2026-12-12' },
    statuses: [
      { status: 'awaiting_investor', channel: 'retail', count: 4, amount: 62000000 },
      { status: 'under_review', channel: 'retail', count: 3, amount: 45000000 },
      { status: 'units_issued', channel: 'retail', count: 6, amount: 131000000 },
      { status: 'refused_or_cancelled', channel: 'retail', count: 1, amount: 5000000 },
      { status: 'kyb_in_progress', channel: 'institutional', count: 1, amount: 1000000000 },
    ],
    collection: {
      byFund: [
        { ...FUND, amount: 61000000 },
        { fundId: 'b4b8f2a1-3c55-4d1e-9f0a-2a7d1c9e6b01', name: '1vest Founders Club 3', amount: 42000000 },
        { fundId: 'c5c9a3b2-4d66-4e2f-8a1b-3b8e2d0f7c12', name: '1vest Momentum Europe 2026', amount: 18000000 },
        { fundId: 'd6d0b4c3-5e77-4f30-9b2c-4c9f3e1a8d23', name: '1vest Private Equity Infrastructure Core', amount: 10000000 },
      ],
      byChannel: [
        { channel: 'advised', amount: 101000000 },
        { channel: 'direct', amount: 30000000 },
        { channel: 'institutional', amount: 0 },
      ],
    },
    delays: [
      { status: 'awaiting_investor', days: 3, orders: 6 },
      { status: 'awaiting_adviser', days: 1, orders: 4 },
      { status: 'awaiting_signature', days: 2, orders: 5 },
      { status: 'under_review', days: 1.5, orders: 6 },
      { status: 'funded', days: 3, orders: 3 },
    ],
    signatureToUnits: { days: 9, orders: 6 },
    stuck: [
      { owner: 'adviser', count: 1, oldestDays: 8 },
      { owner: 'middle_office', count: 2, oldestDays: 5 },
    ],
    requests: {
      perSubscription: 0.6,
      reasons: [
        { code: 'too_old', count: 7 },
        { code: 'illegible', count: 5 },
        { code: 'declaration_mismatch', count: 3 },
        { code: 'incomplete', count: 2 },
      ],
    },
  },
}
