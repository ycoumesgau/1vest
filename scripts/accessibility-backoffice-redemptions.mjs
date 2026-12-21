/**
 * BO-83 « Rachats » for the accessibility test (#439, step 2): what the stand-in of `core`
 * answers for the evergreen fund's requests (one of each state the list draws, on a first page
 * of two, oldest first as `core` sorts them) and its next centralisation with no cap yet and a
 * request by amount, so that the list, its pager, the run's step 2 with its note on amounts and
 * « Activer le plafond » are audited drawn. People and ids of the audit, on the fund of `accessibility-backoffice.mjs`;
 * the shapes are the domain API's (`packages/portal/src/redemptions/server.ts`). The query is
 * not read: every filter and day gets the same answer.
 */
const FUND_ID = '9d675f72-3fec-49c4-a04c-f4195305cee5'
const CLASS_ID = '1d0f69f3-89f9-41f6-a43f-5ed6931fb23a'
const HOLDER_A = '845c9315-e0c9-4e43-a084-9874f07ab426'
const HOLDER_B = '6b1f0d2e-4a3c-4e8b-9d7f-2c5a1e3b4f60'
const ADVISER = {
  userId: 'b2d4f6a8-0000-4000-8000-000000000002',
  name: 'Romane Delaunay',
  firmId: 'c3e5a7b9-0000-4000-8000-000000000003',
  firmName: 'Cabinet de l’audit',
}

const request = (id, over) => ({
  id,
  holderId: HOLDER_A,
  shareClassId: CLASS_ID,
  reference: `RACH-2026-0090${id.slice(-1)}`,
  status: 'requested',
  kind: 'units',
  allUnits: false,
  unitsScaled: 120_000,
  amount: null,
  unitDecimals: 3,
  requestedAt: '2026-10-14T09:00:00.000Z',
  confirmedAt: '2026-10-15T10:00:00.000Z',
  cancelledAt: null,
  cutOffDate: '2026-11-30',
  servedScaled: null,
  paidAmount: null,
  holderName: 'Lison Audit',
  preparedBy: ADVISER,
  estimated: 1_902_120,
  adviserFirmId: ADVISER.firmId,
  centralisedAt: null,
  executedAt: null,
  paymentBy: null,
  paidAt: null,
  navDate: null,
  navExample: false,
  ...over,
})

const ITEMS = [
  request('a1e2c3d4-0000-4000-8000-0000000000a1', {}),
  request('a1e2c3d4-0000-4000-8000-0000000000a2', {
    holderId: HOLDER_B,
    holderName: 'Gaspard Audit',
    allUnits: true,
    unitsScaled: 315_412,
    estimated: 4_999_596,
    preparedBy: null,
    adviserFirmId: null,
    requestedAt: '2026-10-21T09:00:00.000Z',
    confirmedAt: '2026-10-21T09:00:00.000Z',
  }),
  request('a1e2c3d4-0000-4000-8000-0000000000a3', {
    kind: 'amount',
    unitsScaled: null,
    amount: 500_000,
    estimated: 500_000,
    preparedBy: null,
    adviserFirmId: null,
    cutOffDate: '2026-12-31',
  }),
  request('a1e2c3d4-0000-4000-8000-0000000000a4', {
    status: 'awaiting_confirmation',
    unitsScaled: 63_500,
    estimated: 1_006_539,
    confirmedAt: null,
    cutOffDate: null,
    requestedAt: '2026-11-16T09:00:00.000Z',
  }),
  request('a1e2c3d4-0000-4000-8000-0000000000a5', {
    status: 'cancelled',
    unitsScaled: 50_000,
    estimated: 792_550,
    cancelledAt: '2026-11-09T09:00:00.000Z',
  }),
]

