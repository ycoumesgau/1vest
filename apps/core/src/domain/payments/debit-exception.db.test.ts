import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { getSubscription } from '../reads'
import { shareClassId } from '../seed/funds'
import {
  acceptDeclarations,
  act,
  createDraft,
  DECLARATION_GROUPS,
  deleteDraft,
  fill,
  openKid,
} from '../subscriptions/service'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { DEBIT_THRESHOLD_DEFAULT } from './debit'
import { askDebitException, decideDebitException } from './exception'
import { simulateIncoming } from './service'

/**
 * A direct debit above the threshold (the owner, 2026-11-28, issue 82): asked by the middle
 * office with a reason, decided by another person from compliance; approved, it opens the debit
 * up to the total asked, and the client still signs the mandate.
 */
let kit: Kit
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
const DEBIT = { paymentMethod: 'direct_debit' }
/** 60 000 €: 10 000 € above the default threshold. */
const ABOVE = 6_000_000

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const middle = () => kit.as(PEOPLE.middle, 'backoffice')
const compliance = () => kit.as(PEOPLE.compliance, 'backoffice')
const ask = async (id: string, reason: string | null = 'Accord du client par téléphone') =>
  askDebitException(kit.db, await middle(), id, reason)
const decide = async (
  id: string,
  decision: 'approve' | 'refuse',
  reason?: string,
  who = PEOPLE.compliance,
) => decideDebitException(kit.db, await kit.as(who, 'backoffice'), id, { decision, reason })
const read = async (
  id: string,
  user = PEOPLE.middle,
  audience: 'backoffice' | 'investor' | 'partner' = 'backoffice',
) => value(await getSubscription(kit.db, await kit.rights(user, audience), id))
const openTasks = async (subscriptionId: string) =>
  (
    await kit.db
      .select({ kind: t.task.kind, role: t.task.role })
      .from(t.task)
      .where(and(eq(t.task.subscriptionId, subscriptionId), eq(t.task.status, 'open')))
  ).map((task) => `${task.role}:${task.kind}`)
const exceptionsOf = async (id: string) =>
  (
    await kit.db
      .select()
      .from(t.debitException)
      .where(eq(t.debitException.subscriptionId, id))
      .orderBy(t.debitException.createdAt)
  ).map((e) => [e.decision, e.endedAs, e.total])
const history = async (subjectId: string, action: string) =>
  (
    await kit.db
      .select({ after: t.timelineEvent.after, reason: t.timelineEvent.reason })
      .from(t.timelineEvent)
      .where(and(eq(t.timelineEvent.subjectId, subjectId), eq(t.timelineEvent.action, action)))
  ).map((e) => e.after)

/** An advised order of client 1 for this amount, sent to the client: `awaiting_investor`. */
async function sentOrder(amount = ABOVE) {
  const draft = value(
    await createDraft(kit.db, await kit.adviser(), {
      holderId: CLIENT_HOLDER,
      shareClassId: VCE3_A,
      amount,
      entryFeeBp: 0,
    }),
  )
  return value(await act(kit.db, await kit.adviser(), draft.id, 'send_to_client'))
}
/** The rest of the journey, with these answers, up to the client's signature. */
async function signedFrom(id: string, answers: Record<string, unknown>) {
  value(await fill(kit.db, await kit.client(), id, { answers }))
  value(await act(kit.db, await kit.client(), id, 'complete'))
  value(
    await act(kit.db, await kit.adviser(), id, 'attest', {
      reportDocumentId: await kit.personalDocument(),
    }),
  )
  value(await openKid(kit.db, await kit.client(), id, '2026-02'))
  value(await acceptDeclarations(kit.db, await kit.client(), id, DECLARATION_GROUPS))
  return value(await kit.sign(await kit.client(), id))
}

