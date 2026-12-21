import { describe, expect, it } from 'vitest'
import type { FundEvent } from './events'
import { eventRows, periodDays, retroRows, type Steering, statusRows, stuckHref } from './steering'

/** BO-12 « Pilotage » (D3 v162): what the page draws of `core`'s figures and the other reads. */
const steering = (statuses: Steering['statuses']): Steering => ({
  asOf: '2026-12-12T09:40:00Z',
  period: { from: '2026-12-01', to: '2026-12-12' },
  statuses,
  collection: { byFund: [], byChannel: [] },
  delays: [],
  signatureToUnits: null,
  stuck: [],
  requests: { perSubscription: null, reasons: [] },
  events: [],
  files: {
    upToDate: { count: 0, total: 0 },
    byReviewDate: { overdue: 0, within30Days: 0, within90Days: 0, later: 0 },
  },
  retrocessions: {
    period: null,
    due: { count: 0, amount: 0, oldestIssuedOn: null },
    held: { count: 0, amount: 0, oldestIssuedOn: null },
    paid: { count: 0, amount: 0, lastPaidOn: null },
    issued: { count: 0, amount: 0 },
  },
})

describe('BO-12: the period', () => {
  it('runs from its first day to today, in each of its four kinds', () => {
    expect(periodDays('mois', '2026-12-12')).toEqual({ from: '2026-12-01', to: '2026-12-12' })
    expect(periodDays('30j', '2026-03-01')).toEqual({ from: '2026-01-31', to: '2026-03-01' })
    expect(periodDays('trimestre', '2026-12-12')).toEqual({ from: '2026-10-01', to: '2026-12-12' })
    expect(periodDays('trimestre', '2026-03-31')).toEqual({ from: '2026-01-01', to: '2026-03-31' })
    expect(periodDays('annee', '2026-12-12')).toEqual({ from: '2026-01-01', to: '2026-12-12' })
  })
})

describe('BO-12: « Souscriptions par statut »', () => {
  it('draws every retail row even at zero, and the institutional rows D3 draws', () => {
    const rows = statusRows(
      steering([
        { status: 'under_review', channel: 'retail', count: 3, amount: 450_000 },
        { status: 'vehicle_selected', channel: 'institutional', count: 1, amount: 10_000_000 },
      ]),
      { fundId: '', channel: '' },
    )
    expect(rows.retail.map((r) => r.status)).toEqual([
      'awaiting_investor',
      'awaiting_adviser',
      'awaiting_signature',
      'under_review',
      'info_requested',
      'approved',
      'funded',
      'units_issued',
      'refused_or_cancelled',
    ])
    expect(rows.retail.find((r) => r.status === 'under_review')).toMatchObject({
      count: 3,
      amount: 450_000,
    })
    expect(rows.retail.find((r) => r.status === 'funded')?.count).toBe(0)
    // A status that holds orders shows in its place; one that holds none, undrawn, does not.
    expect(rows.institutional.map((r) => r.status)).toEqual([
      'invited',
      'vehicle_selected',
      'kyb_in_progress',
      'signed',
      'commitment_confirmed',
    ])
  })

  it('links each row to BO-20 with its filters, an ended row with the period too', () => {
    const rows = statusRows(steering([]), { fundId: 'f1', channel: 'advised' })
    const href = (status: string) => rows.retail.find((r) => r.status === status)?.href
    expect(href('under_review')).toBe('/souscriptions?statut=under_review&fonds=f1&canal=advised')
    expect(href('units_issued')).toBe(
      '/souscriptions?statut=units_issued&fonds=f1&canal=advised&du=2026-12-01&au=2026-12-12',
    )
    expect(href('refused_or_cancelled')).toBe(
      '/souscriptions?statut=rejected%2Ccancelled&fonds=f1&canal=advised&du=2026-12-01&au=2026-12-12',
    )
  })

  it('sends « Voir » of who an order waits on to BO-20 by who acts, oldest first', () => {
    // Every role the row groups, as `core` counts them.
    expect(stuckHref('client')).toBe(
      '/souscriptions?action=investor%2Clp_contact%2Clp_preparer%2Clp_signatory%2Cinitiator&tri=age',
    )
    expect(stuckHref('middle_office')).toBe('/souscriptions?action=middle_office&tri=age')
    expect(stuckHref('compliance')).toBe('/souscriptions?action=compliance&tri=age')
  })
})

describe('BO-12: « Rétrocessions »', () => {
  it("draws core's sums of due, on hold and paid, with the age of the oldest", () => {
    const r = retroRows(
      {
        period: { start: '2026-07-01', end: '2026-09-30' },
        due: { count: 1, amount: 1_000, oldestIssuedOn: '2026-10-05' },
        held: { count: 2, amount: 2_500, oldestIssuedOn: '2026-12-11' },
        paid: { count: 2, amount: 4_100, lastPaidOn: '2026-11-20' },
        issued: { count: 5, amount: 7_600 },
      },
      '2026-12-12',
    )
    expect(r.due).toEqual({ count: 1, amount: 1_000, days: 68 })
    expect(r.held).toEqual({ count: 2, amount: 2_500, days: 1 })
    expect(r.paid).toEqual({ count: 2, amount: 4_100, last: '2026-11-20' })
    expect(r.issued).toEqual({ count: 5, amount: 7_600 })
  })

  it('draws an unread block as empty', () => {
    expect(retroRows(null, '2026-12-12')).toEqual({
      due: { count: 0, amount: 0, days: null },
      held: { count: 0, amount: 0, days: null },
      paid: { count: 0, amount: 0, last: null },
      issued: { count: 0, amount: 0 },
    })
  })
})

const event = (over: Partial<FundEvent>): FundEvent =>
  ({
    id: 'e',
    kind: 'distribution',
    fund: { id: 'f1', name: 'Fonds', shortName: null },
    status: 'announced',
    dueDate: '2026-12-20',
    late: 0,
    ...over,
  }) as FundEvent

describe('BO-12: « Échéances »', () => {
  it('puts the late calls first, then what comes, soonest first, of the fund kept', () => {
    const r = eventRows(
      [
        event({ id: 'later', dueDate: '2027-01-15' }),
        event({ id: 'soon', dueDate: '2026-12-20', status: 'confirmed' }),
        event({ id: 'late', dueDate: '2026-11-30', late: 2 }),
        event({ id: 'cancelled', status: 'cancelled' }),
        event({ id: 'other', fund: { id: 'f2', name: 'Autre', shortName: null } }),
        // An assembly moves no money: not an « Échéance » of BO-12.
        event({ id: 'assembly', kind: 'assembly' }),
      ],
      'f1',
    )
    expect(r.late.map((e) => e.id)).toEqual(['late'])
    expect(r.coming.map((e) => e.id)).toEqual(['soon', 'later'])
  })
})
