import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { runFileSchedule } from '../files/reviews'
import { dedicatedIbanOf } from '../payments/expected'
import {
  matchManually,
  REFUND_SURPLUS_TASK,
  refundSurplus,
  refusePayer,
  rejectPayment,
  simulateIncoming,
} from '../payments/service'
import { answerRequest } from '../requests/service'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { ESCALATION_TASK } from '../work/reminders'
import {
  acceptDeclarations,
  act,
  createDraft,
  createInstitutional,
  DECLARATION_GROUPS,
  fill,
  openKid,
} from './service'

/**
 * A gate passed for an order holds for that order only (foundations 7.4, rule 4, and 8.1): once
 * the order goes back before its signature and changes, the signature and the middle office's
 * check are asked again. And a step back is never a trap (7.4): an order taken back is approved
 * again.
 */
let kit: Kit
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
const FILE = seedId('investor_file', 'client-1')

const sub = async (id: string) => {
  const [row] = await kit.db.select().from(t.subscription).where(eq(t.subscription.id, id))
  return row as typeof t.subscription.$inferSelect
}
const fileStatus = (status: 'approved' | 'in_review') =>
  kit.db.update(t.investorFile).set({ status }).where(eq(t.investorFile.id, FILE))
const payments = (id: string) =>
  kit.db
    .select()
    .from(t.payment)
    .where(eq(t.payment.subscriptionId, id))
    .orderBy(t.payment.createdAt, t.payment.reference)
const notices = (id: string, userId: string) =>
  kit.db
    .select({ code: t.notification.code })
    .from(t.notification)
    .where(and(eq(t.notification.subjectId, id), eq(t.notification.recipientUserId, userId)))
const draft = async () =>
  value(
    await createDraft(kit.db, await kit.adviser(), {
      holderId: CLIENT_HOLDER,
      shareClassId: VCE3_A,
      amount: 2_500_000,
      entryFeeBp: 0,
    }),
  )
const takeBack = async (id: string, to: 'awaiting_investor' | 'under_review') =>
  value(
    await act(kit.db, await kit.middle(), id, 'take_over', { to, reason: 'Correction demandée' }),
  )
/** The client completes again and the adviser attests again: back to the signature. */
async function backToSignature(id: string) {
  value(await act(kit.db, await kit.client(), id, 'complete'))
  value(
    await act(kit.db, await kit.adviser(), id, 'attest', {
      reportDocumentId: await kit.personalDocument(),
    }),
  )
}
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

describe('the middle office check of an order (8.1)', () => {
  it('is asked again once the order went back to the investor and was signed again', async () => {
    // The file gate is closed while the order is checked: the check alone does not approve.
    await fileStatus('in_review')
    const order = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    value(await kit.check(await kit.middle(), order.id))
    expect((await sub(order.id)).middleOfficeCheckedAt).not.toBeNull()
    await takeBack(order.id, 'awaiting_investor')
    expect((await sub(order.id)).middleOfficeCheckedAt).toBeNull()
    value(await fill(kit.db, await kit.adviser(), order.id, { amount: 9_000_000 }))
    await backToSignature(order.id)
    value(await openKid(kit.db, await kit.client(), order.id, '2026-02'))
    value(await acceptDeclarations(kit.db, await kit.client(), order.id, DECLARATION_GROUPS))
    value(await kit.sign(await kit.client(), order.id))
    // The file gate passes: the changed order waits for its own check.
    await fileStatus('approved')
    const waiting = await sub(order.id)
    expect(waiting.status).toBe('under_review')
    expect(waiting.middleOfficeCheckedAt).toBeNull()
    const approved = value(await kit.check(await kit.middle(), order.id))
    expect(approved.status).toBe('approved')
    expect(approved.amount).toBe(9_000_000)
  })
})

describe('the check, once given, of an order that stays in review', () => {
  it('holds after an information request is answered', async () => {
    await fileStatus('in_review')
    const order = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    expect(value(await kit.check(await kit.middle(), order.id)).status).toBe('under_review')
    value(
      await act(kit.db, await kit.middle(), order.id, 'request_info', {
        subject: 'Précision',
        addressee: 'adviser',
      }),
    )
    const [request] = await kit.db
      .select()
      .from(t.request)
      .where(eq(t.request.subscriptionId, order.id))
    value(
      await answerRequest(kit.db, await kit.adviser(), request?.id as string, {
        body: 'Voici',
        documentIds: [],
      }),
    )
    const after = await sub(order.id)
    expect(after.status).toBe('under_review')
    expect(after.middleOfficeCheckedAt).not.toBeNull()
    await fileStatus('approved')
  })
})