describe('a direct debit above the threshold', () => {
  it('is asked by the middle office alone, with a reason, on a retail order above the threshold', async () => {
    const order = await sentOrder()
    // Nobody else asks it: not the adviser, not the client, not compliance.
    for (const who of [
      await kit.adviser(),
      await kit.client(),
      await compliance(),
      await kit.as(PEOPLE.admin, 'backoffice'),
    ]) {
      expect(refusal(await askDebitException(kit.db, who, order.id, 'Accord'))).toMatchObject({
        status: 403,
      })
    }
    expect(refusal(await ask(order.id, '  '))).toMatchObject({ fields: { reason: 'required' } })
    // At or below the threshold there is nothing to ask.
    const within = await sentOrder(DEBIT_THRESHOLD_DEFAULT)
    expect(refusal(await ask(within.id))).toMatchObject({
      fields: { total: 'within_threshold' },
    })
    // The alert: the threshold and the gap.
    const asked = value(await ask(order.id))
    expect([asked.total, asked.threshold, asked.gap, asked.decision]).toEqual([
      ABOVE,
      DEBIT_THRESHOLD_DEFAULT,
      ABOVE - DEBIT_THRESHOLD_DEFAULT,
      null,
    ])
    expect(await openTasks(order.id)).toEqual(['compliance:debit_exception'])
    expect(await history(order.id, 'subscription.debit_exception_asked')).toEqual([
      { total: ABOVE, threshold: DEBIT_THRESHOLD_DEFAULT },
    ])
    // Asked only, it opens nothing; one at a time.
    expect((await read(order.id)).paymentMethod).toMatchObject({
      method: 'transfer',
      directDebitOffered: false,
      exception: { status: 'asked', total: ABOVE },
    })
    expect(refusal(await ask(order.id))).toMatchObject({ fields: { exception: 'already_open' } })
    // Nor does the filling take a debit on it.
    expect(
      refusal(await fill(kit.db, await kit.client(), order.id, { answers: DEBIT })),
    ).toMatchObject({ fields: { paymentMethod: 'transfer_only' } })
    // The client and the adviser read no exception, nor its lines in the timeline.
    expect((await read(order.id, PEOPLE.client, 'investor')).paymentMethod).toMatchObject({
      exception: null,
    })
    expect((await read(order.id, PEOPLE.adviser, 'partner')).paymentMethod).toMatchObject({
      exception: null,
    })
    const lines = await kit.db
      .select({ visible: t.timelineEvent.visibleToClient })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, order.id),
          eq(t.timelineEvent.action, 'subscription.debit_exception_asked'),
        ),
      )
    expect(lines).toEqual([{ visible: 'no' }])
    // Compliance's task stays open while the order moves to its next owner.
    value(await act(kit.db, await kit.client(), order.id, 'complete'))
    expect(await openTasks(order.id)).toEqual(['compliance:debit_exception'])
  })

  it('is decided by compliance, never by the one who asked, and approved opens the debit to the total asked', async () => {
    const order = await sentOrder()
    value(await ask(order.id))
    expect(refusal(await decide(order.id, 'approve', undefined, PEOPLE.middle))).toMatchObject({
      status: 403,
    })
    expect(refusal(await decide(order.id, 'refuse'))).toMatchObject({
      fields: { reason: 'required' },
    })
    const approved = value(await decide(order.id, 'approve'))
    expect([approved.decision, approved.decidedBy]).toEqual(['approved', PEOPLE.compliance])
    expect(await openTasks(order.id)).toEqual([])
    expect(refusal(await decide(order.id, 'approve'))).toMatchObject({
      fields: { exception: 'none_asked' },
    })
    expect((await read(order.id)).paymentMethod).toMatchObject({
      directDebitOffered: true,
      threshold: DEBIT_THRESHOLD_DEFAULT,
      exception: { status: 'approved', total: ABOVE },
    })
    // The client signs the debit with the form: a mandate of their own, then a debit expected
    // of the whole total once the order is checked.
    const signed = await signedFrom(order.id, DEBIT)
    expect(signed.answers.paymentMethod).toBe('direct_debit')
    const [mandate] = await kit.db
      .select()
      .from(t.mandate)
      .where(eq(t.mandate.subscriptionId, order.id))
    expect(mandate?.endedAt).toBeNull()
    const checked = value(await kit.check(await kit.middle(), order.id))
    expect(checked.status).toBe('approved')
    const [payment] = await kit.db
      .select()
      .from(t.payment)
      .where(eq(t.payment.subscriptionId, order.id))
    expect([payment?.method, payment?.expectedAmount]).toEqual(['direct_debit', ABOVE])
  })

  it('is never decided by the user who asked, whatever roles they hold, and the table refuses it too', async () => {
    const order = await sentOrder()
    // Compliance's user also holds the middle office's role for this test.
    const [role] = await kit.db
      .insert(t.staffRole)
      .values({ userId: PEOPLE.compliance, role: 'middle_office' })
      .returning()
    try {
      value(await askDebitException(kit.db, await compliance(), order.id, 'Accord du client'))
      expect(refusal(await decide(order.id, 'approve'))).toMatchObject({
        fields: { exception: 'asked_by_you' },
      })
      await expect(
        kit.db
          .update(t.debitException)
          .set({ decision: 'approved', decidedBy: PEOPLE.compliance, decidedAt: new Date() })
          .where(eq(t.debitException.subscriptionId, order.id)),
      ).rejects.toThrow()
      // Another compliance user decides it.
      const approved = value(await decide(order.id, 'approve', undefined, PEOPLE.compliance2))
      expect(approved.decision).toBe('approved')
    } finally {
      await kit.db.delete(t.staffRole).where(eq(t.staffRole.id, role?.id as string))
    }
  })

  it('refused, keeps the transfer alone, and may be asked again', async () => {
    const order = await sentOrder()
    value(await ask(order.id))
    const refused = value(await decide(order.id, 'refuse', 'Risque de rejet trop élevé'))
    expect(refused.decision).toBe('refused')
    // The back office reads the refusal and its reason until it asks again.
    expect((await read(order.id)).paymentMethod).toMatchObject({
      directDebitOffered: false,
      exception: {
        status: 'refused',
        total: ABOVE,
        decisionReason: 'Risque de rejet trop élevé',
      },
    })
    expect(
      refusal(await fill(kit.db, await kit.client(), order.id, { answers: DEBIT })),
    ).toMatchObject({ fields: { paymentMethod: 'transfer_only' } })
    value(await ask(order.id, 'Nouvel accord écrit du client'))
    expect((await read(order.id)).paymentMethod).toMatchObject({
      exception: { status: 'asked', reason: 'Nouvel accord écrit du client' },
    })
    expect(await exceptionsOf(order.id)).toEqual([
      ['refused', null, ABOVE],
      [null, null, ABOVE],
    ])
  })

  it('ends when the total rises above it, and not when it falls', async () => {
    const order = await sentOrder()
    value(await ask(order.id))
    value(await decide(order.id, 'approve'))
    value(await fill(kit.db, await kit.client(), order.id, { answers: DEBIT }))
    const lower = value(await fill(kit.db, await kit.adviser(), order.id, { amount: 5_500_000 }))
    expect(lower.answers.paymentMethod).toBe('direct_debit')
    expect(await exceptionsOf(order.id)).toEqual([['approved', null, ABOVE]])
    // The entry fee counts: back to 60 000 €, then 2 % of fee is a total above it.
    value(await fill(kit.db, await kit.adviser(), order.id, { amount: ABOVE }))
    expect(await exceptionsOf(order.id)).toEqual([['approved', null, ABOVE]])
    const fee = await sentOrder()
    value(await ask(fee.id))
    value(await decide(fee.id, 'approve'))
    value(await fill(kit.db, await kit.adviser(), fee.id, { entryFeeBp: 200 }))
    expect(await exceptionsOf(fee.id)).toEqual([['approved', 'total_raised', ABOVE]])
    const raised = value(await fill(kit.db, await kit.adviser(), order.id, { amount: 7_000_000 }))
    expect(raised.answers.paymentMethod).toBe('transfer')
    expect(await exceptionsOf(order.id)).toEqual([['approved', 'total_raised', ABOVE]])
    expect((await read(order.id)).paymentMethod).toMatchObject({
      directDebitOffered: false,
      exception: null,
    })
    // An exception only asked ends the same way, with compliance's task.
    const other = await sentOrder()
    value(await ask(other.id))
    value(await fill(kit.db, await kit.adviser(), other.id, { amount: 7_000_000 }))
    expect(await exceptionsOf(other.id)).toEqual([[null, 'total_raised', ABOVE]])
    expect(await openTasks(other.id)).toEqual([])
  })

  it('is held by its table: a positive total, a decision with its author, no end once refused, one open', async () => {
    const order = await sentOrder()
    const row = {
      subscriptionId: order.id,
      reason: 'Accord',
      askedBy: PEOPLE.middle,
      askedAt: new Date(),
    }
    await expect(kit.db.insert(t.debitException).values({ ...row, total: 0 })).rejects.toThrow()
    await expect(
      kit.db.insert(t.debitException).values({ ...row, total: ABOVE, decision: 'approved' }),
    ).rejects.toThrow()
    const [refused] = await kit.db
      .insert(t.debitException)
      .values({
        ...row,
        total: ABOVE,
        decision: 'refused',
        decidedBy: PEOPLE.compliance,
        decidedAt: new Date(),
      })
      .returning()
    await expect(
      kit.db
        .update(t.debitException)
        .set({ endedAt: new Date(), endedAs: 'order_ended' })
        .where(eq(t.debitException.id, refused?.id as string)),
    ).rejects.toThrow()
    await kit.db.insert(t.debitException).values({ ...row, total: ABOVE })
    await expect(kit.db.insert(t.debitException).values({ ...row, total: ABOVE })).rejects.toThrow()
  })

  it('is never asked on an institutional order, even with its holder chosen', async () => {
    const order = await sentOrder()
    await kit.db
      .update(t.subscription)
      .set({ channel: 'institutional' })
      .where(eq(t.subscription.id, order.id))
    expect(refusal(await ask(order.id))).toMatchObject({
      fields: { paymentMethod: 'transfer_only' },
    })
  })

  it('ends with the order, its task closed', async () => {
    const order = await sentOrder()
    value(await ask(order.id))
    value(
      await act(kit.db, await kit.middle(), order.id, 'cancel', {
        reason: 'Demande du client',
        sharedReason: 'Annulée à sa demande.',
      }),
    )
    expect(await exceptionsOf(order.id)).toEqual([[null, 'order_ended', ABOVE]])
    expect(await openTasks(order.id)).toEqual([])
    expect(refusal(await decide(order.id, 'approve'))).toMatchObject({
      fields: { exception: 'none_asked' },
    })
    expect(refusal(await ask(order.id))).toMatchObject({ error: 'wrong_status' })
  })

  it('ends once the order is funded while only asked, and goes with a draft deleted', async () => {
    const order = await sentOrder()
    await signedFrom(order.id, { paymentMethod: 'transfer' })
    value(await kit.check(await kit.middle(), order.id))
    value(await ask(order.id))
    value(await simulateIncoming(kit.db, await middle(), order.id, 'exact'))
    expect(await exceptionsOf(order.id)).toEqual([[null, 'order_funded', ABOVE]])
    expect((await openTasks(order.id)).includes('compliance:debit_exception')).toBe(false)
    expect((await read(order.id)).paymentMethod).toMatchObject({ exception: null })
    // The middle office's own draft, with its request, is deleted whole.
    const draft = value(
      await createDraft(kit.db, await middle(), {
        holderId: CLIENT_HOLDER,
        shareClassId: VCE3_A,
        amount: ABOVE,
        entryFeeBp: 0,
      }),
    )
    value(await ask(draft.id))
    value(await deleteDraft(kit.db, await middle(), draft.id))
    expect(await exceptionsOf(draft.id)).toEqual([])
  })

  it('leaves each end as it says, for each state, its lines the back office alone reads', async () => {
    /** An order with an exception in this state; `signed`: signed by transfer and checked. */
    async function withException(state: 'asked' | 'approved' | 'refused', signed = false) {
      const order = await sentOrder()
      if (signed) {
        await signedFrom(order.id, { paymentMethod: 'transfer' })
        value(await kit.check(await kit.middle(), order.id))
      }
      value(await ask(order.id))
      if (state === 'approved') value(await decide(order.id, 'approve'))
      if (state === 'refused') value(await decide(order.id, 'refuse', 'Risque'))
      return order.id
    }
    const raise = async (id: string) =>
      value(await fill(kit.db, await kit.adviser(), id, { amount: 7_000_000 }))
    const cancel = async (id: string) =>
      value(
        await act(kit.db, await kit.middle(), id, 'cancel', {
          reason: 'Demande du client',
          sharedReason: 'Annulée à sa demande.',
        }),
      )
    const fund = async (id: string) =>
      value(await simulateIncoming(kit.db, await middle(), id, 'exact'))
    const cases: [
      string,
      'asked' | 'approved' | 'refused',
      boolean,
      (id: string) => Promise<unknown>,
      unknown[],
    ][] = [
      ['asked, total raised', 'asked', false, raise, [null, 'total_raised', ABOVE]],
      ['approved, total raised', 'approved', false, raise, ['approved', 'total_raised', ABOVE]],
      ['asked, order ended', 'asked', false, cancel, [null, 'order_ended', ABOVE]],
      ['approved, order ended', 'approved', false, cancel, ['approved', 'order_ended', ABOVE]],
      ['refused, order ended', 'refused', false, cancel, ['refused', null, ABOVE]],
      ['asked, order funded', 'asked', true, fund, [null, 'order_funded', ABOVE]],
      ['approved, order funded', 'approved', true, fund, ['approved', null, ABOVE]],
    ]
    for (const [name, state, signed, end, row] of cases) {
      const id = await withException(state, signed)
      await end(id)
      expect([name, await exceptionsOf(id)]).toEqual([name, [row]])
      expect([name, (await openTasks(id)).includes('compliance:debit_exception')]).toEqual([
        name,
        false,
      ])
      // Every line of the exception is the back office's alone: the client reads none.
      const lines = await kit.db
        .select({ action: t.timelineEvent.action, visible: t.timelineEvent.visibleToClient })
        .from(t.timelineEvent)
        .where(eq(t.timelineEvent.subjectId, id))
      const ofException = lines.filter((l) => l.action.startsWith('subscription.debit_exception_'))
      expect([name, ofException.length > 0, ofException.every((l) => l.visible === 'no')]).toEqual([
        name,
        true,
        true,
      ])
    }
    // Funded, an approved exception stays read as the record of what the debit rested on.
    const kept = await withException('approved', true)
    await fund(kept)
    expect((await read(kept)).paymentMethod).toMatchObject({ exception: { status: 'approved' } })
  })

  it('ends once its debit is sent back by the bank: another debit asks for a new approval', async () => {
    const order = await sentOrder()
    value(await ask(order.id))
    value(await decide(order.id, 'approve'))
    await signedFrom(order.id, DEBIT)
    value(await kit.check(await kit.middle(), order.id))
    value(await simulateIncoming(kit.db, await middle(), order.id, 'debit_collected'))
    value(await simulateIncoming(kit.db, await middle(), order.id, 'debit_rejected'))
    expect(await exceptionsOf(order.id)).toEqual([['approved', 'debit_rejected', ABOVE]])
    expect((await read(order.id, PEOPLE.client, 'investor')).paymentMethod).toMatchObject({
      method: 'transfer',
      directDebitOffered: false,
    })
    expect(
      refusal(
        await kit.payByDebit(await kit.client(), order.id, {
          method: 'email_code',
          deviceId: null,
        }),
      ),
    ).toMatchObject({ fields: { paymentMethod: 'transfer_only' } })
  })

  it('opens « Régler par prélèvement » on an order signed by transfer, until something is received', async () => {
    const order = await sentOrder()
    await signedFrom(order.id, { paymentMethod: 'transfer' })
    value(await kit.check(await kit.middle(), order.id))
    const byDebit = async () =>
      kit.payByDebit(await kit.client(), order.id, { method: 'email_code', deviceId: null })
    expect(refusal(await byDebit())).toMatchObject({ fields: { paymentMethod: 'transfer_only' } })
    value(await ask(order.id))
    // Asked only, it opens nothing.
    expect(refusal(await byDebit())).toMatchObject({ fields: { paymentMethod: 'transfer_only' } })
    value(await decide(order.id, 'approve'))
    const turned = value(await byDebit())
    expect(turned.answers.paymentMethod).toBe('direct_debit')
    // Once a payment is received, none is asked.
    const late = await sentOrder()
    await signedFrom(late.id, { paymentMethod: 'transfer' })
    value(await kit.check(await kit.middle(), late.id))
    value(await simulateIncoming(kit.db, await middle(), late.id, 'exact', 1_000_000))
    expect(refusal(await ask(late.id))).toMatchObject({
      fields: { paymentMethod: 'payment_received' },
    })
    // Nor is one approved once a payment came in after it was asked.
    const between = await sentOrder()
    await signedFrom(between.id, { paymentMethod: 'transfer' })
    value(await kit.check(await kit.middle(), between.id))
    value(await ask(between.id))
    value(await simulateIncoming(kit.db, await middle(), between.id, 'exact', 1_000_000))
    expect(refusal(await decide(between.id, 'approve'))).toMatchObject({
      fields: { paymentMethod: 'payment_received' },
    })
  })
})
