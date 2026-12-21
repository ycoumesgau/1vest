import { describe, expect, it } from 'vitest'
import {
  acceptanceOf,
  amountByOnevest,
  amountConfirmation,
  amountViewOf,
  kidAsked,
  leftOf,
  openingsOf,
} from './commitment'
import type { TimelineLine } from './core'

// INV-67 (D1 v248 `Engagement`): who accepted a group, whether 1vest set the amount, whether
// the KID is asked, and what the foot counts, from `core`'s order and history.

const line = (over: Partial<TimelineLine>): TimelineLine => ({
  id: 'l',
  action: 'subscription.declarations_accepted',
  actorUserId: 'u-paul',
  actorName: 'Paul Estève',
  actorSide: 'investor',
  onBehalfOfHolderId: null,
  source: 'web',
  before: null,
  after: { groups: ['risks'], version: '2026-12' },
  reason: null,
  occurredAt: '2026-12-02T10:05:00.000Z',
  ...over,
})
const accepted = (over: Record<string, string> = {}) => ({
  declarationsAccepted: [
    {
      key: 'risks',
      acceptedAt: '2026-12-02T10:05:00.000Z',
      version: '2026-12',
      userId: 'u-paul',
      ...over,
    },
  ],
})

describe('INV-67, who accepted a group', () => {
  it('names the author of the acceptance, by its own line of the history', () => {
    expect(acceptanceOf(accepted(), [line({})], 'risks')).toEqual({
      at: '2026-12-02T10:05:00.000Z',
      name: 'Paul Estève',
    })
  })

  it('names nobody from a line of another person, another group or another time', () => {
    for (const other of [
      line({ actorUserId: 'u-aurelie', actorName: 'Aurélie Montclar' }),
      line({ after: { groups: ['tax'] } }),
      line({ occurredAt: '2026-12-02T10:06:00.000Z' }),
      line({ action: 'subscription.fund_document_opened' }),
    ])
      expect(acceptanceOf(accepted(), [other], 'risks')?.name).toBeNull()
  })

  it('counts only an acceptance of the current texts', () => {
    expect(acceptanceOf(accepted({ version: '2026-11' }), [line({})], 'risks')).toBeNull()
    expect(acceptanceOf(accepted(), [line({})], 'tax')).toBeNull()
    expect(acceptanceOf({ declarationsAccepted: null }, [], 'risks')).toBeNull()
  })
})

describe('INV-67, « Indiqué par 1vest » under the amount', () => {
  const set = (side: TimelineLine['actorSide']) =>
    line({ action: 'subscription.amount_set', actorSide: side, after: { amount: 1 } })

  it('marks an amount 1vest set, with the order or later', () => {
    expect(amountByOnevest({ amount: 500_000_000 }, [])).toBe(true)
    expect(amountByOnevest({ amount: 500_000_000 }, [set('investor'), set('staff')])).toBe(true)
  })

  it('leaves unmarked an amount the LP team set last, or none', () => {
    expect(amountByOnevest({ amount: 500_000_000 }, [set('staff'), set('investor')])).toBe(false)
    expect(amountByOnevest({ amount: null }, [])).toBe(false)
  })

  it('reads the team’s confirmation of 1vest’s amount from the last amount line', () => {
    const confirmed = line({
      action: 'subscription.amount_confirmed',
      after: { amount: 1 },
      occurredAt: '2026-12-01T10:00:00.000Z',
    })
    expect(amountConfirmation([set('staff'), confirmed])).toEqual({
      name: 'Paul Estève',
      at: '2026-12-01T10:00:00.000Z',
    })
    expect(amountConfirmation([confirmed, set('staff')])).toBeNull()
    expect(amountConfirmation([set('staff')])).toBeNull()
    expect(amountConfirmation([{ ...confirmed, actorName: null }])?.name).toBeNull()
    // Unticked since (#721 point 26): no longer confirmed.
    expect(
      amountConfirmation([confirmed, line({ action: 'subscription.amount_unconfirmed' })]),
    ).toBeNull()
  })

  it('places the amount against 1vest’s (#721 point 26)', () => {
    const confirmed = line({
      action: 'subscription.amount_confirmed',
      occurredAt: '2026-12-01T10:00:00.000Z',
    })
    const changed = line({
      action: 'subscription.amount_set',
      actorSide: 'investor',
      occurredAt: '2026-12-02T10:00:00.000Z',
    })
    expect(amountViewOf(null, 500_000_000, [])).toEqual({ kind: 'none' })
    expect(amountViewOf(500_000_000, null, [])).toEqual({ kind: 'none' })
    expect(amountViewOf(500_000_000, 500_000_000, [])).toEqual({ kind: 'to_confirm' })
    expect(amountViewOf(500_000_000, 500_000_000, [confirmed])).toEqual({
      kind: 'confirmed',
      name: 'Paul Estève',
      at: '2026-12-01T10:00:00.000Z',
    })
    expect(amountViewOf(400_000_000, 500_000_000, [confirmed, changed])).toEqual({
      kind: 'changed',
      name: 'Paul Estève',
      at: '2026-12-02T10:00:00.000Z',
      instead: 500_000_000,
    })
    // Back to 1vest's amount: to confirm again.
    expect(amountViewOf(500_000_000, 500_000_000, [confirmed, changed, changed])).toEqual({
      kind: 'to_confirm',
    })
  })
})

describe('INV-67, the documents asked', () => {
  it('asks the KID while it is missing, and shows it once opened', () => {
    expect(kidAsked(['opened:kid'], {})).toBe(true)
    expect(kidAsked([], { kid: { version: 'v', at: 'a', userId: 'u' } })).toBe(true)
    expect(kidAsked(['opened:regulation'], {})).toBe(false)
  })

  it('reads the openings `core` keeps, ignoring a malformed one', () => {
    const opened = openingsOf({
      answers: {
        fundDocumentsOpened: {
          regulation: { version: '2026-01-15', at: '2026-12-02T09:51:00Z', userId: 'u-paul' },
          kid: { version: 3 },
        },
      },
    })
    expect(Object.keys(opened)).toEqual(['regulation'])
    expect(openingsOf({ answers: { fundDocumentsOpened: [] } })).toEqual({})
  })
})

describe('INV-67, what the foot counts', () => {
  it('counts documents and groups, the first point first', () => {
    expect(
      leftOf(['opened:kid', 'declaration:documents', 'declaration:investor_category']),
    ).toEqual({
      shareClass: false,
      amount: false,
      confirm: false,
      docs: 1,
      groups: 2,
      first: 'h-fdocs',
    })
    // 1vest's amount to confirm comes first (#721 point 26).
    expect(leftOf(['amount_confirmation', 'opened:kid'])).toMatchObject({
      confirm: true,
      first: 'inv-commitment-amount',
    })
    expect(leftOf(['share_class', 'amount']).shareClass).toBe(true)
    expect(leftOf(['share_class', 'amount', 'declaration:tax']).first).toBe('decl-tax')
    expect(leftOf(['amount', 'declaration:tax'])).toMatchObject({
      amount: true,
      first: 'inv-commitment-amount',
    })
    expect(leftOf(['declaration:tax']).first).toBe('decl-tax')
    expect(leftOf([]).first).toBeNull()
  })
})