describe('a step forced by the middle office (7.4, rule 2)', () => {
  it('never reaches funded without the check of the order as it stands', async () => {
    await fileStatus('approved')
    const order = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    value(await kit.check(await kit.middle(), order.id))
    value(await simulateIncoming(kit.db, await kit.middle(), order.id, 'exact'))
    expect((await sub(order.id)).status).toBe('funded')
    // The order goes back before its signature and returns as it was: its money still matches
    // it, and only the check is missing.
    await takeBack(order.id, 'awaiting_investor')
    const forced = async (to: 'approved' | 'funded') =>
      refusal(
        await act(kit.db, await kit.middle(), order.id, 'take_over', { to, reason: 'Déjà payé' }),
      )
    const signAgain = async () => {
      await backToSignature(order.id)
      value(await openKid(kit.db, await kit.client(), order.id, '2026-02'))
      value(await acceptDeclarations(kit.db, await kit.client(), order.id, DECLARATION_GROUPS))
      value(await kit.sign(await kit.client(), order.id))
    }
    await signAgain()
    for (const to of ['approved', 'funded'] as const) {
      expect(await forced(to), to).toMatchObject({ error: 'gate', gate: 'order_check' })
    }
    // Changed to another amount, its money no longer matches it: `funded` is held by the gate
    // of matched funds before the check is even asked; `approved` still by the check.
    await takeBack(order.id, 'awaiting_investor')
    value(await fill(kit.db, await kit.adviser(), order.id, { amount: 4_000_000 }))
    await signAgain()
    expect(await forced('approved')).toMatchObject({ error: 'gate', gate: 'order_check' })
    expect(await forced('funded')).toMatchObject({ error: 'gate', gate: 'matched_funds' })
    expect((await sub(order.id)).status).toBe('under_review')
  })

  it('never returns an order already sent to a draft', async () => {
    const order = await draft()
    value(await act(kit.db, await kit.adviser(), order.id, 'send_to_client'))
    const back = await act(kit.db, await kit.middle(), order.id, 'take_over', {
      to: 'draft',
      reason: 'Retour au brouillon',
    })
    expect(refusal(back)).toMatchObject({ status: 400, fields: { to: 'not_on_the_path' } })
    expect((await sub(order.id)).status).toBe('awaiting_investor')
    // A draft staff opened is still taken over where it is: the refusal is for an order sent.
    const staffDraft = value(
      await createDraft(kit.db, await kit.middle(), {
        holderId: CLIENT_HOLDER,
        shareClassId: VCE3_A,
        amount: 2_500_000,
      }),
    )
    const kept = value(
      await act(kit.db, await kit.middle(), staffDraft.id, 'take_over', {
        ownerUserId: PEOPLE.admin,
        reason: 'Brouillon confié',
      }),
    )
    expect([kept.status, kept.ownerUserId]).toEqual(['draft', PEOPLE.admin])
  })
})

describe('who opens an order in the back office (foundations 5.2, and 7.4 rule 1)', () => {
  const retail = { holderId: CLIENT_HOLDER, shareClassId: VCE3_A, amount: 2_500_000 }
  const institutional = {
    clientGroupId: seedId('organisation', 'lp2-group'),
    fundId: seedId('fund', 'onevest-scale-up-fund-iv'),
    amount: 1_000_000_000,
  }

  it('the middle office opens a retail order on behalf, and hands it on', async () => {
    // The holder has an adviser: the order is advised, whoever opens it, and keeps the advised
    // path after the hand-over, the adviser's attestation and not the investor's test.
    const opened = value(await createDraft(kit.db, await kit.middle(), retail))
    expect([opened.status, opened.initiatorUserId, opened.channel]).toEqual([
      'draft',
      PEOPLE.middle,
      'advised',
    ])
    const sent = value(await act(kit.db, await kit.middle(), opened.id, 'send_to_client'))
    expect(sent.status).toBe('awaiting_investor')
    expect(value(await act(kit.db, await kit.client(), opened.id, 'complete')).status).toBe(
      'awaiting_adviser',
    )
    // Not an institutional subscription: that start is sales' own.
    expect(
      refusal(await createInstitutional(kit.db, await kit.middle(), institutional)),
    ).toMatchObject({ status: 403 })
  })

  it('sales starts an institutional subscription, and no retail order', async () => {
    const sales = () => kit.as(PEOPLE.sales, 'backoffice')
    expect(refusal(await createDraft(kit.db, await sales(), retail))).toMatchObject({
      status: 403,
    })
    expect(value(await createInstitutional(kit.db, await sales(), institutional)).status).toBe(
      'initiated',
    )
  })
})

describe('the signature of an order (7.4, rule 4)', () => {
  it('is given again for an order changed, then changed back to what was signed', async () => {
    await fileStatus('approved')
    const order = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    await takeBack(order.id, 'awaiting_investor')
    value(await fill(kit.db, await kit.adviser(), order.id, { amount: 3_000_000 }))
    value(await fill(kit.db, await kit.adviser(), order.id, { amount: 2_500_000 }))
    expect((await sub(order.id)).signedAt).toBeNull()
    await backToSignature(order.id)
    const signed = value(await kit.sign(await kit.client(), order.id))
    expect(signed.status).toBe('under_review')
    expect(signed.signedAt).not.toBeNull()
  })

  it('a paper form does not cover an order changed after it', async () => {
    await fileStatus('approved')
    const order = await draft()
    value(await act(kit.db, await kit.adviser(), order.id, 'send_to_client'))
    await backToSignature(order.id)
    value(
      await act(kit.db, await kit.middle(), order.id, 'record_offline_signature', {
        documentId: await kit.personalDocument(CLIENT_HOLDER, 'signed_form'),
        reason: 'Bulletin papier reçu',
      }),
    )
    expect((await sub(order.id)).status).toBe('under_review')
    await takeBack(order.id, 'awaiting_investor')
    value(await fill(kit.db, await kit.adviser(), order.id, { amount: 9_900_000 }))
    expect((await sub(order.id)).signedAt).toBeNull()
    await backToSignature(order.id)
    // The middle office cannot force the changed order past the signature.
    const forced = await act(kit.db, await kit.middle(), order.id, 'take_over', {
      to: 'under_review',
      reason: 'Déjà signé sur papier',
    })
    expect(refusal(forced)).toMatchObject({ error: 'gate', gate: 'signature' })
    expect((await sub(order.id)).status).toBe('awaiting_signature')
    // A new form, a new scan: the order goes on.
    value(
      await act(kit.db, await kit.middle(), order.id, 'record_offline_signature', {
        documentId: await kit.personalDocument(CLIENT_HOLDER, 'signed_form'),
        reason: 'Nouveau bulletin papier reçu',
      }),
    )
    expect((await sub(order.id)).status).toBe('under_review')
  })

  it('a paper form still covers an order sent back and returned unchanged', async () => {
    const order = await draft()
    value(await act(kit.db, await kit.adviser(), order.id, 'send_to_client'))
    await backToSignature(order.id)
    value(
      await act(kit.db, await kit.middle(), order.id, 'record_offline_signature', {
        documentId: await kit.personalDocument(CLIENT_HOLDER, 'signed_form'),
        reason: 'Bulletin papier reçu',
      }),
    )
    await takeBack(order.id, 'awaiting_investor')
    // Saved again as it was: what the form covers has not changed.
    value(await fill(kit.db, await kit.adviser(), order.id, { amount: 2_500_000 }))
    expect((await sub(order.id)).signedAt).not.toBeNull()
    await backToSignature(order.id)
    const forced = value(
      await act(kit.db, await kit.middle(), order.id, 'take_over', {
        to: 'under_review',
        reason: 'Renvoi par erreur, rien n’a changé',
      }),
    )
    expect(forced.status).toBe('under_review')
  })
})

