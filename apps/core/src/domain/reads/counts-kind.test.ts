import { describe, expect, it } from 'vitest'
import { subscriptionKind } from './counts'

describe('the kind an order counts as (D1 v282, #1270)', () => {
  it('is « à compléter » for an investor’s direct order not yet sent', () => {
    expect(subscriptionKind('investor', 'direct', 'draft')).toBe('subscription.to_complete')
    expect(subscriptionKind('investor', 'direct', 'awaiting_investor')).toBe(
      'subscription.to_complete',
    )
  })
  it('keeps its status for an advised order, for another audience, or past her part', () => {
    expect(subscriptionKind('investor', 'advised', 'awaiting_investor')).toBe(
      'subscription.awaiting_investor',
    )
    expect(subscriptionKind('partner', 'direct', 'draft')).toBe('subscription.draft')
    expect(subscriptionKind('investor', 'direct', 'awaiting_signature')).toBe(
      'subscription.awaiting_signature',
    )
  })
})
