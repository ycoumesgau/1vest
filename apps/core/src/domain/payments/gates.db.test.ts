import { and, desc, eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { memoryStorage } from '../documents/storage'
import { decideHit } from '../files/service'
import { updateParameter } from '../parameters/service'
import { getSubscription, listPayments, listTasks } from '../reads'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import {
  acceptDeclarations,
  act,
  DECLARATION_GROUPS,
  fill,
  openKid,
} from '../subscriptions/service'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { centralise } from './centralisation'
import { PAYER_NAME_PARAMETER } from './payer'
import {
  ACCEPT_PAYER_TASK,
  FUNDING_HELD_TASK,
  matchManually,
  REFUND_SURPLUS_TASK,
  RETURN_TRANSFER_TASK,
  refundSurplus,
  refusePayer,
  rejectPayment,
  simulateIncoming,
} from './service'
import { MISMATCH_TASK } from './tasks'

/**
 * The hard gates hold after the approval (7.4, rule 4): a possible match found once an order is
 * approved keeps its matched payment from funding it, and one found once it is funded keeps
 * centralisation from issuing its units. And the middle office's manual match (9), with its
 * reason, its right and the one status it applies to.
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

/** An advised order of client 1, signed and checked: `approved`, its payment expected. */
async function approvedOrder() {
  const signed = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
  const approved = value(await kit.check(await kit.middle(), signed.id))
  expect(approved.status).toBe('approved')
  return approved
}

async function statusOf(id: string) {
  const [row] = await kit.db
    .select({ status: t.subscription.status })
    .from(t.subscription)
    .where(eq(t.subscription.id, id))
  return row?.status
}

async function expectedPayment(subscriptionId: string) {
  const [row] = await kit.db
    .select()
    .from(t.payment)
    .where(and(eq(t.payment.subscriptionId, subscriptionId), eq(t.payment.status, 'expected')))
  return row
}

/** A possible match on the client's current file, waiting for compliance. */
async function pendingHit(): Promise<string> {
  const [holder] = await kit.db
    .select({ personId: t.holder.personId })
    .from(t.holder)
    .where(eq(t.holder.id, CLIENT_HOLDER))
  const [file] = await kit.db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
  const [run] = await kit.db
    .insert(t.screeningRun)
    .values({
      personId: holder?.personId,
      investorFileId: file?.id,
      provider: 'test',
      trigger: 'scheduled',
      ranAt: new Date(),
      hitCount: 1,
    })
    .returning({ id: t.screeningRun.id })
  const [hit] = await kit.db
    .insert(t.screeningHit)
    .values({
      runId: run?.id as string,
      providerEntityId: 'test-entity',
      name: 'Homonyme fictif',
      scoreBp: 9000,
    })
    .returning({ id: t.screeningHit.id })
  return hit?.id as string
}

async function openTasks(subscriptionId: string, kind: string) {
  return kit.db
    .select({ id: t.task.id })
    .from(t.task)
    .where(
      and(
        eq(t.task.subscriptionId, subscriptionId),
        eq(t.task.kind, kind),
        eq(t.task.status, 'open'),
      ),
    )
}

describe('a match found after the approval', () => {
  it('holds the funding of a matched payment until compliance clears it', async () => {
    const order = await approvedOrder()
    const gateOf = async (userId: string, audience: 'backoffice' | 'investor') =>
      (
        value(await getSubscription(kit.db, await kit.rights(userId, audience), order.id)) as {
          fileGate?: string
        }
      ).fileGate
    expect(await gateOf(PEOPLE.middle, 'backoffice')).toBe('passed')
    const hit = await pendingHit()
    // BO-21's header: the middle office reads the gate as in progress, never the match itself;
    // the client is told nothing of it.
    expect(await gateOf(PEOPLE.middle, 'backoffice')).toBe('in_progress')
    expect(await gateOf(PEOPLE.client, 'investor')).toBe(undefined)
    const payment = value(await simulateIncoming(kit.db, await kit.middle(), order.id, 'exact'))
    expect([payment.status, await statusOf(order.id)]).toEqual(['matched', 'approved'])
    const [held] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, order.id),
          eq(t.timelineEvent.action, 'subscription.funding_held'),
        ),
      )
    expect([held?.visibleToClient, (held?.after as { gate?: string })?.gate]).toEqual([
      'no',
      'investor_file',
    ])
    expect((await openTasks(order.id, FUNDING_HELD_TASK)).length).toBe(1)
    value(await decideHit(kit.db, await kit.compliance(), hit, 'cleared', 'Homonyme écarté'))
    expect(await statusOf(order.id)).toBe('funded')
    expect((await openTasks(order.id, FUNDING_HELD_TASK)).length).toBe(0)
    expect(await gateOf(PEOPLE.middle, 'backoffice')).toBe('passed')
  })

  it('tells every state of the file to who reads the file, and traces the read', async () => {
    const order = await approvedOrder()
    const fileId = seedId('investor_file', 'client-1')
    const [before] = await kit.db
      .select({ status: t.investorFile.status })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, fileId))
    const gate = async (userId: string) =>
      (
        value(await getSubscription(kit.db, await kit.rights(userId, 'backoffice'), order.id)) as {
          fileGate?: string
        }
      ).fileGate
    try {
      for (const [status, expected] of [
        ['draft', 'to_do'],
        ['submitted', 'to_do'],
        ['in_review', 'in_progress'],
        ['info_requested', 'in_progress'],
        ['restricted', 'in_progress'],
        ['rejected', 'refused'],
        // A file whose update is due still passes the gate (fileApproved), as an approved one.
        ['update_due', 'passed'],
        ['approved', 'passed'],
      ] as const) {
        await kit.db.update(t.investorFile).set({ status }).where(eq(t.investorFile.id, fileId))
        expect(await gate(PEOPLE.middle), status).toBe(expected)
      }
      // Sales does not read the file: the field is left out, also while the holder has none.
      expect(await gate(PEOPLE.sales)).toBe(undefined)
      await kit.db
        .update(t.investorFile)
        .set({ isCurrent: null })
        .where(eq(t.investorFile.id, fileId))
      try {
        expect([await gate(PEOPLE.middle), await gate(PEOPLE.sales)]).toEqual(['to_do', undefined])
      } finally {
        await kit.db
          .update(t.investorFile)
          .set({ isCurrent: 'yes' })
          .where(eq(t.investorFile.id, fileId))
      }
      const traces = await kit.db
        .select({ actor: t.timelineEvent.actorUserId })
        .from(t.timelineEvent)
        .where(and(eq(t.timelineEvent.subjectId, fileId), eq(t.timelineEvent.action, 'staff.read')))
      expect(traces.some((l) => l.actor === PEOPLE.middle)).toBe(true)
      expect(traces.some((l) => l.actor === PEOPLE.sales)).toBe(false)
    } finally {
      await kit.db
        .update(t.investorFile)
        .set({ status: before?.status ?? 'approved' })
        .where(eq(t.investorFile.id, fileId))
    }
  })

  it('does not release an order that holds less than it asks', async () => {
    const order = await approvedOrder()
    const hit = await pendingHit()
    const part = value(
      await simulateIncoming(kit.db, await kit.middle(), order.id, 'exact', 1_500_000),
    )
    value(await matchManually(kit.db, await kit.middle(), part.id, 'Premier virement'))
    // Not held by the possible match: it is not paid yet.
    expect((await openTasks(order.id, FUNDING_HELD_TASK)).length).toBe(0)
    value(await decideHit(kit.db, await kit.compliance(), hit, 'cleared', 'Homonyme écarté'))
    expect(await statusOf(order.id)).toBe('approved')
    value(await simulateIncoming(kit.db, await kit.middle(), order.id, 'exact'))
    expect(await statusOf(order.id)).toBe('funded')
  })

  it('holds an order paid by two transfers the same way', async () => {
    const order = await approvedOrder()
    const part = value(
      await simulateIncoming(kit.db, await kit.middle(), order.id, 'exact', 1_500_000),
    )
    const hit = await pendingHit()
    value(await simulateIncoming(kit.db, await kit.middle(), order.id, 'exact'))
    value(await matchManually(kit.db, await kit.middle(), part.id, 'Premier virement'))
    expect(await statusOf(order.id)).toBe('approved')
    expect((await openTasks(order.id, FUNDING_HELD_TASK)).length).toBe(1)
    value(await decideHit(kit.db, await kit.compliance(), hit, 'cleared', 'Homonyme écarté'))
    expect(await statusOf(order.id)).toBe('funded')
  })

  it('holds an order whose surplus was refunded, and leaves no surplus task on it', async () => {
    const order = await approvedOrder()
    const over = value(
      await simulateIncoming(kit.db, await kit.middle(), order.id, 'exact', 3_000_000),
    )
    value(await matchManually(kit.db, await kit.middle(), over.id, 'Virement conservé'))
    expect((await openTasks(order.id, REFUND_SURPLUS_TASK)).length).toBe(1)
    const hit = await pendingHit()
    value(await refundSurplus(kit.db, await kit.middle(), order.id, 'Trop-perçu'))
    // Paid, and held by the possible match: the refund is done, its task is not left open.
    expect(await statusOf(order.id)).toBe('approved')
    expect((await openTasks(order.id, REFUND_SURPLUS_TASK)).length).toBe(0)
    expect((await openTasks(order.id, FUNDING_HELD_TASK)).length).toBe(1)
    value(await decideHit(kit.db, await kit.compliance(), hit, 'cleared', 'Homonyme écarté'))
    expect(await statusOf(order.id)).toBe('funded')
  })

  it('returns what an order still holds when it ends after a surplus was refunded', async () => {
    const order = await approvedOrder()
    // Two transfers of 15 000 € on 25 000 €: the second brings 5 000 € too many.
    const first = value(
      await simulateIncoming(kit.db, await kit.middle(), order.id, 'exact', 1_500_000),
    )
    const second = value(
      await simulateIncoming(kit.db, await kit.middle(), order.id, 'exact', 1_500_000),
    )
    value(await matchManually(kit.db, await kit.middle(), first.id, 'Premier virement'))
    value(await matchManually(kit.db, await kit.middle(), second.id, 'Second virement'))
    const hit = await pendingHit()
    const refund = value(await refundSurplus(kit.db, await kit.middle(), order.id, 'Trop-perçu'))
    expect(await statusOf(order.id)).toBe('approved')
    // Held by the possible match, the order is cancelled: 25 000 € are still held, not 30 000 €.
    value(
      await act(kit.db, await kit.middle(), order.id, 'cancel', {
        reason: 'Demande du client',
        sharedReason: 'Annulée à sa demande.',
      }),
    )
    const returned = async (paymentId: string) =>
      (
        await kit.db
          .select({ after: t.timelineEvent.after })
          .from(t.timelineEvent)
          .where(
            and(
              eq(t.timelineEvent.subjectId, paymentId),
              eq(t.timelineEvent.action, 'payment.refunded'),
            ),
          )
      ).map((line) => line.after)
    // The refund was taken from the second transfer, the last matched: 10 000 € of it are left
    // to return, and the whole first one.
    expect([
      await returned(first.id),
      await returned(second.id),
      await returned(refund.id),
    ]).toEqual([
      [{ status: 'refunded', amount: 1_500_000 }],
      [{ status: 'refunded', amount: 1_000_000 }],
      [],
    ])
    const lines = await kit.db
      .select()
      .from(t.payment)
      .where(eq(t.payment.subscriptionId, order.id))
      .orderBy(t.payment.createdAt, t.payment.reference)
    expect(lines.map((p) => [p.direction, p.status, p.expectedAmount, p.receivedAmount])).toEqual([
      ['incoming', 'refunded', 2_500_000, 1_500_000],
      ['incoming', 'refunded', 1_000_000, 1_500_000],
      ['outgoing', 'refunded', 500_000, null],
    ])
    // Nothing is shown as still to be paid on an order that has ended.
    const read = value(await getSubscription(kit.db, (await kit.middle()).rights, order.id))
    expect([read.status, read.funds]).toEqual(['cancelled', null])
    value(await decideHit(kit.db, await kit.compliance(), hit, 'cleared', 'Homonyme écarté'))
  })

  it('returns to each transfer what it still holds, a refund taken off the one it came from', async () => {
    const order = await approvedOrder()
    // 15 000 € to check, then 30 000 € on the 10 000 € still expected.
    const first = value(
      await simulateIncoming(kit.db, await kit.middle(), order.id, 'exact', 1_500_000),
    )
    const second = value(
      await simulateIncoming(kit.db, await kit.middle(), order.id, 'exact', 3_000_000),
    )
    // The second is kept: 5 000 € too many, refunded from it while the first is still to check.
    value(await matchManually(kit.db, await kit.middle(), second.id, 'Second virement'))
    const refund = value(await refundSurplus(kit.db, await kit.middle(), order.id, 'Trop-perçu'))
    expect(refund.expectedAmount).toBe(500_000)
    // The first is kept after the refund: it is now the last transfer matched.
    value(await matchManually(kit.db, await kit.middle(), first.id, 'Premier virement'))
    expect(await statusOf(order.id)).toBe('approved')
    value(
      await act(kit.db, await kit.middle(), order.id, 'cancel', {
        reason: 'Demande du client',
        sharedReason: 'Annulée à sa demande.',
      }),
    )
    const returned = await kit.db
      .select({ paymentId: t.timelineEvent.subjectId, after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, 'payment.refunded'))
    const amountOf = (paymentId: string) =>
      returned.filter((line) => line.paymentId === paymentId).map((line) => line.after?.amount)
    // The refund came from the second transfer: 25 000 € of it are returned, and the whole first.
    expect([amountOf(first.id), amountOf(second.id)]).toEqual([[1_500_000], [2_500_000]])
  })

  it('keeps centralisation from issuing the units of a funded order', async () => {
    const order = await approvedOrder()
    value(await simulateIncoming(kit.db, await kit.middle(), order.id, 'exact'))
    expect(await statusOf(order.id)).toBe('funded')
    const hit = await pendingHit()
    const [nav] = await kit.db
      .select({ date: t.nav.date })
      .from(t.nav)
      .where(eq(t.nav.shareClassId, VCE3_A))
      .orderBy(desc(t.nav.date))
      .limit(1)
    const cutOffDate = nav?.date as string
    const during = value(
      await centralise(kit.db, await kit.middle(), memoryStorage(), {
        shareClassId: VCE3_A,
        cutOffDate,
      }),
    )
    expect([
      during.issued.some((i) => i.subscriptionId === order.id),
      during.held.includes(order.id),
      await statusOf(order.id),
    ]).toEqual([false, true, 'funded'])
    value(await decideHit(kit.db, await kit.compliance(), hit, 'cleared', 'Homonyme écarté'))
    const after = value(
      await centralise(kit.db, await kit.middle(), memoryStorage(), {
        shareClassId: VCE3_A,
        cutOffDate,
      }),
    )
    expect(after.issued.some((i) => i.subscriptionId === order.id)).toBe(true)
  })

  it('keeps centralisation from issuing units on a sum that is not what the order asks', async () => {
    const order = await approvedOrder()
    const payment = value(await simulateIncoming(kit.db, await kit.middle(), order.id, 'exact'))
    expect(await statusOf(order.id)).toBe('funded')
    const received = (receivedAmount: number) =>
      kit.db.update(t.payment).set({ receivedAmount }).where(eq(t.payment.id, payment.id))
    const [nav] = await kit.db
      .select({ date: t.nav.date })
      .from(t.nav)
      .where(eq(t.nav.shareClassId, VCE3_A))
      .orderBy(desc(t.nav.date))
      .limit(1)
    const run = async () =>
      value(
        await centralise(kit.db, await kit.middle(), memoryStorage(), {
          shareClassId: VCE3_A,
          cutOffDate: nav?.date as string,
        }),
      )
    // A funded order that holds less than it asks: a line written by the test, as no step of
    // the code leaves one so.
    await received(2_400_000)
    const during = await run()
    expect([
      during.issued.some((i) => i.subscriptionId === order.id),
      during.held.includes(order.id),
      await statusOf(order.id),
    ]).toEqual([false, true, 'funded'])
    await received(2_500_000)
    expect((await run()).issued.some((i) => i.subscriptionId === order.id)).toBe(true)
  })
})