describe('an approved order taken back (7.4: never a trap)', () => {
  it('is approved again, with the payment already expected', async () => {
    await fileStatus('approved')
    const order = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    expect(value(await kit.check(await kit.middle(), order.id)).status).toBe('approved')
    await takeBack(order.id, 'under_review')
    const again = value(await kit.check(await kit.middle(), order.id))
    expect(again.status).toBe('approved')
    const rows = await payments(order.id)
    expect(rows.map((p) => [p.status, p.reference])).toEqual([
      ['expected', `DEMO-${order.reference}`],
    ])
  })

  it('moves on by itself when its money is already matched for what it asks', async () => {
    await fileStatus('approved')
    const order = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    value(await kit.check(await kit.middle(), order.id))
    value(await simulateIncoming(kit.db, await kit.middle(), order.id, 'exact'))
    expect((await sub(order.id)).status).toBe('funded')
    await takeBack(order.id, 'under_review')
    expect(value(await kit.check(await kit.middle(), order.id)).status).toBe('funded')
    expect((await payments(order.id)).map((p) => p.status)).toEqual(['matched'])
  })

  it('keeps a short payment the middle office kept, and still expects the rest', async () => {
    await fileStatus('approved')
    const order = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    value(await kit.check(await kit.middle(), order.id))
    const short = value(
      await simulateIncoming(kit.db, await kit.middle(), order.id, 'wrong_amount'),
    )
    value(await matchManually(kit.db, await kit.middle(), short.id, 'Virement conservé'))
    // Kept, it does not fund the order: 100 € are still to be paid.
    expect((await sub(order.id)).status).toBe('approved')
    await takeBack(order.id, 'under_review')
    expect(value(await kit.check(await kit.middle(), order.id)).status).toBe('approved')
    expect(
      (await payments(order.id)).map((p) => [p.status, p.expectedAmount, p.receivedAmount]),
    ).toEqual([
      ['matched', 2_500_000, 2_490_000],
      ['expected', 10_000, null],
    ])
  })

  it('expects the difference when an entry fee was added since the match', async () => {
    await fileStatus('approved')
    const order = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    value(await kit.check(await kit.middle(), order.id))
    value(await simulateIncoming(kit.db, await kit.middle(), order.id, 'exact'))
    await takeBack(order.id, 'awaiting_investor')
    // 1 % of entry fee: the order now asks 25 250 €, and 25 000 € were matched.
    value(await fill(kit.db, await kit.adviser(), order.id, { entryFeeBp: 100 }))
    await backToSignature(order.id)
    value(await openKid(kit.db, await kit.client(), order.id, '2026-02'))
    value(await acceptDeclarations(kit.db, await kit.client(), order.id, DECLARATION_GROUPS))
    value(await kit.sign(await kit.client(), order.id))
    expect(value(await kit.check(await kit.middle(), order.id)).status).toBe('approved')
    const after = await sub(order.id)
    expect([after.amount, after.entryFeeBp]).toEqual([2_500_000, 100])
    expect(
      (await payments(order.id)).map((p) => [p.status, p.expectedAmount, p.receivedAmount]),
    ).toEqual([
      ['matched', 2_500_000, 2_500_000],
      ['expected', 25_000, null],
    ])
  })

  it('stays approved when the middle office takes a funded order back to it', async () => {
    await fileStatus('approved')
    const order = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    value(await kit.check(await kit.middle(), order.id))
    value(await simulateIncoming(kit.db, await kit.middle(), order.id, 'exact'))
    expect((await sub(order.id)).status).toBe('funded')
    const funded = (await notices(order.id, PEOPLE.client)).filter((n) => n.code === 'N7').length
    const back = value(
      await act(kit.db, await kit.middle(), order.id, 'take_over', {
        to: 'approved',
        reason: 'Retenu avant la centralisation',
      }),
    )
    expect([back.status, (await sub(order.id)).status]).toEqual(['approved', 'approved'])
    // The investor is not told a second time that the order is funded.
    expect((await notices(order.id, PEOPLE.client)).filter((n) => n.code === 'N7').length).toBe(
      funded,
    )
  })

  /** Back to the investor, changed to another amount, and signed again: under review. */
  async function changedTo(id: string, amount: number) {
    await takeBack(id, 'awaiting_investor')
    value(await fill(kit.db, await kit.adviser(), id, { amount }))
    await backToSignature(id)
    value(await openKid(kit.db, await kit.client(), id, '2026-02'))
    value(await acceptDeclarations(kit.db, await kit.client(), id, DECLARATION_GROUPS))
    value(await kit.sign(await kit.client(), id))
  }

  /** An order of 25 000 € paid and funded, taken back, changed to 40 000 € and signed again. */
  async function paidThenChanged(scenario: 'exact' | 'other_payer' = 'exact', amount = 4_000_000) {
    await fileStatus('approved')
    const order = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    value(await kit.check(await kit.middle(), order.id))
    const paid = value(await simulateIncoming(kit.db, await kit.middle(), order.id, scenario))
    if (scenario === 'other_payer') {
      const evidence = await kit.personalDocument(CLIENT_HOLDER, 'payer_declaration')
      value(
        await matchManually(kit.db, await kit.compliance(), paid.id, 'Entité déclarée', evidence),
      )
    }
    expect((await sub(order.id)).status).toBe('funded')
    await changedTo(order.id, amount)
    return order
  }
  /** What the history holds on a payment for one action: each line's before and after. */
  const linesOf = (paymentId: string, action: string) =>
    kit.db
      .select({ before: t.timelineEvent.before, after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(and(eq(t.timelineEvent.subjectId, paymentId), eq(t.timelineEvent.action, action)))
      .orderBy(t.timelineEvent.occurredAt)
  /** The open tasks of an order, as `role:kind`. */
  const orderTasks = async (subscriptionId: string) =>
    (
      await kit.db
        .select({ kind: t.task.kind, role: t.task.role })
        .from(t.task)
        .where(and(eq(t.task.subscriptionId, subscriptionId), eq(t.task.status, 'open')))
    )
      .map((task) => `${task.role}:${task.kind}`)
      .sort()

  it('expects the difference when the order asks more than was paid, and that payment funds it', async () => {
    const order = await paidThenChanged()
    const [paid] = await payments(order.id)
    expect(value(await kit.check(await kit.middle(), order.id)).status).toBe('approved')
    // The payment matched stays matched: it is the money received. The difference is expected,
    // under the next reference, and nobody has it to check.
    const rows = await payments(order.id)
    expect(
      rows.map((p) => [p.status, p.expectedAmount, p.receivedAmount, p.reference, p.matchedAt]),
    ).toEqual([
      ['matched', 2_500_000, 2_500_000, `DEMO-${order.reference}`, paid?.matchedAt],
      ['expected', 1_500_000, null, `DEMO-${order.reference}-2`, null],
    ])
    expect(await linesOf(rows[1]?.id as string, 'payment.expected')).toEqual([
      {
        before: null,
        after: {
          subscriptionId: order.id,
          expectedAmount: 1_500_000,
          method: 'transfer',
          dedicatedIban: dedicatedIbanOf(order.reference),
        },
      },
    ])
    expect(await orderTasks(order.id)).toEqual(['middle_office:await_funds'])
    // No way to `funded` on less than the order asks.
    expect(
      refusal(
        await act(kit.db, await kit.middle(), order.id, 'take_over', {
          to: 'funded',
          reason: 'Déjà payé',
        }),
      ),
    ).toMatchObject({ error: 'gate', gate: 'matched_funds' })
    value(await simulateIncoming(kit.db, await kit.middle(), order.id, 'exact'))
    expect((await sub(order.id)).status).toBe('funded')
    expect(
      (await payments(order.id)).map((p) => [p.status, p.expectedAmount, p.receivedAmount]),
    ).toEqual([
      ['matched', 2_500_000, 2_500_000],
      ['matched', 1_500_000, 1_500_000],
    ])
  })

  it('holds a surplus when the order asks less than was paid, and its refund funds it', async () => {
    const order = await paidThenChanged('exact', 2_000_000)
    const [paid] = await payments(order.id)
    expect(value(await kit.check(await kit.middle(), order.id)).status).toBe('approved')
    // Nothing more is expected, and the payment is not to check: the middle office has the
    // surplus to refund.
    expect(
      (await payments(order.id)).map((p) => [p.status, p.expectedAmount, p.receivedAmount]),
    ).toEqual([['matched', 2_500_000, 2_500_000]])
    expect(await orderTasks(order.id)).toEqual([
      'middle_office:await_funds',
      `middle_office:${REFUND_SURPLUS_TASK}`,
    ])
    expect(
      refusal(
        await act(kit.db, await kit.middle(), order.id, 'take_over', {
          to: 'funded',
          reason: 'Déjà payé',
        }),
      ),
    ).toMatchObject({ error: 'gate', gate: 'matched_funds' })
    const refund = value(await refundSurplus(kit.db, await kit.middle(), order.id, 'Ordre réduit'))
    expect([refund.direction, refund.status, refund.expectedAmount]).toEqual([
      'outgoing',
      'refunded',
      500_000,
    ])
    expect(await linesOf(refund.id, 'payment.surplus_refunded')).toEqual([
      {
        before: null,
        after: { subscriptionId: order.id, status: 'refunded', amount: 500_000, of: paid?.id },
      },
    ])
    expect((await sub(order.id)).status).toBe('funded')
    expect(await orderTasks(order.id)).toEqual(['middle_office:centralise'])
  })

  it('has one task for its surplus after it is approved again', async () => {
    const order = await paidThenChanged('exact', 2_000_000)
    value(await kit.check(await kit.middle(), order.id))
    await takeBack(order.id, 'under_review')
    value(await kit.check(await kit.middle(), order.id))
    expect(await orderTasks(order.id)).toEqual([
      'middle_office:await_funds',
      `middle_office:${REFUND_SURPLUS_TASK}`,
    ])
  })

  it('follows the order when it changes again before the difference is paid, and is funded when it asks what it holds', async () => {
    const order = await paidThenChanged()
    value(await kit.check(await kit.middle(), order.id))
    await changedTo(order.id, 5_000_000)
    expect(value(await kit.check(await kit.middle(), order.id)).status).toBe('approved')
    // The payment expected is rewritten in place, under its reference, with its line.
    const rows = await payments(order.id)
    expect(rows.map((p) => [p.status, p.expectedAmount, p.reference])).toEqual([
      ['matched', 2_500_000, `DEMO-${order.reference}`],
      ['expected', 2_500_000, `DEMO-${order.reference}-2`],
    ])
    expect((await linesOf(rows[1]?.id as string, 'payment.expected')).at(-1)).toEqual({
      before: {
        expectedAmount: 1_500_000,
        method: 'transfer',
        dedicatedIban: dedicatedIbanOf(order.reference),
      },
      after: {
        subscriptionId: order.id,
        expectedAmount: 2_500_000,
        method: 'transfer',
        dedicatedIban: dedicatedIbanOf(order.reference),
      },
    })
    // Changed back to what was paid: nothing is expected any more, and the approval funds it.
    await changedTo(order.id, 2_500_000)
    expect(value(await kit.check(await kit.middle(), order.id)).status).toBe('funded')
    expect((await payments(order.id)).map((p) => [p.status, p.expectedAmount])).toEqual([
      ['matched', 2_500_000],
      ['cancelled', 2_500_000],
    ])
    expect(await linesOf(rows[1]?.id as string, 'payment.cancelled')).toEqual([
      {
        before: { status: 'expected', expectedAmount: 2_500_000 },
        after: { status: 'cancelled' },
      },
    ])
  })

  it('keeps a payer compliance had accepted when the order asks more since', async () => {
    const order = await paidThenChanged('other_payer')
    expect(value(await kit.check(await kit.middle(), order.id)).status).toBe('approved')
    // Compliance's acceptance holds: the transfer is not to check again, on its payer or its
    // amount.
    expect(
      (await payments(order.id)).map((p) => [p.status, p.mismatchReason, p.matchedBy]),
    ).toEqual([
      ['matched', 'payer', PEOPLE.compliance],
      ['expected', null, null],
    ])
    expect(await orderTasks(order.id)).toEqual(['middle_office:await_funds'])
  })

  it('leaves to the middle office a transfer from another payer that brings more than the order asks since', async () => {
    await fileStatus('approved')
    const order = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    value(await kit.check(await kit.middle(), order.id))
    const paid = value(await simulateIncoming(kit.db, await kit.middle(), order.id, 'other_payer'))
    // The transfer brought what the order asked when it arrived. The order now asks 20 000 €.
    await changedTo(order.id, 2_000_000)
    expect(value(await kit.check(await kit.middle(), order.id)).status).toBe('approved')
    const evidence = await kit.personalDocument(CLIENT_HOLDER, 'payer_declaration')
    const accepted = value(
      await matchManually(kit.db, await kit.compliance(), paid.id, 'Entité déclarée', evidence),
    )
    // Compliance accepts the payer; the amount is read against the order as it stands, and is
    // not compliance's to accept.
    expect([accepted.status, accepted.mismatchReason, accepted.matchedBy]).toEqual([
      'mismatch',
      'amount',
      null,
    ])
    expect(await linesOf(paid.id, 'payment.payer_accepted')).toEqual([
      {
        before: { status: 'mismatch', reason: 'payer' },
        after: {
          status: 'mismatch',
          reason: 'amount',
          expectedAmount: 2_000_000,
          receivedAmount: 2_500_000,
          evidenceDocumentId: evidence,
        },
      },
    ])
    expect((await sub(order.id)).status).toBe('approved')
    // The middle office still sends it back whole.
    value(await sendBack(paid.id, 'Trop-perçu renvoyé'))
    expect(
      (await payments(order.id)).map((p) => [p.status, p.expectedAmount, p.receivedAmount]),
    ).toEqual([
      ['rejected', 2_500_000, 2_500_000],
      ['expected', 2_000_000, null],
    ])
  })

  it('numbers the refunds of an order reduced twice', async () => {
    const order = await paidThenChanged('exact', 2_200_000)
    value(await kit.check(await kit.middle(), order.id))
    const first = value(await refundSurplus(kit.db, await kit.middle(), order.id, 'Ordre réduit'))
    expect((await sub(order.id)).status).toBe('funded')
    await changedTo(order.id, 2_000_000)
    value(await kit.check(await kit.middle(), order.id))
    const second = value(await refundSurplus(kit.db, await kit.middle(), order.id, 'Ordre réduit'))
    expect([
      [first.reference, first.expectedAmount],
      [second.reference, second.expectedAmount],
    ]).toEqual([
      [`DEMO-${order.reference}-R1`, 300_000],
      [`DEMO-${order.reference}-R2`, 200_000],
    ])
    expect((await sub(order.id)).status).toBe('funded')
  })

  it('expects the difference under the next reference of its transfers when it asks more after a refund', async () => {
    const order = await paidThenChanged('exact', 2_200_000)
    value(await kit.check(await kit.middle(), order.id))
    value(await refundSurplus(kit.db, await kit.middle(), order.id, 'Ordre réduit'))
    expect((await sub(order.id)).status).toBe('funded')
    // Reduced to 22 000 € and refunded of 3 000 €, the order asks 25 000 € again.
    await changedTo(order.id, 2_500_000)
    expect(value(await kit.check(await kit.middle(), order.id)).status).toBe('approved')
    // A refund line is not a transfer: the 3 000 € are expected under the second reference.
    expect(
      (await payments(order.id)).map((p) => [p.direction, p.status, p.expectedAmount, p.reference]),
    ).toEqual([
      ['incoming', 'matched', 2_500_000, `DEMO-${order.reference}`],
      ['outgoing', 'refunded', 300_000, `DEMO-${order.reference}-R1`],
      ['incoming', 'expected', 300_000, `DEMO-${order.reference}-2`],
    ])
    value(await simulateIncoming(kit.db, await kit.middle(), order.id, 'exact'))
    expect((await sub(order.id)).status).toBe('funded')
  })

  it('never reaches funded on a sum that is not what the order asks, by any way (the gate of matched funds)', async () => {
    await fileStatus('approved')
    const order = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    value(await kit.check(await kit.middle(), order.id))
    const paid = value(await simulateIncoming(kit.db, await kit.middle(), order.id, 'exact'))
    value(
      await act(kit.db, await kit.middle(), order.id, 'take_over', {
        to: 'approved',
        reason: 'Retenu avant la centralisation',
      }),
    )
    const toFunded = async () =>
      act(kit.db, await kit.middle(), order.id, 'take_over', { to: 'funded', reason: 'Déjà payé' })
    const received = (receivedAmount: number) =>
      kit.db.update(t.payment).set({ receivedAmount }).where(eq(t.payment.id, paid.id))
    // Lines written by the test, as no step of the code leaves them on an order that reaches
    // this far: the gate itself holds the order. Less, then more, than it asks.
    for (const amount of [2_400_000, 2_600_000]) {
      await received(amount)
      expect(refusal(await toFunded()), String(amount)).toMatchObject({
        error: 'gate',
        gate: 'matched_funds',
      })
    }
    // What it asks, and a transfer still to check beside it.
    await received(2_500_000)
    const [pending] = await kit.db
      .insert(t.payment)
      .values({
        subscriptionId: order.id,
        direction: 'incoming',
        expectedAmount: 10_000,
        receivedAmount: 10_000,
        method: 'transfer',
        reference: `DEMO-${order.reference}-TEST`,
        status: 'mismatch',
        mismatchReason: 'payer',
      })
      .returning({ id: t.payment.id })
    expect(refusal(await toFunded())).toMatchObject({ error: 'gate', gate: 'matched_funds' })
    // More than it asks, less a refund of the difference: the net is what it asks.
    await kit.db
      .update(t.payment)
      .set({ status: 'refunded', direction: 'outgoing', expectedAmount: 100_000 })
      .where(eq(t.payment.id, pending?.id as string))
    expect(refusal(await toFunded())).toMatchObject({ error: 'gate', gate: 'matched_funds' })
    await received(2_600_000)
    expect(value(await toFunded()).status).toBe('funded')
  })

  it('expects one payment still after a payment was sent back', async () => {
    const order = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    // A reference made of digits only: the next reference keeps the whole of it.
    const reference = 'SOUS-12345678'
    await kit.db.update(t.subscription).set({ reference }).where(eq(t.subscription.id, order.id))
    expect(value(await kit.check(await kit.middle(), order.id)).status).toBe('approved')
    const received = value(
      await simulateIncoming(kit.db, await kit.middle(), order.id, 'other_payer'),
    )
    value(await sendBack(received.id, 'Payeur inconnu'))
    expect((await payments(order.id)).map((p) => [p.status, p.reference])).toEqual([
      ['rejected', `DEMO-${reference}`],
      ['expected', `DEMO-${reference}-2`],
    ])
    await takeBack(order.id, 'under_review')
    expect(value(await kit.check(await kit.middle(), order.id)).status).toBe('approved')
    expect((await payments(order.id)).map((p) => [p.status, p.reference])).toEqual([
      ['rejected', `DEMO-${reference}`],
      ['expected', `DEMO-${reference}-2`],
    ])
  })

  it('expects the amount of the order as approved again', async () => {
    const order = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    expect(value(await kit.check(await kit.middle(), order.id)).status).toBe('approved')
    await takeBack(order.id, 'awaiting_investor')
    value(await fill(kit.db, await kit.adviser(), order.id, { amount: 4_000_000 }))
    await backToSignature(order.id)
    value(await openKid(kit.db, await kit.client(), order.id, '2026-02'))
    value(await acceptDeclarations(kit.db, await kit.client(), order.id, DECLARATION_GROUPS))
    value(await kit.sign(await kit.client(), order.id))
    expect(value(await kit.check(await kit.middle(), order.id)).status).toBe('approved')
    const rows = await payments(order.id)
    expect(rows.map((p) => [p.status, p.expectedAmount])).toEqual([['expected', 4_000_000]])
    // The trail says what the payment was and what it became (foundations 4.3).
    const trail = await kit.db
      .select({ before: t.timelineEvent.before, after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, rows[0]?.id as string),
          eq(t.timelineEvent.action, 'payment.expected'),
        ),
      )
      .orderBy(t.timelineEvent.occurredAt)
    expect(trail.at(-1)).toMatchObject({
      before: { expectedAmount: 2_500_000 },
      after: { expectedAmount: 4_000_000 },
    })
  })

  it('expects the method of the order as approved again', async () => {
    const order = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    expect(value(await kit.check(await kit.middle(), order.id)).status).toBe('approved')
    expect(
      (await payments(order.id)).map((p) => [p.method, p.mandate !== null, p.dedicatedIban]),
    ).toEqual([['transfer', false, dedicatedIbanOf(order.reference)]])
    // Taken back, the holder comes to the direct debit by signing its mandate (« Régler par
    // prélèvement »); the form stays signed.
    await takeBack(order.id, 'under_review')
    value(
      await kit.payByDebit(await kit.client(), order.id, {
        method: 'email_code',
        deviceId: null,
      }),
    )
    expect(value(await kit.check(await kit.middle(), order.id)).status).toBe('approved')
    // The same payment, at the same amount, by the method the order names now: a mandate, and
    // no IBAN to send a transfer to.
    expect(
      (await payments(order.id)).map((p) => [
        p.status,
        p.method,
        p.expectedAmount,
        p.mandate !== null,
        p.dedicatedIban,
      ]),
    ).toEqual([['expected', 'direct_debit', 2_500_000, true, null]])
    // Approved once more with nothing changed: the payment is not written again.
    await takeBack(order.id, 'under_review')
    expect(value(await kit.check(await kit.middle(), order.id)).status).toBe('approved')
    // The trail says what the payment was and what it became: a transfer to its IBAN, then a
    // debit, which has none. Two lines, and no more.
    const [rewritten] = await payments(order.id)
    expect(await linesOf(rewritten?.id as string, 'payment.expected')).toEqual([
      {
        before: null,
        after: {
          subscriptionId: order.id,
          expectedAmount: 2_500_000,
          method: 'transfer',
          dedicatedIban: dedicatedIbanOf(order.reference),
        },
      },
      {
        before: {
          expectedAmount: 2_500_000,
          method: 'transfer',
          dedicatedIban: dedicatedIbanOf(order.reference),
        },
        after: {
          subscriptionId: order.id,
          expectedAmount: 2_500_000,
          method: 'direct_debit',
          plannedOn: rewritten?.plannedOn,
        },
      },
    ])
    expect(typeof rewritten?.plannedOn).toBe('string')
  })

  it('writes no line for a payment expected that did not change, when the order is approved again', async () => {
    const order = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    expect(value(await kit.check(await kit.middle(), order.id)).status).toBe('approved')
    await takeBack(order.id, 'under_review')
    expect(value(await kit.check(await kit.middle(), order.id)).status).toBe('approved')
    const [expected] = await payments(order.id)
    expect(
      (await linesOf(expected?.id as string, 'payment.expected')).map((l) => l.before),
    ).toEqual([null])
  })

  it('expects a direct debit with its mandate and no IBAN, says so on its line, and collects it for its order', async () => {
    const order = await kit.advisedToSigned({
      shareClassId: VCE3_A,
      amount: 2_500_000,
      answers: { paymentMethod: 'direct_debit' },
    })
    expect(value(await kit.check(await kit.middle(), order.id)).status).toBe('approved')
    const [expected] = await payments(order.id)
    expect([expected?.method, expected?.mandate !== null, expected?.dedicatedIban]).toEqual([
      'direct_debit',
      true,
      null,
    ])
    expect(await linesOf(expected?.id as string, 'payment.expected')).toEqual([
      {
        before: null,
        after: {
          subscriptionId: order.id,
          expectedAmount: 2_500_000,
          method: 'direct_debit',
          plannedOn: expected?.plannedOn,
        },
      },
    ])
    // The debit is collected for its order: no IBAN finds it, and its line names none. It is
    // matched once its clearing delay has passed (`payments/debit.db.test.ts`).
    const collected = value(
      await simulateIncoming(kit.db, await kit.middle(), order.id, 'debit_collected'),
    )
    expect([collected.id, collected.status, collected.dedicatedIban]).toEqual([
      expected?.id,
      'received',
      null,
    ])
    expect(await linesOf(collected.id, 'payment.received')).toEqual([
      {
        before: { status: 'expected' },
        after: { status: 'received', method: 'direct_debit', clearsOn: collected.clearsOn },
      },
    ])
    value(await simulateIncoming(kit.db, await kit.middle(), order.id, 'debit_cleared'))
    const [funded] = await kit.db
      .select({ status: t.subscription.status })
      .from(t.subscription)
      .where(eq(t.subscription.id, order.id))
    expect(funded?.status).toBe('funded')
  })

  it('gives its IBAN to a payment expected that had none, when the order is approved again', async () => {
    const order = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    expect(value(await kit.check(await kit.middle(), order.id)).status).toBe('approved')
    // A payment expected before an order had an IBAN of its own.
    await kit.db
      .update(t.payment)
      .set({ dedicatedIban: null })
      .where(eq(t.payment.subscriptionId, order.id))
    await takeBack(order.id, 'under_review')
    expect(value(await kit.check(await kit.middle(), order.id)).status).toBe('approved')
    expect(
      (await payments(order.id)).map((p) => [p.status, p.expectedAmount, p.dedicatedIban]),
    ).toEqual([['expected', 2_500_000, dedicatedIbanOf(order.reference)]])
    const [rewritten] = await payments(order.id)
    expect((await linesOf(rewritten?.id as string, 'payment.expected')).at(-1)).toEqual({
      before: { expectedAmount: 2_500_000, method: 'transfer' },
      after: {
        subscriptionId: order.id,
        expectedAmount: 2_500_000,
        method: 'transfer',
        dedicatedIban: dedicatedIbanOf(order.reference),
      },
    })
  })

  it('expects only the difference while money is to check, and the whole after it is sent back', async () => {
    const order = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    expect(value(await kit.check(await kit.middle(), order.id)).status).toBe('approved')
    const held = value(await simulateIncoming(kit.db, await kit.middle(), order.id, 'other_payer'))
    await takeBack(order.id, 'awaiting_investor')
    value(await fill(kit.db, await kit.adviser(), order.id, { amount: 4_000_000 }))
    await backToSignature(order.id)
    value(await openKid(kit.db, await kit.client(), order.id, '2026-02'))
    value(await acceptDeclarations(kit.db, await kit.client(), order.id, DECLARATION_GROUPS))
    value(await kit.sign(await kit.client(), order.id))
    expect(value(await kit.check(await kit.middle(), order.id)).status).toBe('approved')
    // The payment to check counts for what it brought: the difference alone is expected.
    expect((await payments(order.id)).map((p) => [p.status, p.expectedAmount])).toEqual([
      ['mismatch', 2_500_000],
      ['expected', 1_500_000],
    ])
    // Sent back, the payment expected is the whole of the order as it stands now.
    value(await sendBack(held.id, 'Payeur inconnu'))
    expect((await payments(order.id)).map((p) => [p.status, p.expectedAmount])).toEqual([
      ['rejected', 2_500_000],
      ['expected', 4_000_000],
    ])
  })
})

describe('who is told, and who records, on an order', () => {
  it('a viewer of the holder does not record that the KID was opened', async () => {
    const viewer = '00000000-0000-4000-8000-000000000001'
    await kit.db.insert(t.appUser).values({
      id: viewer,
      email: 'viewer@example.test',
      audience: 'investor',
      displayName: 'Lecteur de démonstration',
    })
    await kit.db.insert(t.accessGrant).values({
      userId: viewer,
      scope: 'holder',
      holderId: CLIENT_HOLDER,
      role: 'viewer',
      startsAt: new Date(Date.now() - 60_000),
    })
    const order = await draft()
    value(await act(kit.db, await kit.adviser(), order.id, 'send_to_client'))
    const opened = await openKid(kit.db, await kit.as(viewer, 'investor'), order.id, '2026-02')
    expect(refusal(opened)).toMatchObject({ status: 403 })
    expect((await sub(order.id)).kidOpenedAt).toBeNull()
  })

  it('the investor is not told of a change to a draft it does not read yet', async () => {
    const order = await draft()
    value(await fill(kit.db, await kit.adviser(), order.id, { amount: 3_000_000 }))
    expect(await notices(order.id, PEOPLE.client)).toEqual([])
    // Once sent, a change made by the adviser is told (N16).
    value(await act(kit.db, await kit.adviser(), order.id, 'send_to_client'))
    value(await fill(kit.db, await kit.adviser(), order.id, { amount: 3_500_000 }))
    const told = (await notices(order.id, PEOPLE.client)).map((n) => n.code)
    expect(told.includes('N16')).toBe(true)
  })

  it('the adviser told is of the firm of the holder, not the firm the order was opened under', async () => {
    const order = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    // A second order, waiting on the investor: the schedule will escalate it to the adviser.
    const waiting = await draft()
    value(await act(kit.db, await kit.adviser(), waiting.id, 'send_to_client'))
    const otherFirm = '00000000-0000-4000-8000-000000000010'
    const otherAdviser = '00000000-0000-4000-8000-000000000011'
    await kit.db
      .insert(t.organisation)
      .values({ id: otherFirm, kind: 'adviser_firm', legalName: 'Cabinet Démo Deux' })
    await kit.db.insert(t.appUser).values({
      id: otherAdviser,
      email: 'other-adviser@example.test',
      audience: 'partner',
      displayName: 'Conseiller de démonstration',
    })
    await kit.db
      .insert(t.firmMembership)
      .values({ userId: otherAdviser, adviserFirmId: otherFirm, role: 'adviser' })
    const [holder] = await kit.db.select().from(t.holder).where(eq(t.holder.id, CLIENT_HOLDER))
    try {
      // The holder moves to another firm: the first firm reads this client no more (auth ADR).
      await kit.db
        .update(t.holder)
        // Her household is the first firm's: she leaves it with the firm.
        .set({ adviserFirmId: otherFirm, referentAdviserId: null, householdId: null })
        .where(eq(t.holder.id, CLIENT_HOLDER))
      const before = (await notices(order.id, PEOPLE.adviser)).length
      expect(value(await kit.check(await kit.middle(), order.id)).status).toBe('approved')
      expect((await notices(order.id, PEOPLE.adviser)).length).toBe(before)
      const told = (await notices(order.id, otherAdviser)).map((n) => n.code)
      expect(told.includes('N6')).toBe(true)
      // The escalation of an investor who does not act (7.4, rule 7) follows the same firm.
      const told12 = async (userId: string) =>
        (await notices(waiting.id, userId)).filter((n) => n.code === 'N12').length
      const earlier = await told12(PEOPLE.adviser)
      const later = new Date(Date.now() + 15 * 86_400_000)
      value(await runFileSchedule(kit.db, await kit.as(PEOPLE.admin, 'backoffice', later)))
      const tasks = await kit.db
        .select({ firm: t.task.adviserFirmId })
        .from(t.task)
        .where(and(eq(t.task.subscriptionId, waiting.id), eq(t.task.kind, ESCALATION_TASK)))
      expect(tasks).toEqual([{ firm: otherFirm }])
      expect(await told12(otherAdviser)).toBe(1)
      expect(await told12(PEOPLE.adviser)).toBe(earlier)
    } finally {
      await kit.db
        .update(t.holder)
        .set({
          adviserFirmId: holder?.adviserFirmId ?? null,
          referentAdviserId: holder?.referentAdviserId ?? null,
          householdId: holder?.householdId ?? null,
        })
        .where(eq(t.holder.id, CLIENT_HOLDER))
    }
  })
})
