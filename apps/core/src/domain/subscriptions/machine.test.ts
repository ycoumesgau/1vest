import { describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import {
  type Channel,
  cancelRefusal,
  gatesFor,
  INSTITUTIONAL_PATH,
  OWNER,
  RETAIL_PATH,
  type Status,
  type SubscriptionAction,
  TERMINAL,
  TRANSITIONS,
} from './machine'

/**
 * The status machine against foundations 6 and 7, written again by hand: every pair of status
 * and action, per channel, is either in this table or refused. A change to the machine changes
 * this table on purpose, in the same commit.
 */
const RETAIL: Channel[] = ['direct', 'advised']
const ALL: Channel[] = ['direct', 'advised', 'institutional']
const EXPECTED: Record<SubscriptionAction, { from: Status[]; channels: Channel[] }> = {
  send_to_client: { from: ['draft'], channels: RETAIL },
  complete: { from: ['draft', 'awaiting_investor'], channels: RETAIL },
  attest: { from: ['draft', 'awaiting_investor', 'awaiting_adviser'], channels: ['advised'] },
  send_back: { from: ['awaiting_adviser'], channels: ['advised'] },
  ask_change: { from: ['awaiting_signature'], channels: ['advised'] },
  send_for_confirmation: { from: ['awaiting_investor'], channels: ['advised'] },
  file_paper_form: { from: ['awaiting_signature'], channels: ['advised'] },
  sign: { from: ['awaiting_signature'], channels: RETAIL },
  check: { from: ['under_review'], channels: RETAIL },
  invite: { from: ['initiated'], channels: ['institutional'] },
  select_vehicle: { from: ['invited'], channels: ['institutional'] },
  start_kyb: { from: ['vehicle_selected'], channels: ['institutional'] },
  sign_institutional: { from: ['compliance_approved'], channels: ['institutional'] },
  confirm_commitment: { from: ['signed'], channels: ['institutional'] },
  request_info: {
    from: ['under_review', 'info_requested', 'kyb_in_progress', 'awaiting_signature'],
    channels: ALL,
  },
  // From `funded` (#153) and `awaiting_signature` (a paper form held, #1009) only once the
  // holder's file is refused, which the service checks.
  reject: {
    from: [
      'under_review',
      'awaiting_signature',
      'info_requested',
      'funded',
      'kyb_in_progress',
      'compliance_approved',
      'signed',
    ],
    channels: ALL,
  },
  // Up to the funds for retail (the middle office after the signature), up to the signature
  // for the institutional order.
  cancel: {
    from: [
      'draft',
      'awaiting_investor',
      'awaiting_adviser',
      'awaiting_signature',
      'under_review',
      'info_requested',
      'approved',
      // Only within an ELTIF's withdrawal period, which the service checks (6.1).
      'funded',
      'initiated',
      'invited',
      'vehicle_selected',
      'kyb_in_progress',
      'compliance_approved',
    ],
    channels: ALL,
  },
  record_offline_signature: { from: ['awaiting_signature', 'compliance_approved'], channels: ALL },
  take_over: {
    from: [...RETAIL_PATH, ...INSTITUTIONAL_PATH].filter((s) => !TERMINAL.includes(s)),
    channels: ALL,
  },
}

const STATUSES = t.subscriptionStatus.enumValues as readonly Status[]
const pathOf = (c: Channel) => (c === 'institutional' ? INSTITUTIONAL_PATH : RETAIL_PATH)

describe('the subscription machine', () => {
  it('opens each action exactly where foundations 6 and 7 say, for every status and channel', () => {
    for (const action of Object.keys(TRANSITIONS) as SubscriptionAction[]) {
      for (const status of STATUSES) {
        for (const channel of ALL) {
          const tr = TRANSITIONS[action]
          const open = tr.from.includes(status) && tr.channels.includes(channel)
          const expected = EXPECTED[action]
          const want =
            expected.from.includes(status) &&
            expected.channels.includes(channel) &&
            (pathOf(channel).includes(status) || ['rejected', 'cancelled'].includes(status))
          // A status of the other path is never reached on this channel: allowed either way.
          if (!pathOf(channel).includes(status)) continue
          expect(open, `${action} from ${status} (${channel})`).toBe(want)
        }
      }
    }
    expect(Object.keys(TRANSITIONS).sort()).toEqual(Object.keys(EXPECTED).sort())
  })

  it('leaves no way out of a terminal status', () => {
    for (const tr of Object.values(TRANSITIONS)) {
      for (const status of TERMINAL) expect(tr.from.includes(status), status).toBe(false)
    }
  })

  it('gives every other status of each path a way forward', () => {
    for (const channel of ALL) {
      for (const status of pathOf(channel).filter((s) => !TERMINAL.includes(s))) {
        const forward = Object.entries(TRANSITIONS).filter(
          ([name, tr]) =>
            tr.from.includes(status) &&
            tr.channels.includes(channel) &&
            ![
              'cancel',
              'reject',
              'take_over',
              'request_info',
              'send_back',
              'ask_change',
              'send_for_confirmation',
              'file_paper_form',
            ].includes(name),
        )
        // These move on by an event, not an action: the payment, the centralisation, the last
        // answer to a request, the file's approval.
        if (['approved', 'funded', 'info_requested', 'kyb_in_progress'].includes(status)) continue
        // A direct order has no adviser to wait on.
        if (channel === 'direct' && status === 'awaiting_adviser') continue
        expect(forward.length > 0, `${status} (${channel})`).toBe(true)
      }
    }
  })

  it('asks a reason for every action outside the normal path, and only for those (7.4, rule 2)', () => {
    const required = Object.entries(TRANSITIONS)
      .filter(([, tr]) => tr.reason === 'required')
      .map(([name]) => name)
      .sort()
    expect(required).toEqual([
      'ask_change',
      'cancel',
      'record_offline_signature',
      'reject',
      'send_back',
      'take_over',
    ])
  })

  it('lets the investor alone sign, never on behalf (7.4, rule 5)', () => {
    for (const action of ['sign', 'sign_institutional', 'ask_change'] as const) {
      expect(TRANSITIONS[action].audiences).toEqual(['investor'])
      expect(TRANSITIONS[action].right).toBe('subscription.sign')
    }
  })

  it('names the owner of each status as 7.1 and 7.2 do', () => {
    expect(OWNER).toEqual({
      draft: 'initiator',
      awaiting_investor: 'investor',
      awaiting_adviser: 'adviser',
      awaiting_signature: 'investor',
      under_review: 'middle_office',
      info_requested: 'request_addressee',
      approved: 'middle_office',
      funded: 'middle_office',
      units_issued: 'none',
      initiated: 'sales',
      invited: 'lp_contact',
      vehicle_selected: 'lp_preparer',
      kyb_in_progress: 'lp_preparer',
      compliance_approved: 'lp_signatory',
      signed: 'middle_office',
      commitment_confirmed: 'none',
      rejected: 'none',
      cancelled: 'none',
    })
  })

  it('holds the three gates from where 7.4 puts them', () => {
    expect(gatesFor('advised', 'awaiting_signature')).toEqual([])
    expect(gatesFor('advised', 'under_review')).toEqual(['signature'])
    expect(gatesFor('direct', 'approved')).toEqual(['signature', 'investor_file'])
    expect(gatesFor('advised', 'funded')).toEqual(['signature', 'investor_file', 'matched_funds'])
    expect(gatesFor('institutional', 'kyb_in_progress')).toEqual([])
    expect(gatesFor('institutional', 'compliance_approved')).toEqual(['investor_file'])
    expect(gatesFor('institutional', 'signed')).toEqual(['signature', 'investor_file'])
    expect(gatesFor('advised', 'rejected')).toEqual([])
  })
})

describe('cancelRefusal (#897): what availableActions and the service both read', () => {
  const now = new Date('2026-12-07T12:00:00Z')
  const later = new Date('2026-12-20T00:00:00Z')
  const order = (status: Status, withdrawalEndsAt: Date | null = null) => ({
    status,
    channel: 'advised' as Channel,
    withdrawalEndsAt,
  })

  it('opens a cancellation to a client or an adviser up to the signature', () => {
    for (const s of [
      'draft',
      'awaiting_investor',
      'awaiting_adviser',
      'awaiting_signature',
    ] as Status[])
      expect(cancelRefusal(order(s), 'partner', now)).toBe(null)
  })

  it('closes it to a client or an adviser past the signature, not to the middle office', () => {
    for (const s of ['under_review', 'info_requested', 'approved'] as Status[]) {
      expect(cancelRefusal(order(s), 'partner', now)).toBe('forbidden')
      expect(cancelRefusal(order(s), 'backoffice', now)).toBe(null)
    }
  })

  it('closes a funded order to everyone outside an ELTIF withdrawal period', () => {
    expect(cancelRefusal(order('funded'), 'backoffice', now)).toBe('wrong_status')
    expect(cancelRefusal(order('funded'), 'partner', now)).toBe('wrong_status')
    expect(cancelRefusal(order('funded', now), 'backoffice', now)).toBe('wrong_status')
  })

  it('opens it to everyone within the withdrawal period', () => {
    expect(cancelRefusal(order('funded', later), 'investor', now)).toBe(null)
    expect(cancelRefusal(order('funded', later), 'partner', now)).toBe(null)
    expect(cancelRefusal(order('approved', later), 'partner', now)).toBe(null)
  })

  it('opens an institutional order to the LP team alone, up to its signature', () => {
    const inst = (status: Status) => ({
      status,
      channel: 'institutional' as Channel,
      withdrawalEndsAt: null,
    })
    for (const status of [
      'initiated',
      'invited',
      'kyb_in_progress',
      'compliance_approved',
    ] as Status[]) {
      expect(cancelRefusal(inst(status), 'investor', now)).toBe(null)
      expect(cancelRefusal(inst(status), 'partner', now)).toBe('forbidden')
    }
    expect(cancelRefusal(inst('signed'), 'investor', now)).toBe('forbidden')
    // Nobody cancels a signed institutional order: the machine has no such transition.
    expect(TRANSITIONS.cancel.from.includes('signed')).toBe(false)
  })
})