describe('a manual match', () => {
  it('applies to a payment in mismatch only, with a reason, by the middle office', async () => {
    const order = await approvedOrder()
    const expected = await expectedPayment(order.id)
    expect(
      refusal(await matchManually(kit.db, await kit.middle(), expected?.id as string, 'Vu')),
    ).toMatchObject({ error: 'wrong_status', current: 'expected' })
    const mismatch = value(
      await simulateIncoming(kit.db, await kit.middle(), order.id, 'wrong_amount'),
    )
    expect(
      refusal(await matchManually(kit.db, await kit.middle(), mismatch.id, ' ')),
    ).toMatchObject({ fields: { reason: 'required' } })
    for (const writer of [kit.adviser, kit.client, kit.compliance]) {
      const refused = refusal(await matchManually(kit.db, await writer(), mismatch.id, 'Vu'))
      expect(refused !== 'ok' && [403, 404].includes(refused.status)).toBe(true)
    }
    const matched = value(
      await matchManually(kit.db, await kit.middle(), mismatch.id, 'Écart de frais bancaires'),
    )
    expect([matched.status, typeof matched.matchedBy === 'string']).toEqual(['matched', true])
    const [line] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, mismatch.id),
          eq(t.timelineEvent.action, 'payment.matched_by_hand'),
        ),
      )
    expect([line?.reason, line?.before, line?.after]).toEqual([
      'Écart de frais bancaires',
      { status: 'mismatch', reason: 'amount' },
      { status: 'matched', expectedAmount: 2_500_000, receivedAmount: 2_490_000 },
    ])
    // Kept for what it brought: the 100 € missing are expected, and fund the order.
    expect(await statusOf(order.id)).toBe('approved')
    expect((await expectedPayment(order.id))?.expectedAmount).toBe(10_000)
    value(await simulateIncoming(kit.db, await kit.middle(), order.id, 'exact'))
    expect(await statusOf(order.id)).toBe('funded')
  })

  it('is refused on a rejected payment', async () => {
    const order = await approvedOrder()
    const mismatch = value(
      await simulateIncoming(kit.db, await kit.middle(), order.id, 'other_payer'),
    )
    value(await sendBack(mismatch.id, 'Payeur tiers'))
    // Another payer's payment is compliance's to accept: once sent back, it no longer is.
    const evidence = await kit.personalDocument()
    expect(
      refusal(await matchManually(kit.db, await kit.compliance(), mismatch.id, 'Vu', evidence)),
    ).toMatchObject({ error: 'wrong_status', current: 'rejected' })
    expect(await statusOf(order.id)).toBe('approved')
  })
})

