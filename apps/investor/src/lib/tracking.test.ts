import { describe, expect, it, vi } from 'vitest'

vi.mock('@1vest/portal/server', () => ({ locale: async () => 'fr' }))
const { trackingOf } = await import('./tracking')

import type { Subscription, TimelineLine } from './core'

const order = (over: Partial<Subscription>) =>
  ({
    channel: 'advised',
    status: 'awaiting_signature',
    signedAt: null,
    actions: ['sign', 'ask_change', 'cancel'],
    rejectionReasonShared: null,
    ...over,
  }) as Subscription
const line = (over: Partial<TimelineLine>) =>
  ({
    id: 'l',
    action: 'subscription.cancelled',
    actorUserId: 'me',
    onBehalfOfHolderId: null,
    before: null,
    after: null,
    reason: null,
    occurredAt: '2026-11-25T10:00:00Z',
    ...over,
  }) as TimelineLine

describe('INV-34 what the tracking shows', () => {
  it('offers to cancel an advised order to sign, where core opens it', () => {
    expect(trackingOf(order({}), [], 'me')).toMatchObject({ ready: true, canCancel: true })
    expect(trackingOf(order({ actions: ['sign'] }), [], 'me').canCancel).toBe(false)
    // Every state before the signature has the card, where core opens it (D1 v178).
    expect(trackingOf(order({ channel: 'direct' }), [], 'me')).toMatchObject({
      ready: false,
      resume: true,
      canCancel: true,
    })
    expect(trackingOf(order({ status: 'awaiting_investor' }), [], 'me')).toMatchObject({
      ready: true,
      canCancel: true,
    })
    expect(trackingOf(order({ status: 'awaiting_adviser' }), [], 'me')).toMatchObject({
      ready: false,
      checking: true,
      canCancel: true,
    })
    // Signed: the card of a signed order, never this one.
    expect(
      trackingOf(order({ status: 'under_review', actions: ['cancel'] }), [], 'me').canCancel,
    ).toBe(false)
  })

  it('reads her own draft, advised too, as one to resume, never one to sign (D1 v236)', () => {
    expect(trackingOf(order({ status: 'draft' }), [], 'me')).toMatchObject({
      ready: false,
      checking: false,
      resume: true,
    })
    expect(trackingOf(order({ status: 'draft', channel: 'direct' }), [], 'me').resume).toBe(true)
  })

  it('reads the client’s own cancellation, before the signature, with the reason core keeps', () => {
    const cancelled = order({
      status: 'cancelled',
      actions: [],
      rejectionReasonShared: 'Plus tard.',
    })
    const mine = trackingOf(cancelled, [line({})], 'me')
    expect(mine.cancelledByYou?.id).toBe('l')
    expect(mine.cancelReason).toBe('Plus tard.')
    expect(trackingOf(cancelled, [line({ actorUserId: 'adviser' })], 'me').cancelledByYou).toBe(
      null,
    )
    // Written on the client's behalf: someone else's, with the reason they gave.
    const behalf = trackingOf(cancelled, [line({ onBehalfOfHolderId: 'h1' })], 'me')
    expect([behalf.cancelledByYou, behalf.cancelledByOther?.id, behalf.cancelReason]).toEqual([
      null,
      'l',
      'Plus tard.',
    ])
    const signed = order({ ...cancelled, signedAt: '2026-11-20T10:00:00Z' })
    expect(trackingOf(signed, [line({})], 'me').cancelledByYou).toBe(null)
    expect(
      trackingOf(cancelled, [line({ action: 'subscription.withdrawn' })], 'me').cancelledByYou,
    ).toBe(null)
  })

  it('tells the adviser of the order from our team when someone else cancelled (D1 v178)', () => {
    const cancelled = order({
      status: 'cancelled',
      actions: [],
      adviserUserId: 'u-adviser',
      rejectionReasonShared: 'Ordre saisi en double.',
    })
    const adviser = trackingOf(cancelled, [line({ actorUserId: 'u-adviser' })], 'me')
    expect([adviser.cancelledBy, adviser.cancelReason]).toEqual([
      'adviser',
      'Ordre saisi en double.',
    ])
    expect(trackingOf(cancelled, [line({ actorUserId: 'u-staff' })], 'me').cancelledBy).toBe(
      'onevest',
    )
    expect(trackingOf(cancelled, [line({ actorUserId: null })], 'me').cancelledBy).toBe('onevest')
    expect(trackingOf(cancelled, [line({})], 'me').cancelledBy).toBe(null)
    // The client not known, nothing is said of who: no « par 1vest » for their own act.
    const unknown = trackingOf(cancelled, [line({ actorUserId: 'u-staff' })], null)
    expect([unknown.cancelledBy, unknown.cancelledByOther, unknown.cancelledByYou]).toEqual([
      null,
      null,
      null,
    ])
    expect(trackingOf(cancelled, [line({ actorUserId: 'u-adviser' })], null).cancelledBy).toBe(
      'adviser',
    )
  })
})