// D3 v161 16: a request centralised and one executed, with their run's dates; list lines only.
const LISTED = [
  ...ITEMS,
  request('a1e2c3d4-0000-4000-8000-0000000000a6', {
    status: 'centralised',
    cutOffDate: '2026-10-30',
    servedScaled: 120_000,
    centralisedAt: '2026-10-30T16:12:00.000Z',
  }),
  request('a1e2c3d4-0000-4000-8000-0000000000a7', {
    status: 'executed',
    cutOffDate: '2026-10-30',
    servedScaled: 120_000,
    paidAmount: 1_902_120,
    centralisedAt: '2026-10-30T16:12:00.000Z',
    executedAt: '2026-11-06T09:00:00.000Z',
    paymentBy: '2026-12-06',
    paidAt: '2026-11-20T09:30:00.000Z',
    navDate: '2026-11-06',
    navExample: true,
  }),
  // Executed, its payment not sent yet: « À payer au plus tard le … ».
  request('a1e2c3d4-0000-4000-8000-0000000000a8', {
    status: 'executed',
    holderId: HOLDER_B,
    holderName: 'Gaspard Audit',
    preparedBy: null,
    adviserFirmId: null,
    cutOffDate: '2026-10-30',
    servedScaled: 60_000,
    paidAmount: 951_060,
    centralisedAt: '2026-10-30T16:12:00.000Z',
    executedAt: '2026-11-06T09:00:00.000Z',
    paymentBy: '2026-12-06',
    navDate: '2026-11-06',
    navExample: true,
  }),
  // Not executed: « 0,00 € » (D3 v161 16).
  request('a1e2c3d4-0000-4000-8000-0000000000a9', {
    status: 'not_executed',
    cutOffDate: '2026-10-30',
    servedScaled: 0,
    paidAmount: 0,
    centralisedAt: '2026-10-30T16:12:00.000Z',
    executedAt: '2026-11-06T09:00:00.000Z',
    navDate: '2026-11-06',
    navExample: true,
  }),
].sort((a, b) => a.requestedAt.localeCompare(b.requestedAt) || a.id.localeCompare(b.id))

// Two requests in units and one by amount (D3 v161 15: « À l'exécution », its note).
const LINES = [ITEMS[0], ITEMS[1], { ...ITEMS[2], cutOffDate: '2026-11-30' }].map((r, i) => ({
  request: r,
  unitDecimals: 3,
  rounding: 'down',
  estimated: r.estimated,
  servedScaled: r.kind === 'amount' ? 0 : r.unitsScaled,
  amount: null,
  holderName: r.holderName,
  preparedBy: r.preparedBy,
  heldScaled: [200_000, 315_412, 150_000][i],
  remainingScaled: [80_000, 0, 150_000][i],
  outcome: 'executed',
}))

const PREVIEW = {
  fundId: FUND_ID,
  centralisationDate: '2026-11-30',
  period: { from: '2026-10-01', to: '2026-10-31' },
  opensAt: '2026-11-30T16:00:00.000Z',
  run: {
    id: 'f0e1d2c3-0000-4000-8000-0000000000f1',
    fundId: FUND_ID,
    centralisationDate: '2026-11-30',
    status: 'preparing',
    capRatioBp: null,
    capReason: null,
    capSetAt: null,
    centralisedBy: null,
    centralisedAt: null,
    navDate: null,
    executedAt: null,
    executedBy: null,
  },
  lines: LINES,
  unitsAsked: 435_412,
  estimated: 7_401_716,
  nav: { date: '2026-11-13', value: '158.510000' },
  netAssets: { amount: 372_266_200_000, asOf: '2026-06-30' },
  capBp: 500,
  capAmount: 18_613_310_000,
  executedThisQuarter: 0,
  ratioBp: 7415,
  capSetByName: null,
  executedByName: null,
  // Not a guided journey's day (D3 v206): the fund's calendar.
  journeysOnly: false,
  early: false,
  execution: null,
  executesAt: '2026-12-04',
}

export const REDEMPTION_READS = {
  [`funds/${FUND_ID}/redemptions`]: {
    next: PREVIEW,
    // More than one page (D3 v161 17), so that the pager is audited drawn.
    counts: { all: 57, awaiting: 1, to_centralise: 3, centralised: 1, done: 52 },
    items: LISTED,
    page: { current: 1, pages: 2, total: 57, size: 50 },
    runs: [
      {
        id: 'f0e1d2c3-0000-4000-8000-0000000000f0',
        centralisationDate: '2026-10-30',
        status: 'executed',
        capRatioBp: null,
        centralisedBy: 'Inès Audit',
        centralisedAt: '2026-10-30T16:12:00.000Z',
        executedAt: '2026-11-06T09:00:00.000Z',
        navDate: '2026-11-06',
        requests: 2,
        paid: 2_500_000,
        early: false,
        demoNav: null,
      },
    ],
    // No day whose requests are all a guided journey's (D3 v206 `BO-83-parcours-etats`, state 1).
    journeys: [],
  },
  'redemption-runs': PREVIEW,
}

/** The audit's fund takes redemptions (VCE 3's rules: monthly, a cap of 5 %). */
export const REDEMPTION_LIQUIDITY = { redemption: 'monthly', capBp: 500, from: null }
