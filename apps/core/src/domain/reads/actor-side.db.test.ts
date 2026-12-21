import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { act, createDraft, fill } from '../subscriptions/service'
import { CLIENT_HOLDER, type Kit, openKit, value } from '../test-kit'
import { timeline } from '.'
import { holderHistory } from './history'

/**
 * The side a timeline line's author acts from (#235): the investor portal tells « Annulée par
 * votre conseiller » from « Annulée par 1vest » by it, whoever of the firm acted.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

describe('the side of a line’s author', () => {
  it('is the investor, the adviser’s firm or the staff, and none for a service', async () => {
    const adviser = await kit.adviser()
    const draft = value(
      await createDraft(kit.db, adviser, {
        holderId: CLIENT_HOLDER,
        shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
        amount: 2_000_000,
      }),
    )
    value(await act(kit.db, adviser, draft.id, 'send_to_client'))
    value(
      await fill(kit.db, await kit.client(), draft.id, { answers: { paymentMethod: 'transfer' } }),
    )
    value(await fill(kit.db, await kit.middle(), draft.id, { entryFeeBp: 150 }))
    // Cancelled by the firm's administrator, not the order's adviser: the firm's side still.
    const firmAdmin = await kit.as(seedId('user', 'adviser-admin'), 'partner')
    value(await act(kit.db, firmAdmin, draft.id, 'cancel', { reason: 'Le client renonce.' }))
    // No writer leaves the author out today (the schedule writes as the administrator, held in
    // files/reviews.db.test.ts): a line with no author has no side.
    await kit.db.insert(t.timelineEvent).values({
      subjectType: 'subscription',
      subjectId: draft.id,
      holderId: CLIENT_HOLDER,
      actorServiceKind: 'job',
      source: 'in_app',
      action: 'subscription.reminded',
    })
    // As every reader is given it: the client, the adviser, the staff.
    for (const w of [await kit.client(), adviser, await kit.middle()]) {
      const lines = value(await timeline(kit.db, w.rights, { kind: 'subscription', id: draft.id }))
      // The kit's writers share one time: the lines are compared in any order.
      expect(lines.map((l) => [l.action, l.actorSide]).sort()).toEqual([
        ['subscription.cancelled', 'partner'],
        ['subscription.created', 'partner'],
        ['subscription.filled', 'investor'],
        ['subscription.filled', 'staff'],
        ['subscription.reminded', null],
        ['subscription.send_to_client', 'partner'],
      ])
    }
    // The holder's history gives each line as the order's own timeline does.
    const history = value(
      await holderHistory(kit.db, adviser.rights, CLIENT_HOLDER, { limit: 100 }),
    )
    const cancelled = history.items.find(
      (l) => l.subject.id === draft.id && l.action === 'subscription.cancelled',
    )
    expect(cancelled?.actorSide).toBe('partner')
  })
})
