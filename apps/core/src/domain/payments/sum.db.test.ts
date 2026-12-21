import { and, desc, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { memoryStorage } from '../documents/storage'
import { getSubscription, listPayments } from '../reads'
import { shareClassId } from '../seed/funds'
import {
  acceptDeclarations,
  act,
  DECLARATION_GROUPS,
  fill,
  openKid,
} from '../subscriptions/service'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { centralise } from './centralisation'
import { dedicatedIbanOf, passesIbanCheck } from './expected'
import { expectedOn } from './funds'
import { ribFacts } from './rib'
import {
  ACCEPT_PAYER_TASK,
  matchManually,
  REFUND_SURPLUS_TASK,
  RETURN_TRANSFER_TASK,
  refundSurplus,
  refusePayer,
  rejectPayment,
  simulateIncoming,
} from './service'

/**
 * An order is paid by the sum of its payments (foundations 9): several transfers, a transfer
 * sent back, a surplus refunded. It is funded when every transfer received is matched or sent
 * back and their net is what the order asks.
 */
let kit: Kit
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

/** Another payer goes back once compliance refused it (#897, D3 v205 `BO-80-payeur-etats`). */
async function sendBack(paymentId: string, reason: string) {
  const [p] = await kit.db
    .select({ status: t.payment.status, why: t.payment.mismatchReason })
    .from(t.payment)
    .where(eq(t.payment.id, paymentId))
  if (p?.status === 'mismatch' && p.why === 'payer') {
    value(await refusePayer(kit.db, await kit.compliance(), paymentId, 'Payeur non justifié'))
  }
  return rejectPayment(kit.db, await kit.middle(), paymentId, reason)
}

/** An advised order of client 1 for 25 000 €, signed and checked: `approved`. */
async function approvedOrder() {
  const signed = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
  const approved = value(await kit.check(await kit.middle(), signed.id))
  expect(approved.status).toBe('approved')
  return approved
}
const statusOf = async (id: string) => {
  const [row] = await kit.db
    .select({ status: t.subscription.status })
    .from(t.subscription)
    .where(eq(t.subscription.id, id))
  return row?.status
}
/** The payment lines of an order, oldest first. */
const lines = (id: string) =>
  kit.db
    .select()
    .from(t.payment)
    .where(eq(t.payment.subscriptionId, id))
    .orderBy(t.payment.createdAt, t.payment.reference)
/** Each line as direction, status, amount expected and amount received. */
const shape = async (id: string) =>
  (await lines(id)).map((p) => [p.direction, p.status, p.expectedAmount, p.receivedAmount])
const history = (paymentId: string, action: string) =>
  kit.db
    .select({
      before: t.timelineEvent.before,
      after: t.timelineEvent.after,
      reason: t.timelineEvent.reason,
    })
    .from(t.timelineEvent)
    .where(and(eq(t.timelineEvent.subjectId, paymentId), eq(t.timelineEvent.action, action)))
const openTasks = async (subscriptionId: string) =>
  (
    await kit.db
      .select({ kind: t.task.kind, role: t.task.role })
      .from(t.task)
      .where(and(eq(t.task.subscriptionId, subscriptionId), eq(t.task.status, 'open')))
  )
    .map((task) => `${task.role}:${task.kind}`)
    .sort()
const noticesOf = async (subjectId: string, userId: string, code: string) =>
  (
    await kit.db
      .select({ code: t.notification.code })
      .from(t.notification)
      .where(
        and(eq(t.notification.subjectId, subjectId), eq(t.notification.recipientUserId, userId)),
      )
  ).filter((n) => n.code === code).length
const transfer = async (id: string, amount?: number, scenario: 'exact' | 'other_payer' = 'exact') =>
  value(await simulateIncoming(kit.db, await kit.middle(), id, scenario, amount))
const fundsOf = async (id: string, as: 'client' | 'middle' = 'middle') => {
  const writer = as === 'client' ? await kit.client() : await kit.middle()
  return value(await getSubscription(kit.db, writer.rights, id)).funds
}
/** The payment a subscription shows: the one expected now, or else its latest transfer. */
const shownPayment = async (id: string) => {
  const shown = value(await getSubscription(kit.db, (await kit.middle()).rights, id)).payment
  return shown && [shown.status, shown.expectedAmount, shown.receivedAmount]
}
const toFunded = async (id: string) =>
  act(kit.db, await kit.middle(), id, 'take_over', { to: 'funded', reason: 'Déjà payé' })

describe('an order paid by two transfers', () => {
  it('expects the rest after a first part, matches the rest by itself, and is funded once the first is kept', async () => {
    const order = await approvedOrder()
    // Before any part, the RIB asks for the whole amount.
    const whole = value(await ribFacts(kit.db, await kit.client(), order.id))
    expect([whole.rest, whole.amount]).toEqual([false, 2_500_000])
    const before = await noticesOf(order.id, PEOPLE.client, 'N7')
    const first = await transfer(order.id, 1_500_000)
    // A part of the order is not what was expected: to check, for the middle office. What is
    // still to be paid is expected at once, under the next reference.
    expect([first.status, first.mismatchReason]).toEqual(['mismatch', 'amount'])
    expect(
      (await lines(order.id)).map((p) => [
        p.status,
        p.expectedAmount,
        p.receivedAmount,
        p.reference,
      ]),
    ).toEqual([
      ['mismatch', 2_500_000, 1_500_000, `DEMO-${order.reference}`],
      ['expected', 1_000_000, null, `DEMO-${order.reference}-2`],
    ])
    const [, rest] = await lines(order.id)
    expect(await history(rest?.id as string, 'payment.expected')).toEqual([
      {
        before: null,
        after: {
          subscriptionId: order.id,
          expectedAmount: 1_000_000,
          method: 'transfer',
          dedicatedIban: dedicatedIbanOf(order.reference),
        },
        reason: null,
      },
    ])
    expect(await fundsOf(order.id)).toEqual({
      asked: 2_500_000,
      matched: 0,
      toCheck: 1_500_000,
      clearing: 0,
      refunded: 0,
      remainder: 1_000_000,
      surplus: 0,
    })
    expect(await history(first.id, 'payment.mismatch')).toEqual([
      {
        before: { status: 'received' },
        after: {
          status: 'mismatch',
          reason: 'amount',
          expectedAmount: 2_500_000,
          receivedAmount: 1_500_000,
        },
        reason: null,
      },
    ])
    // Its RIB asks for the rest, at its own reference (a first part, still to check, came).
    const rib = value(await ribFacts(kit.db, await kit.client(), order.id))
    expect([rib.rest, rib.amount, rib.reference]).toEqual([
      true,
      1_000_000,
      `DEMO-${order.reference}-2`,
    ])
    // What the investor reads to pay: the payment expected now, not the transfer to check.
    const view = value(await getSubscription(kit.db, (await kit.client()).rights, order.id))
    expect([view.payment?.status, view.payment?.expectedAmount, view.payment?.reference]).toEqual([
      'expected',
      1_000_000,
      `DEMO-${order.reference}-2`,
    ])
    // The second transfer is exactly what is expected: matched by itself. The order waits: the
    // first is still to check.
    const second = await transfer(order.id)
    expect([second.id, second.status, second.receivedAmount]).toEqual([
      rest?.id,
      'matched',
      1_000_000,
    ])
    expect(await statusOf(order.id)).toBe('approved')
    expect(refusal(await toFunded(order.id))).toMatchObject({
      error: 'gate',
      gate: 'matched_funds',
    })
    // The middle office keeps the first: the two make what the order asks.
    const kept = value(
      await matchManually(kit.db, await kit.middle(), first.id, 'Premier virement'),
    )
    expect([kept.status, kept.matchedBy]).toEqual(['matched', PEOPLE.middle])
    expect(await history(first.id, 'payment.matched_by_hand')).toEqual([
      {
        before: { status: 'mismatch', reason: 'amount' },
        after: { status: 'matched', expectedAmount: 2_500_000, receivedAmount: 1_500_000 },
        reason: 'Premier virement',
      },
    ])
    expect(await statusOf(order.id)).toBe('funded')
    expect(await shape(order.id)).toEqual([
      ['incoming', 'matched', 2_500_000, 1_500_000],
      ['incoming', 'matched', 1_000_000, 1_000_000],
    ])
    expect(await noticesOf(order.id, PEOPLE.client, 'N7')).toBe(before + 1)
    expect(await fundsOf(order.id, 'client')).toEqual({
      asked: 2_500_000,
      matched: 2_500_000,
      toCheck: 0,
      clearing: 0,
      refunded: 0,
      remainder: 0,
      surplus: 0,
    })
  })

  it('is funded by the second transfer when the first was kept before it arrived', async () => {
    const order = await approvedOrder()
    const first = await transfer(order.id, 1_500_000)
    value(await matchManually(kit.db, await kit.middle(), first.id, 'Premier virement'))
    // Kept, it does not fund the order: 10 000 € are still to be paid.
    expect(await statusOf(order.id)).toBe('approved')
    expect(await shape(order.id)).toEqual([
      ['incoming', 'matched', 2_500_000, 1_500_000],
      ['incoming', 'expected', 1_000_000, null],
    ])
    expect(await openTasks(order.id)).toEqual(['middle_office:await_funds'])
    await transfer(order.id)
    expect(await statusOf(order.id)).toBe('funded')
  })

  it('issues the units of the order, for its amount, once the two are matched', async () => {
    const order = await approvedOrder()
    const first = await transfer(order.id, 1_000_000)
    value(await matchManually(kit.db, await kit.middle(), first.id, 'Premier virement'))
    await transfer(order.id)
    const [nav] = await kit.db
      .select({ date: t.nav.date })
      .from(t.nav)
      .where(eq(t.nav.shareClassId, VCE3_A))
      .orderBy(desc(t.nav.date))
      .limit(1)
    const run = value(
      await centralise(kit.db, await kit.middle(), memoryStorage(), {
        shareClassId: VCE3_A,
        cutOffDate: nav?.date as string,
      }),
    )
    expect(run.issued.some((i) => i.subscriptionId === order.id)).toBe(true)
    const [operation] = await kit.db
      .select({ amount: t.operation.amount })
      .from(t.operation)
      .where(eq(t.operation.subscriptionId, order.id))
    expect(operation?.amount).toBe(2_500_000)
  })

  it('expects the whole again when the first is sent back, under the reference already expected', async () => {
    const order = await approvedOrder()
    const first = await transfer(order.id, 1_500_000)
    const [, rest] = await lines(order.id)
    const before = await noticesOf(rest?.id as string, PEOPLE.client, 'N8')
    value(await sendBack(first.id, 'Montant partiel refusé'))
    expect((await lines(order.id)).map((p) => [p.status, p.expectedAmount, p.reference])).toEqual([
      ['rejected', 2_500_000, `DEMO-${order.reference}`],
      ['expected', 2_500_000, `DEMO-${order.reference}-2`],
    ])
    // The payment expected was rewritten in place, with its line; the investor is told.
    expect((await history(rest?.id as string, 'payment.expected')).at(-1)).toEqual({
      before: {
        expectedAmount: 1_000_000,
        method: 'transfer',
        dedicatedIban: dedicatedIbanOf(order.reference),
      },
      after: {
        subscriptionId: order.id,
        expectedAmount: 2_500_000,
        method: 'transfer',
        dedicatedIban: dedicatedIbanOf(order.reference),
      },
      reason: null,
    })
    expect(await noticesOf(rest?.id as string, PEOPLE.client, 'N8')).toBe(before + 1)
    await transfer(order.id)
    expect(await statusOf(order.id)).toBe('funded')
  })
})

describe('a transfer of more than the order asks', () => {
  it('is to check, expects nothing more, and its surplus is refunded once it is kept', async () => {
    const order = await approvedOrder()
    const over = await transfer(order.id, 3_000_000)
    expect([over.status, over.mismatchReason]).toEqual(['mismatch', 'amount'])
    expect(await shape(order.id)).toEqual([['incoming', 'mismatch', 2_500_000, 3_000_000]])
    // Nothing is expected: no other transfer can be simulated.
    expect(
      refusal(await simulateIncoming(kit.db, await kit.middle(), order.id, 'exact')),
    ).toMatchObject({ error: 'wrong_status' })
    // No surplus to refund while the transfer is not kept.
    expect(
      refusal(await refundSurplus(kit.db, await kit.middle(), order.id, 'Trop-perçu')),
    ).toMatchObject({ status: 400, fields: { surplus: 'none' } })
    value(await matchManually(kit.db, await kit.middle(), over.id, 'Virement conservé'))
    // Kept: the order holds 5 000 € too many, and waits for their refund.
    expect(await statusOf(order.id)).toBe('approved')
    expect(await openTasks(order.id)).toEqual([
      'middle_office:await_funds',
      `middle_office:${REFUND_SURPLUS_TASK}`,
    ])
    expect(await fundsOf(order.id)).toMatchObject({ matched: 3_000_000, surplus: 500_000 })
    expect(refusal(await toFunded(order.id))).toMatchObject({
      error: 'gate',
      gate: 'matched_funds',
    })
    // The refund: the middle office's, with a reason.
    expect(refusal(await refundSurplus(kit.db, await kit.middle(), order.id, ' '))).toMatchObject({
      fields: { reason: 'required' },
    })
    for (const writer of [kit.adviser, kit.client, kit.compliance]) {
      const refused = refusal(await refundSurplus(kit.db, await writer(), order.id, 'Trop-perçu'))
      expect(refused !== 'ok' && [403, 404].includes(refused.status)).toBe(true)
    }
    const refund = value(await refundSurplus(kit.db, await kit.middle(), order.id, 'Trop-perçu'))
    expect([
      refund.direction,
      refund.status,
      refund.expectedAmount,
      refund.reference,
      refund.payerName === over.payerName,
      refund.payerIban === over.payerIban,
      refund.matchedBy,
    ]).toEqual([
      'outgoing',
      'refunded',
      500_000,
      `DEMO-${order.reference}-R1`,
      true,
      true,
      PEOPLE.middle,
    ])
    expect(await history(refund.id, 'payment.surplus_refunded')).toEqual([
      {
        before: null,
        after: { subscriptionId: order.id, status: 'refunded', amount: 500_000, of: over.id },
        reason: 'Trop-perçu',
      },
    ])
    // Two lines whose net is what the order asks: funded, and the surplus task is closed.
    expect(await statusOf(order.id)).toBe('funded')
    expect(await openTasks(order.id)).toEqual(['middle_office:centralise'])
    expect(await fundsOf(order.id)).toEqual({
      asked: 2_500_000,
      matched: 3_000_000,
      toCheck: 0,
      clearing: 0,
      refunded: 500_000,
      remainder: 0,
      surplus: 0,
    })
    expect(
      refusal(await refundSurplus(kit.db, await kit.middle(), order.id, 'Encore')),
    ).toMatchObject({ error: 'wrong_status', current: 'funded' })
    // The investor reads the refund among the payments of the order.
    const shown = value(await listPayments(kit.db, (await kit.client()).rights, order.id))
    expect(shown.map((p) => [p.direction, p.status, 'matchedBy' in p])).toEqual([
      ['outgoing', 'refunded', false],
      ['incoming', 'matched', false],
    ])
  })

  it('is sent back whole instead, and the order expects its amount again', async () => {
    const order = await approvedOrder()
    const over = await transfer(order.id, 3_000_000)
    value(await sendBack(over.id, 'Trop-perçu renvoyé'))
    expect(await shape(order.id)).toEqual([
      ['incoming', 'rejected', 2_500_000, 3_000_000],
      ['incoming', 'expected', 2_500_000, null],
    ])
    const [, next] = await lines(order.id)
    expect((await history(next?.id as string, 'payment.expected')).at(-1)?.after).toEqual({
      subscriptionId: order.id,
      expectedAmount: 2_500_000,
      method: 'transfer',
      dedicatedIban: dedicatedIbanOf(order.reference),
      replaces: over.id,
    })
    expect(await openTasks(order.id)).toEqual(['middle_office:await_funds'])
  })

  it('makes three lines whose net funds the order: two transfers and a refund', async () => {
    const order = await approvedOrder()
    const first = await transfer(order.id, 1_500_000)
    // The second brings more than the 10 000 € still expected.
    const second = await transfer(order.id, 1_500_000)
    expect([second.status, second.mismatchReason]).toEqual(['mismatch', 'amount'])
    value(await matchManually(kit.db, await kit.middle(), first.id, 'Premier virement'))
    expect(await statusOf(order.id)).toBe('approved')
    value(await matchManually(kit.db, await kit.middle(), second.id, 'Second virement'))
    expect(await statusOf(order.id)).toBe('approved')
    expect(await openTasks(order.id)).toEqual([
      'middle_office:await_funds',
      `middle_office:${REFUND_SURPLUS_TASK}`,
    ])
    const refund = value(await refundSurplus(kit.db, await kit.middle(), order.id, 'Trop-perçu'))
    expect(await shape(order.id)).toEqual([
      ['incoming', 'matched', 2_500_000, 1_500_000],
      ['incoming', 'matched', 1_000_000, 1_500_000],
      ['outgoing', 'refunded', 500_000, null],
    ])
    // The refund is taken from the last transfer matched, and goes to its payer.
    expect((await history(refund.id, 'payment.surplus_refunded')).map((l) => l.after)).toEqual([
      { subscriptionId: order.id, status: 'refunded', amount: 500_000, of: second.id },
    ])
    expect(await statusOf(order.id)).toBe('funded')
  })
})

describe('a surplus larger than the last transfer matched', () => {
  it('is refunded from that transfer for what it brought, then from the one matched before', async () => {
    const order = await approvedOrder()
    // 1 000 € to check, then 30 000 € on the 24 000 € still expected.
    const small = await transfer(order.id, 100_000)
    const large = await transfer(order.id, 3_000_000)
    value(await matchManually(kit.db, await kit.middle(), large.id, 'Virement conservé'))
    value(await matchManually(kit.db, await kit.middle(), small.id, 'Virement conservé'))
    expect(await fundsOf(order.id)).toMatchObject({ matched: 3_100_000, surplus: 600_000 })
    // The last transfer matched brought 1 000 €: it gives back no more.
    const first = value(await refundSurplus(kit.db, await kit.middle(), order.id, 'Trop-perçu'))
    expect([first.reference, first.expectedAmount]).toEqual([`DEMO-${order.reference}-R1`, 100_000])
    expect((await history(first.id, 'payment.surplus_refunded')).map((l) => l.after)).toEqual([
      { subscriptionId: order.id, status: 'refunded', amount: 100_000, of: small.id },
    ])
    // 5 000 € are still held too many: the order waits, its task open.
    expect(await statusOf(order.id)).toBe('approved')
    expect(await fundsOf(order.id)).toMatchObject({ refunded: 100_000, surplus: 500_000 })
    expect(await openTasks(order.id)).toEqual([
      'middle_office:await_funds',
      `middle_office:${REFUND_SURPLUS_TASK}`,
    ])
    // The rest comes from the transfer matched before, which still holds its money.
    const second = value(await refundSurplus(kit.db, await kit.middle(), order.id, 'Trop-perçu'))
    expect([second.reference, second.expectedAmount]).toEqual([
      `DEMO-${order.reference}-R2`,
      500_000,
    ])
    expect((await history(second.id, 'payment.surplus_refunded')).map((l) => l.after)).toEqual([
      { subscriptionId: order.id, status: 'refunded', amount: 500_000, of: large.id },
    ])
    expect(await statusOf(order.id)).toBe('funded')
  })
})

describe('the funds of an order, as it is read', () => {
  it('are none before a payment is expected, and what it asks once it is', async () => {
    const signed = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    expect(await fundsOf(signed.id)).toBeNull()
    value(await kit.check(await kit.middle(), signed.id))
    expect(await fundsOf(signed.id)).toEqual({
      asked: 2_500_000,
      matched: 0,
      toCheck: 0,
      clearing: 0,
      refunded: 0,
      remainder: 2_500_000,
      surplus: 0,
    })
  })
})

describe('the simulated transfer', () => {
  it('refuses an amount that is not a positive whole number of minor units', async () => {
    const order = await approvedOrder()
    for (const amount of [0, -100, 1.5, Number.MAX_SAFE_INTEGER + 2]) {
      expect(
        refusal(await simulateIncoming(kit.db, await kit.middle(), order.id, 'exact', amount)),
        String(amount),
      ).toMatchObject({ status: 400, fields: { amount: 'invalid' } })
    }
    expect(await shape(order.id)).toEqual([['incoming', 'expected', 2_500_000, null]])
  })

  it('sends the wrong amount 100 € over when less than 100 € is expected', async () => {
    const order = await approvedOrder()
    const first = await transfer(order.id, 2_495_000)
    value(await matchManually(kit.db, await kit.middle(), first.id, 'Premier virement'))
    const wrong = value(
      await simulateIncoming(kit.db, await kit.middle(), order.id, 'wrong_amount'),
    )
    expect([wrong.expectedAmount, wrong.receivedAmount, wrong.mismatchReason]).toEqual([
      5_000,
      15_000,
      'amount',
    ])
  })
})

describe('a transfer from another payer, of another amount than expected', () => {
  it('has its payer accepted by compliance and its amount left to the middle office', async () => {
    const order = await approvedOrder()
    const part = await transfer(order.id, 2_000_000, 'other_payer')
    expect([part.status, part.mismatchReason]).toEqual(['mismatch', 'payer'])
    const evidence = await kit.personalDocument(CLIENT_HOLDER, 'payer_declaration')
    const accepted = value(
      await matchManually(kit.db, await kit.compliance(), part.id, 'Entité déclarée', evidence),
    )
    // The payer is accepted, not the amount: the transfer stays to check, for the middle office.
    expect([accepted.status, accepted.mismatchReason, accepted.matchedBy]).toEqual([
      'mismatch',
      'amount',
      null,
    ])
    expect(await history(part.id, 'payment.payer_accepted')).toEqual([
      {
        before: { status: 'mismatch', reason: 'payer' },
        after: {
          status: 'mismatch',
          reason: 'amount',
          expectedAmount: 2_500_000,
          receivedAmount: 2_000_000,
          evidenceDocumentId: evidence,
        },
        reason: 'Entité déclarée',
      },
    ])
    const tasks = await kit.db
      .select({ kind: t.task.kind, status: t.task.status })
      .from(t.task)
      .where(eq(t.task.paymentId, part.id))
    expect(tasks.map((task) => `${task.kind}:${task.status}`).sort()).toEqual([
      `${ACCEPT_PAYER_TASK}:done`,
      'payment_mismatch:open',
    ])
    expect(await statusOf(order.id)).toBe('approved')
    // Compliance has nothing more to accept on it.
    expect(
      refusal(await matchManually(kit.db, await kit.compliance(), part.id, 'Vu', evidence)),
    ).toMatchObject({ status: 403 })
    value(await matchManually(kit.db, await kit.middle(), part.id, 'Montant partiel conservé'))
    expect(await shape(order.id)).toEqual([
      ['incoming', 'matched', 2_500_000, 2_000_000],
      ['incoming', 'expected', 500_000, null],
    ])
    await transfer(order.id)
    expect(await statusOf(order.id)).toBe('funded')
  })
})

describe('a transfer from another payer, of the rest, while another transfer is to check', () => {
  it('is matched once compliance accepts its payer: it brought what was expected of it', async () => {
    const order = await approvedOrder()
    const part = await transfer(order.id, 1_500_000)
    const rest = await transfer(order.id, 1_000_000, 'other_payer')
    expect([rest.status, rest.mismatchReason]).toEqual(['mismatch', 'payer'])
    const evidence = await kit.personalDocument(CLIENT_HOLDER, 'payer_declaration')
    const accepted = value(
      await matchManually(kit.db, await kit.compliance(), rest.id, 'Entité déclarée', evidence),
    )
    // The 15 000 € still to check count: 10 000 € were expected of this transfer.
    expect([accepted.status, accepted.matchedBy]).toEqual(['matched', PEOPLE.compliance])
    expect(await statusOf(order.id)).toBe('approved')
    value(await matchManually(kit.db, await kit.middle(), part.id, 'Premier virement'))
    expect(await statusOf(order.id)).toBe('funded')
  })
})

describe('an order that holds what it asks while a transfer is still to check', () => {
  it('is not funded until that transfer is sent back', async () => {
    const order = await approvedOrder()
    const first = await transfer(order.id, 2_000_000)
    value(await matchManually(kit.db, await kit.middle(), first.id, 'Premier virement'))
    const second = await transfer(order.id, undefined, 'other_payer')
    expect([second.status, second.mismatchReason, second.receivedAmount]).toEqual([
      'mismatch',
      'payer',
      500_000,
    ])
    // The order is reduced to the 20 000 € it holds for good, and approved again.
    value(
      await act(kit.db, await kit.middle(), order.id, 'take_over', {
        to: 'awaiting_investor',
        reason: 'Correction demandée',
      }),
    )
    value(await fill(kit.db, await kit.adviser(), order.id, { amount: 2_000_000 }))
    value(await act(kit.db, await kit.client(), order.id, 'complete'))
    value(
      await act(kit.db, await kit.adviser(), order.id, 'attest', {
        reportDocumentId: await kit.personalDocument(),
      }),
    )
    value(await openKid(kit.db, await kit.client(), order.id, '2026-02'))
    value(await acceptDeclarations(kit.db, await kit.client(), order.id, DECLARATION_GROUPS))
    value(await kit.sign(await kit.client(), order.id))
    expect(value(await kit.check(await kit.middle(), order.id)).status).toBe('approved')
    expect(await fundsOf(order.id)).toMatchObject({
      asked: 2_000_000,
      matched: 2_000_000,
      toCheck: 500_000,
      clearing: 0,
      remainder: 0,
      surplus: 0,
    })
    // Its tasks are back: who checks the transfer still has it to do, compliance first for
    // another payer (#897, D3 v205).
    expect(await openTasks(order.id)).toEqual([
      `compliance:${ACCEPT_PAYER_TASK}`,
      'middle_office:await_funds',
    ])
    expect(refusal(await toFunded(order.id))).toMatchObject({
      error: 'gate',
      gate: 'matched_funds',
    })
    value(await sendBack(second.id, 'Payeur tiers'))
    expect(await statusOf(order.id)).toBe('funded')
    expect(await shape(order.id)).toEqual([
      ['incoming', 'matched', 2_500_000, 2_000_000],
      ['incoming', 'rejected', 500_000, 500_000],
    ])
  })
})

describe('an order approved again after compliance refused the payer', () => {
  it('gives the middle office the sending back, and compliance no task it cannot take', async () => {
    const order = await approvedOrder()
    const first = await transfer(order.id, 2_000_000)
    value(await matchManually(kit.db, await kit.middle(), first.id, 'Premier virement'))
    const second = await transfer(order.id, undefined, 'other_payer')
    value(await refusePayer(kit.db, await kit.compliance(), second.id, 'Payeur non justifié'))
    value(
      await act(kit.db, await kit.middle(), order.id, 'take_over', {
        to: 'awaiting_investor',
        reason: 'Correction demandée',
      }),
    )
    value(await fill(kit.db, await kit.adviser(), order.id, { amount: 2_000_000 }))
    value(await act(kit.db, await kit.client(), order.id, 'complete'))
    value(
      await act(kit.db, await kit.adviser(), order.id, 'attest', {
        reportDocumentId: await kit.personalDocument(),
      }),
    )
    value(await openKid(kit.db, await kit.client(), order.id, '2026-02'))
    value(await acceptDeclarations(kit.db, await kit.client(), order.id, DECLARATION_GROUPS))
    value(await kit.sign(await kit.client(), order.id))
    expect(value(await kit.check(await kit.middle(), order.id)).status).toBe('approved')
    // #897: the refusal holds through the step back; the transfer goes back by the middle office.
    expect(await openTasks(order.id)).toEqual([
      'middle_office:await_funds',
      `middle_office:${RETURN_TRANSFER_TASK}`,
    ])
    value(await rejectPayment(kit.db, await kit.middle(), second.id, 'Payeur refusé'))
    expect(await statusOf(order.id)).toBe('funded')
  })
})

describe('an order that holds a surplus while a transfer is still to check', () => {
  it('has one task for the surplus, whatever happens to that transfer', async () => {
    const order = await approvedOrder()
    const first = await transfer(order.id, 2_200_000)
    value(await matchManually(kit.db, await kit.middle(), first.id, 'Premier virement'))
    const second = await transfer(order.id, undefined, 'other_payer')
    // The order is reduced to 20 000 €: it holds 2 000 € too many, and 3 000 € to check.
    value(
      await act(kit.db, await kit.middle(), order.id, 'take_over', {
        to: 'awaiting_investor',
        reason: 'Correction demandée',
      }),
    )
    value(await fill(kit.db, await kit.adviser(), order.id, { amount: 2_000_000 }))
    value(await act(kit.db, await kit.client(), order.id, 'complete'))
    value(
      await act(kit.db, await kit.adviser(), order.id, 'attest', {
        reportDocumentId: await kit.personalDocument(),
      }),
    )
    value(await openKid(kit.db, await kit.client(), order.id, '2026-02'))
    value(await acceptDeclarations(kit.db, await kit.client(), order.id, DECLARATION_GROUPS))
    value(await kit.sign(await kit.client(), order.id))
    expect(value(await kit.check(await kit.middle(), order.id)).status).toBe('approved')
    expect(await fundsOf(order.id)).toMatchObject({ surplus: 200_000, toCheck: 300_000 })
    const surplusTasks = async () =>
      (await openTasks(order.id)).filter((task) => task.endsWith(REFUND_SURPLUS_TASK)).length
    expect(await surplusTasks()).toBe(1)
    // The transfer to check is sent back: the surplus is the same, and so is its task.
    value(await sendBack(second.id, 'Payeur tiers'))
    expect(await surplusTasks()).toBe(1)
    expect(await statusOf(order.id)).toBe('approved')
    value(await refundSurplus(kit.db, await kit.middle(), order.id, 'Ordre réduit'))
    expect(await statusOf(order.id)).toBe('funded')
  })
})

describe('an order that ends with payments', () => {
  it('refunds the transfers it holds and cancels the payment still expected', async () => {
    const order = await approvedOrder()
    const first = await transfer(order.id, 1_500_000)
    value(await matchManually(kit.db, await kit.middle(), first.id, 'Premier virement'))
    const [, rest] = await lines(order.id)
    value(
      await act(kit.db, await kit.middle(), order.id, 'cancel', {
        reason: 'Demande du client',
        sharedReason: 'Annulée à sa demande.',
      }),
    )
    expect(await shape(order.id)).toEqual([
      ['incoming', 'refunded', 2_500_000, 1_500_000],
      ['incoming', 'cancelled', 1_000_000, null],
    ])
    // The line of the transfer returned says the amount returned: all it brought.
    expect(await history(first.id, 'payment.refunded')).toEqual([
      {
        before: { status: 'matched' },
        after: { status: 'refunded', amount: 1_500_000 },
        reason: null,
      },
    ])
    // An order that has ended shows no funds: nothing is still to be paid. Its payment is the
    // transfer returned, not the payment that was expected after it and no longer is.
    expect(await fundsOf(order.id)).toBeNull()
    expect(await shownPayment(order.id)).toEqual(['refunded', 2_500_000, 1_500_000])
    expect(await history(rest?.id as string, 'payment.cancelled')).toEqual([
      {
        before: { status: 'expected', expectedAmount: 1_000_000 },
        after: { status: 'cancelled' },
        reason: null,
      },
    ])
  })
})

describe('the IBAN dedicated to an order', () => {
  it('is on the payment expected at the approval, its own for each order, and visibly fictitious', async () => {
    const order = await approvedOrder()
    const other = await approvedOrder()
    const [expected] = await lines(order.id)
    const [otherExpected] = await lines(other.id)
    expect(expected?.dedicatedIban).toBe(dedicatedIbanOf(order.reference))
    expect(otherExpected?.dedicatedIban).toBe(dedicatedIbanOf(other.reference))
    expect(expected?.dedicatedIban === otherExpected?.dedicatedIban).toBe(false)
    // It reads as the reference of the order does: `SOUS-3F9A1C2E`, `… 3F9A 1C2E 000`.
    const [, name = ''] = order.reference.split('-')
    expect(
      expected?.dedicatedIban?.startsWith(
        `FR00 0000 0000 0000 ${name.slice(0, 4)} ${name.slice(4)} 00`,
      ),
    ).toBe(true)
    expect(passesIbanCheck(expected?.dedicatedIban as string)).toBe(false)
    // Its line says where the transfer is expected, and the investor reads it with the payment.
    expect(await history(expected?.id as string, 'payment.expected')).toEqual([
      {
        before: null,
        after: {
          subscriptionId: order.id,
          expectedAmount: 2_500_000,
          method: 'transfer',
          dedicatedIban: dedicatedIbanOf(order.reference),
        },
        reason: null,
      },
    ])
    const shown = value(await getSubscription(kit.db, (await kit.client()).rights, order.id))
    expect(shown.payment?.dedicatedIban).toBe(dedicatedIbanOf(order.reference))
  })

  it('is the same on the rest expected after a first part, and stays on the transfer received', async () => {
    const order = await approvedOrder()
    await transfer(order.id, 1_000_000)
    expect((await lines(order.id)).map((p) => [p.status, p.reference, p.dedicatedIban])).toEqual([
      ['mismatch', `DEMO-${order.reference}`, dedicatedIbanOf(order.reference)],
      ['expected', `DEMO-${order.reference}-2`, dedicatedIbanOf(order.reference)],
    ])
    // The back office's list of the order's payments shows it beside each reference (BO-80).
    const listed = value(await listPayments(kit.db, (await kit.middle()).rights, order.id))
    expect(listed.map((p) => [p.reference, p.dedicatedIban])).toEqual([
      [`DEMO-${order.reference}-2`, dedicatedIbanOf(order.reference)],
      [`DEMO-${order.reference}`, dedicatedIbanOf(order.reference)],
    ])
  })

  it("attaches a transfer to its order: the payment expected on an IBAN is that order's", async () => {
    const order = await approvedOrder()
    const other = await approvedOrder()
    const on = (iban: string) => kit.db.transaction((tx) => expectedOn(tx, iban))
    const [expected] = await lines(order.id)
    const [otherExpected] = await lines(other.id)
    expect((await on(dedicatedIbanOf(order.reference)))?.id).toBe(expected?.id)
    expect((await on(dedicatedIbanOf(other.reference)))?.id).toBe(otherExpected?.id)
    // The transfer simulated for an order arrives on its IBAN, and its line says so.
    const received = await transfer(order.id)
    expect([received.id, received.status]).toEqual([expected?.id, 'matched'])
    expect(await history(received.id, 'payment.received')).toEqual([
      {
        before: { status: 'expected' },
        after: { status: 'received', dedicatedIban: dedicatedIbanOf(order.reference) },
        reason: null,
      },
    ])
    // Nothing is expected there any more; the other order still expects its own.
    expect(await on(dedicatedIbanOf(order.reference))).toBeUndefined()
    expect((await on(dedicatedIbanOf(other.reference)))?.id).toBe(otherExpected?.id)
    expect([await statusOf(order.id), await statusOf(other.id)]).toEqual(['funded', 'approved'])
  })

  it("refuses the transfer of an order when the payment expected on its IBAN is another order's", async () => {
    const older = await approvedOrder()
    const order = await approvedOrder()
    // Two orders on one IBAN: no step of the service writes it; a line edited by hand would.
    await kit.db
      .update(t.payment)
      .set({ dedicatedIban: dedicatedIbanOf(order.reference) })
      .where(eq(t.payment.subscriptionId, older.id))
    expect(
      refusal(await simulateIncoming(kit.db, await kit.middle(), order.id, 'exact')),
    ).toMatchObject({ error: 'wrong_status', current: 'approved' })
    // Neither order received anything.
    expect([await shape(older.id), await shape(order.id)]).toEqual([
      [['incoming', 'expected', 2_500_000, null]],
      [['incoming', 'expected', 2_500_000, null]],
    ])
  })

  it('gives its IBAN to a payment expected that had none, before a transfer arrives on it', async () => {
    const order = await approvedOrder()
    // A payment expected before an order had an IBAN of its own.
    await kit.db
      .update(t.payment)
      .set({ dedicatedIban: null })
      .where(eq(t.payment.subscriptionId, order.id))
    const received = await transfer(order.id)
    expect([received.status, received.dedicatedIban]).toEqual([
      'matched',
      dedicatedIbanOf(order.reference),
    ])
    expect(await statusOf(order.id)).toBe('funded')
  })
})