describe('a payment from a payer other than the holder (BO-80)', () => {
  const tasks = async (userId: string, paymentId: string) =>
    value(await listTasks(kit.db, await kit.rights(userId, 'backoffice')))
      .filter((task) => task.paymentId === paymentId)
      .map((task) => task.kind)

  it('takes the name the transfer arrives with, and the tolerance on it is a parameter', async () => {
    const order = await approvedOrder()
    // Another payer, by the name the middle office typed.
    const other = value(
      await simulateIncoming(kit.db, await kit.middle(), order.id, 'exact', null, 'Jean Martin'),
    )
    expect([other.status, other.mismatchReason, other.payerName]).toEqual([
      'mismatch',
      'payer',
      'Jean Martin',
    ])
    value(await sendBack(other.id, 'Payeur tiers'))
    const [holder] = await kit.db
      .select({ last: t.person.lastName, first: t.person.firstNames })
      .from(t.holder)
      .innerJoin(t.person, eq(t.person.id, t.holder.personId))
      .where(eq(t.holder.id, order.holderId as string))
    const written = `${holder?.first} ${holder?.last}`
    const typed = `${holder?.last.toUpperCase()}, ${holder?.first}`
    // Seeded `same_words` (BO-94, the owner's choice of 29 November 2026): the holder's name in
    // capitals and in another order pays, as the name as written does.
    const loose = value(
      await simulateIncoming(kit.db, await kit.middle(), order.id, 'exact', null, typed),
    )
    expect([loose.status, loose.payerName]).toEqual(['matched', typed])
    // An administrator sets `exact`: the holder's name in another form is then another payer,
    // and the name as written is the holder; the parameter takes no other value.
    const admin = kit.as(PEOPLE.admin, 'backoffice')
    expect(
      refusal(await updateParameter(kit.db, await admin, PAYER_NAME_PARAMETER, 'initials')),
    ).toMatchObject({ fields: { value: 'same_words|exact' } })
    value(await updateParameter(kit.db, await admin, PAYER_NAME_PARAMETER, 'exact'))
    try {
      const strictOrder = await approvedOrder()
      const strict = value(
        await simulateIncoming(kit.db, await kit.middle(), strictOrder.id, 'exact', null, typed),
      )
      expect([strict.status, strict.mismatchReason]).toEqual(['mismatch', 'payer'])
      value(await sendBack(strict.id, 'Payeur tiers'))
      const own = value(
        await simulateIncoming(kit.db, await kit.middle(), strictOrder.id, 'exact', null, written),
      )
      expect([own.status, own.payerName]).toEqual(['matched', written])
    } finally {
      value(await updateParameter(kit.db, await admin, PAYER_NAME_PARAMETER, 'same_words'))
    }
  })

  it('refuses a payer’s name on a debit, or one that is no name', async () => {
    const order = await approvedOrder()
    for (const [scenario, name, field] of [
      ['debit_collected', 'Jean Martin', 'transfer_only'],
      ['other_payer', 'Jean Martin', 'with_other_payer'],
      ['exact', '   ', 'invalid'],
      ['exact', ',,, -', 'invalid'],
      ['exact', 'x'.repeat(71), 'invalid'],
    ] as const) {
      expect(
        refusal(await simulateIncoming(kit.db, await kit.middle(), order.id, scenario, null, name)),
        name,
      ).toMatchObject({ error: 'invalid', fields: { payerName: field } })
    }
    // Seventy characters, the SEPA length of a payer's name, are a name.
    const long = value(
      await simulateIncoming(kit.db, await kit.middle(), order.id, 'exact', null, 'x'.repeat(70)),
    )
    expect(long.payerName).toBe('x'.repeat(70))
  })

  it('is never matched by the middle office alone', async () => {
    const order = await approvedOrder()
    const mismatch = value(
      await simulateIncoming(kit.db, await kit.middle(), order.id, 'other_payer'),
    )
    const evidence = await kit.personalDocument(CLIENT_HOLDER, 'payer_declaration')
    expect(
      refusal(await matchManually(kit.db, await kit.middle(), mismatch.id, 'Vu', evidence)),
    ).toMatchObject({ status: 403 })
    for (const writer of [kit.adviser, kit.client]) {
      const refused = refusal(
        await matchManually(kit.db, await writer(), mismatch.id, 'Vu', evidence),
      )
      expect(refused !== 'ok' && [403, 404].includes(refused.status)).toBe(true)
    }
    expect(await statusOf(order.id)).toBe('approved')
    // Compliance's task alone: the middle office sends it back once compliance refused the payer
    // (#897, D3 v205), so it is given no task it cannot act on yet.
    expect(await tasks(PEOPLE.middle, mismatch.id)).toEqual([])
    expect(await tasks(PEOPLE.compliance, mismatch.id)).toEqual([ACCEPT_PAYER_TASK])
  })

  it('goes back by the middle office once compliance refused the payer, never before (#897)', async () => {
    const order = await approvedOrder()
    const mismatch = value(
      await simulateIncoming(kit.db, await kit.middle(), order.id, 'other_payer'),
    )
    // Before compliance decides, the middle office cannot send it back.
    expect(
      refusal(await rejectPayment(kit.db, await kit.middle(), mismatch.id, 'Payeur tiers')),
    ).toMatchObject({ status: 409, error: 'gate', gate: 'payer_to_check' })
    // Refusing is compliance's, with a reason; not the middle office's.
    expect(
      refusal(await refusePayer(kit.db, await kit.middle(), mismatch.id, 'Non')),
    ).toMatchObject({ status: 403 })
    expect(
      refusal(await refusePayer(kit.db, await kit.compliance(), mismatch.id, ' ')),
    ).toMatchObject({ fields: { reason: 'required' } })
    value(await refusePayer(kit.db, await kit.compliance(), mismatch.id, 'Aucune pièce'))
    expect(await tasks(PEOPLE.compliance, mismatch.id)).toEqual([])
    expect(await tasks(PEOPLE.middle, mismatch.id)).toEqual([RETURN_TRANSFER_TASK])
    // Refused once, the payer is neither refused again nor accepted after.
    expect(
      refusal(await refusePayer(kit.db, await kit.compliance(), mismatch.id, 'Encore')),
    ).toMatchObject({ error: 'wrong_status', current: 'payer_refused' })
    const evidence = await kit.personalDocument(CLIENT_HOLDER, 'payer_declaration')
    expect(
      refusal(await matchManually(kit.db, await kit.compliance(), mismatch.id, 'Vu', evidence)),
    ).toMatchObject({ error: 'wrong_status', current: 'payer_refused' })
    // The line is the staff's: its reason is never the client's to read.
    const [line] = await kit.db
      .select({ reason: t.timelineEvent.reason, visible: t.timelineEvent.visibleToClient })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, mismatch.id),
          eq(t.timelineEvent.action, 'payment.payer_refused'),
        ),
      )
    expect([line?.reason, line?.visible]).toEqual(['Aucune pièce', 'no'])
    // The back office reads the decision on the payment; the client's portal never does.
    const staff = value(await listPayments(kit.db, (await kit.middle()).rights, order.id))
    expect(staff.find((p) => p.id === mismatch.id)).toMatchObject({
      payerDecision: { decision: 'refused', reason: 'Aucune pièce' },
    })
    const client = value(await listPayments(kit.db, (await kit.client()).rights, order.id))
    expect(client.some((p) => 'payerDecision' in p)).toBe(false)
    // Nor the adviser's: compliance's reason is staff only.
    const adviser = value(await listPayments(kit.db, (await kit.adviser()).rights, order.id))
    expect(adviser.some((p) => 'payerDecision' in p || 'matchedBy' in p)).toBe(false)
    value(await rejectPayment(kit.db, await kit.middle(), mismatch.id, 'Payeur refusé'))
    expect(await tasks(PEOPLE.middle, mismatch.id)).toEqual([])
    expect((await expectedPayment(order.id))?.expectedAmount).toBe(2_500_000)
  })

  it('is accepted by compliance, with a reason and a document of the holder', async () => {
    const order = await approvedOrder()
    const mismatch = value(
      await simulateIncoming(kit.db, await kit.middle(), order.id, 'other_payer'),
    )
    const accept = async (reason: string, documentId?: string) =>
      matchManually(kit.db, await kit.compliance(), mismatch.id, reason, documentId)
    expect(refusal(await accept(' '))).toMatchObject({ fields: { reason: 'required' } })
    expect(refusal(await accept('Entité du groupe déclarée'))).toMatchObject({
      fields: { documentId: 'required' },
    })
    // No evidence: a document of another holder, a document of the holder's investor file, a
    // personal document since deleted, and what is not the identifier of a document.
    const foreign = await kit.personalDocument(seedId('holder', 'lp3-entity'), 'other')
    const [kyc] = await kit.db
      .insert(t.document)
      .values({
        class: 'kyc',
        category: 'identity',
        title: 'Document de démonstration',
        storageKey: `test/kyc-${Math.random()}.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: 1,
        sha256: '0'.repeat(64),
        source: 'test',
        holderId: CLIENT_HOLDER,
        investorFileId: seedId('investor_file', 'client-1'),
        visibility: 'holder',
      })
      .returning({ id: t.document.id })
    const deleted = await kit.personalDocument(CLIENT_HOLDER, 'payer_declaration')
    await kit.db.update(t.document).set({ deletedAt: new Date() }).where(eq(t.document.id, deleted))
    for (const none of [foreign, kyc?.id as string, deleted, 'not-a-document']) {
      expect(refusal(await accept('Entité du groupe déclarée', none))).toMatchObject({
        status: 400,
        fields: { documentId: 'unknown' },
      })
    }
    expect(await statusOf(order.id)).toBe('approved')
    const evidence = await kit.personalDocument(CLIENT_HOLDER, 'payer_declaration')
    const matched = value(await accept('Entité du groupe déclarée', evidence))
    expect([matched.status, matched.matchedBy]).toEqual(['matched', PEOPLE.compliance])
    const [line] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, mismatch.id),
          eq(t.timelineEvent.action, 'payment.payer_accepted'),
        ),
      )
    expect(line?.reason).toBe('Entité du groupe déclarée')
    expect([line?.before, line?.after]).toEqual([
      { status: 'mismatch', reason: 'payer' },
      {
        status: 'matched',
        expectedAmount: 2_500_000,
        receivedAmount: 2_500_000,
        evidenceDocumentId: evidence,
      },
    ])
    expect(await statusOf(order.id)).toBe('funded')
    expect(await tasks(PEOPLE.middle, mismatch.id)).toEqual([])
    expect(await tasks(PEOPLE.compliance, mismatch.id)).toEqual([])
  })

  it('asks the right of the payment as locked, not as read before its reason was written', async () => {
    const order = await approvedOrder()
    const expected = await expectedPayment(order.id)
    const waiting = async (count: number) => {
      for (let tries = 0; tries < 100; tries++) {
        const rows = await kit.db.execute(
          sql`SELECT 1 FROM pg_stat_activity
              WHERE datname = current_database() AND wait_event_type = 'Lock'`,
        )
        if (rows.rows.length >= count) return
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
      throw new Error(`${count} sessions never waited on the order`)
    }
    // A third session holds the order's row; the money arrives from another payer, then the
    // middle office's match of the payment still `expected` queues behind it.
    let release = () => {}
    let held = () => {}
    const isHeld = new Promise<void>((resolve) => {
      held = resolve
    })
    const holder = kit.db.transaction(async (tx) => {
      await tx.select().from(t.subscription).where(eq(t.subscription.id, order.id)).for('update')
      held()
      await new Promise<void>((resolve) => {
        release = resolve
      })
    })
    await isHeld
    const arrives = simulateIncoming(kit.db, await kit.middle(), order.id, 'other_payer')
    await waiting(1)
    const matches = matchManually(kit.db, await kit.middle(), expected?.id as string, 'Vu')
    await waiting(2)
    release()
    await holder
    expect(value(await arrives).status).toBe('mismatch')
    expect(refusal(await matches)).toMatchObject({ status: 403 })
    const [after] = await kit.db
      .select({ status: t.payment.status })
      .from(t.payment)
      .where(eq(t.payment.id, expected?.id as string))
    expect([after?.status, await statusOf(order.id)]).toEqual(['mismatch', 'approved'])
  })

  it('gets its tasks back when the order is taken back and approved again', async () => {
    const order = await approvedOrder()
    const mismatch = value(
      await simulateIncoming(kit.db, await kit.middle(), order.id, 'other_payer'),
    )
    value(
      await act(kit.db, await kit.middle(), order.id, 'take_over', {
        to: 'under_review',
        reason: 'Correction demandée',
      }),
    )
    expect(await tasks(PEOPLE.compliance, mismatch.id)).toEqual([])
    // Taken back, the payer is not compliance's to refuse: no task the middle office cannot act on.
    expect(
      refusal(await refusePayer(kit.db, await kit.compliance(), mismatch.id, 'Aucune pièce')),
    ).toMatchObject({ status: 409, error: 'wrong_status' })
    expect(await tasks(PEOPLE.middle, mismatch.id)).toEqual([])
    expect(value(await kit.check(await kit.middle(), order.id)).status).toBe('approved')
    expect(await tasks(PEOPLE.middle, mismatch.id)).toEqual([])
    expect(await tasks(PEOPLE.compliance, mismatch.id)).toEqual([ACCEPT_PAYER_TASK])
  })

  it('counts for what it brought when the order asks more since it arrived', async () => {
    const order = await approvedOrder()
    const mismatch = value(
      await simulateIncoming(kit.db, await kit.middle(), order.id, 'other_payer'),
    )
    // The order goes back, takes an entry fee, and is signed and approved again: it now asks
    // 25 250 €, and 25 000 € arrived.
    value(
      await act(kit.db, await kit.middle(), order.id, 'take_over', {
        to: 'awaiting_investor',
        reason: 'Correction demandée',
      }),
    )
    value(await fill(kit.db, await kit.adviser(), order.id, { entryFeeBp: 100 }))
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
    // The transfer to check counts: the 250 € of the fee alone are expected.
    expect((await expectedPayment(order.id))?.expectedAmount).toBe(25_000)
    // Compliance accepts its payer. The transfer no longer brings what the order asks: its
    // amount is the middle office's, which keeps it. The order waits for the difference.
    const evidence = await kit.personalDocument(CLIENT_HOLDER, 'payer_declaration')
    const accepted = value(
      await matchManually(kit.db, await kit.compliance(), mismatch.id, 'Vu', evidence),
    )
    expect([accepted.status, accepted.mismatchReason]).toEqual(['mismatch', 'amount'])
    const kept = value(
      await matchManually(kit.db, await kit.middle(), mismatch.id, 'Montant conservé'),
    )
    expect([kept.status, await statusOf(order.id)]).toEqual(['matched', 'approved'])
    expect((await expectedPayment(order.id))?.expectedAmount).toBe(25_000)
    value(await simulateIncoming(kit.db, await kit.middle(), order.id, 'exact'))
    expect(await statusOf(order.id)).toBe('funded')
  })

  it('makes the order expect its whole amount once it is sent back', async () => {
    const order = await approvedOrder()
    const mismatch = value(
      await simulateIncoming(kit.db, await kit.middle(), order.id, 'other_payer'),
    )
    expect(await expectedPayment(order.id)).toBeUndefined()
    value(await sendBack(mismatch.id, 'Payeur tiers'))
    expect((await expectedPayment(order.id))?.expectedAmount).toBe(2_500_000)
  })

  it('leaves no task on the payment once it is sent back, or accepted while a gate holds', async () => {
    const sentBack = await approvedOrder()
    const first = value(
      await simulateIncoming(kit.db, await kit.middle(), sentBack.id, 'other_payer'),
    )
    value(await sendBack(first.id, 'Payeur tiers'))
    expect(await tasks(PEOPLE.middle, first.id)).toEqual([])
    expect(await tasks(PEOPLE.compliance, first.id)).toEqual([])

    const held = await approvedOrder()
    const second = value(await simulateIncoming(kit.db, await kit.middle(), held.id, 'other_payer'))
    const hit = await pendingHit()
    const evidence = await kit.personalDocument(CLIENT_HOLDER, 'payer_declaration')
    value(
      await matchManually(kit.db, await kit.compliance(), second.id, 'Entité déclarée', evidence),
    )
    expect(await statusOf(held.id)).toBe('approved')
    expect(await tasks(PEOPLE.middle, second.id)).toEqual([FUNDING_HELD_TASK])
    expect(await tasks(PEOPLE.compliance, second.id)).toEqual([])
    value(await decideHit(kit.db, await kit.compliance(), hit, 'cleared', 'Homonyme écarté'))
    expect(await statusOf(held.id)).toBe('funded')
  })

  it('leaves the wrong amount to the middle office, and its task to it alone', async () => {
    const order = await approvedOrder()
    const mismatch = value(
      await simulateIncoming(kit.db, await kit.middle(), order.id, 'wrong_amount'),
    )
    expect(await tasks(PEOPLE.compliance, mismatch.id)).toEqual([])
    const evidence = await kit.personalDocument(CLIENT_HOLDER, 'payer_declaration')
    expect(
      refusal(await matchManually(kit.db, await kit.compliance(), mismatch.id, 'Vu', evidence)),
    ).toMatchObject({ status: 403 })
    // Nor is the payer of a wrong amount compliance's to refuse (#897).
    expect(
      refusal(await refusePayer(kit.db, await kit.compliance(), mismatch.id, 'Aucune pièce')),
    ).toMatchObject({ status: 409, error: 'wrong_status' })
    expect(await tasks(PEOPLE.middle, mismatch.id)).toEqual([MISMATCH_TASK])
    value(await matchManually(kit.db, await kit.middle(), mismatch.id, 'Frais bancaires'))
    expect(await tasks(PEOPLE.middle, mismatch.id)).toEqual([])
    expect(await statusOf(order.id)).toBe('approved')
  })
})
