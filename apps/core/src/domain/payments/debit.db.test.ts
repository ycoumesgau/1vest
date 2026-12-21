import { and, eq, inArray, isNull } from 'drizzle-orm'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { confirmBlock, saveBlock } from '../files/blocks'
import { SHAREABLE_REASONS_DEFAULT } from '../files/refusal-texts'
import { confirmUnchanged, runFileSchedule } from '../files/reviews'
import { decideRequirement, rejectFile } from '../files/service'
import { listParameters, updateParameter } from '../parameters/service'
import { getSubscription } from '../reads'
import { shareClassId } from '../seed/funds'
import { FICTITIOUS_IBAN } from '../seed/people'
import { confirmInformation } from '../signing/complete'
import {
  acceptDeclarations,
  act,
  availableActions,
  createDraft,
  DECLARATION_GROUPS,
  fill,
  openKid,
} from '../subscriptions/service'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, user, value } from '../test-kit'
import { addBusinessDays, parisDay } from './calendar'
import {
  DEBIT_CLEARING_DEFAULT,
  DEBIT_CLEARING_PARAMETER,
  DEBIT_THRESHOLD_DEFAULT,
  DEBIT_THRESHOLD_PARAMETER,
} from './debit'
import { askDebitException, decideDebitException } from './exception'
import { CREDITOR_ID, dedicatedIbanOf, mandateReference } from './expected'
import { mandateFingerprint, signMandate } from './mandate'
import {
  DEBIT_REJECTED_TASK,
  matchManually,
  payByTransfer,
  rejectPayment,
  simulateIncoming,
} from './service'

/**
 * The direct debit (foundations 9, 6.4; INV-52, INV-57; BO-80): the method of a retail order by
 * default up to a threshold, its planned day, its clearing delay, the debit the bank sends
 * back, and the holder's switch to the transfer.
 */
let kit: Kit
/** What the back office enters came by e-mail, on a day, for a reason (BO-21-saisir-envoye). */
const EMAILED = { receivedAt: '2026-01-15', reason: 'Reçu par e-mail de la cliente.' }
const emailed = async () => ({ ...(await kit.middle()), source: 'email' as const })
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
const admin = (now?: Date) => kit.as(PEOPLE.admin, 'backoffice', now)

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const DEBIT = { paymentMethod: 'direct_debit' }
const compactIbanOf = (iban?: string) => iban?.replace(/\s+/g, '').toUpperCase()

/** An advised order of client 1 for 25 000 €, signed with these answers and checked: `approved`. */
async function approvedOrder(answers: Record<string, unknown> = DEBIT) {
  const signed = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000, answers })
  const approved = value(await kit.check(await kit.middle(), signed.id))
  expect(approved.status).toBe('approved')
  return approved
}
const orderOf = async (id: string) => {
  const [row] = await kit.db.select().from(t.subscription).where(eq(t.subscription.id, id))
  if (!row) throw new Error('no subscription')
  return row
}
/** The payment lines of an order, oldest first. */
const lines = (id: string) =>
  kit.db
    .select()
    .from(t.payment)
    .where(eq(t.payment.subscriptionId, id))
    .orderBy(t.payment.createdAt, t.payment.reference)
const history = (subjectId: string, action: string) =>
  kit.db
    .select({
      before: t.timelineEvent.before,
      after: t.timelineEvent.after,
      onBehalf: t.timelineEvent.onBehalfOfHolderId,
    })
    .from(t.timelineEvent)
    .where(and(eq(t.timelineEvent.subjectId, subjectId), eq(t.timelineEvent.action, action)))
    .orderBy(t.timelineEvent.occurredAt)
const openTasks = async (subscriptionId: string) =>
  (
    await kit.db
      .select({ kind: t.task.kind, role: t.task.role })
      .from(t.task)
      .where(and(eq(t.task.subscriptionId, subscriptionId), eq(t.task.status, 'open')))
  )
    .map((task) => `${task.role}:${task.kind}`)
    .sort()
const noticesOn = async (subjectId: string) =>
  (
    await kit.db
      .select({ code: t.notification.code, to: t.notification.recipientUserId })
      .from(t.notification)
      .where(eq(t.notification.subjectId, subjectId))
  )
    .map((n) => `${n.code}:${n.to}`)
    .sort()
const read = async (id: string, user = PEOPLE.middle, audience = 'backoffice' as const) =>
  value(await getSubscription(kit.db, await kit.rights(user, audience), id))
const simulate = async (id: string, scenario: Parameters<typeof simulateIncoming>[3], now?: Date) =>
  simulateIncoming(kit.db, await kit.as(PEOPLE.middle, 'backoffice', now), id, scenario)
/** The mandates of an order, oldest first: reference, why it ended, whether it has. */
const mandatesOf = async (id: string) =>
  (
    await kit.db
      .select()
      .from(t.mandate)
      .where(eq(t.mandate.subscriptionId, id))
      .orderBy(t.mandate.createdAt, t.mandate.reference)
  ).map((m) => [m.reference, m.endedAs, m.endedAt !== null])
/** The signatures of an order: what was signed, how, by whom, recorded by whom. */
const signaturesOf = async (id: string) =>
  (await kit.db.select().from(t.signature).where(eq(t.signature.subscriptionId, id)))
    .map((s) => [s.subject, s.method, s.signatoryUserId, s.recordedBy])
    .sort()
/** « Régler par prélèvement » by client 1, who signs the mandate with an e-mail code. */
const byDebit = async (id: string, now?: Date) =>
  kit.payByDebit(await kit.as(PEOPLE.client, 'investor', now), id, {
    method: 'email_code',
    deviceId: null,
  })
/** Other accounts, visibly fictitious (zeros) with their check digits, as the portal sends them. */
const OTHER_IBAN = 'FR29 0000 0000 0000 0000 0001 234'
const THIRD_IBAN = 'FR05 0000 0000 0000 0000 0002 345'
/**
 * Opens client 1's file to a change, as a review that falls due does, and puts the file and
 * its account back after.
 */
async function withOpenFile<T>(run: (fileId: string) => Promise<T>) {
  const [file] = await kit.db
    .select()
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
  if (!file) throw new Error('no file')
  const [account] = await kit.db
    .select({ data: t.fileBlock.data })
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, file.id),
        eq(t.fileBlock.kind, 'bank_details'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
  await kit.db
    .update(t.investorFile)
    .set({ status: 'update_due' })
    .where(eq(t.investorFile.id, file.id))
  try {
    return await run(file.id)
  } finally {
    // Open again whatever the test did to it; the account put back is left reviewed.
    await kit.db
      .update(t.investorFile)
      .set({ status: 'update_due' })
      .where(eq(t.investorFile.id, file.id))
    value(
      await saveBlock(kit.db, await kit.client(), file.id, {
        kind: 'bank_details',
        data: account?.data ?? {},
      }),
    )
    await reviewAccount()
    // The whole row, not its status alone: a confirmation sent to compliance takes the
    // approvals away, and the orders of the next tests need the file approved.
    const { id, ...asItWas } = file
    await kit.db.update(t.investorFile).set(asItWas).where(eq(t.investorFile.id, id))
  }
}
/**
 * The account of client 1's file as the middle office leaves it once reviewed: its block
 * validated, which the approval of a file does (`files/service.ts`).
 */
async function reviewAccount() {
  const [file] = await kit.db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
  await kit.db
    .update(t.fileBlock)
    .set({ status: 'up_to_date' })
    .where(
      and(
        eq(t.fileBlock.investorFileId, file?.id as string),
        eq(t.fileBlock.kind, 'bank_details'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
}
/** Takes the account out of client 1's file for one test: its block is superseded, then put back. */
async function withoutAccount<T>(run: () => Promise<T>) {
  const [block] = await kit.db
    .select({ id: t.fileBlock.id })
    .from(t.fileBlock)
    .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
    .where(
      and(
        eq(t.investorFile.holderId, CLIENT_HOLDER),
        eq(t.investorFile.isCurrent, 'yes'),
        eq(t.fileBlock.kind, 'bank_details'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
  if (!block) throw new Error('no bank details')
  await kit.db
    .update(t.fileBlock)
    .set({ supersededAt: new Date() })
    .where(eq(t.fileBlock.id, block.id))
  try {
    return await run()
  } finally {
    await kit.db.update(t.fileBlock).set({ supersededAt: null }).where(eq(t.fileBlock.id, block.id))
  }
}
/**
 * Runs as a user who prepares for client 1 without the right to sign. The grant starts a
 * minute ago: one that starts at the database's `now()`, in microseconds, is not yet started
 * for a session whose clock reads the same millisecond, and the order is then not found.
 */
async function asPreparer<T>(run: (preparer: string) => Promise<T>) {
  const preparer = user('lp3-contact')
  const [grant] = await kit.db
    .insert(t.accessGrant)
    .values({
      userId: preparer,
      scope: 'holder',
      role: 'preparer',
      holderId: CLIENT_HOLDER,
      startsAt: new Date(Date.now() - 60_000),
    })
    .returning({ id: t.accessGrant.id })
  try {
    return await run(preparer)
  } finally {
    await kit.db.delete(t.accessGrant).where(eq(t.accessGrant.id, grant?.id as string))
  }
}
/** Sets a house parameter for one test, and puts its default back after. */
async function withParameter<T>(
  key: string,
  value_: number,
  fallback: number,
  run: () => Promise<T>,
) {
  value(await updateParameter(kit.db, await admin(), key, value_))
  try {
    return await run()
  } finally {
    value(await updateParameter(kit.db, await admin(), key, fallback))
  }
}

/** An approved order whose amount passed the threshold after its debit was collected. */

describe('the parameters of the direct debit (BO-94)', () => {
  // First of the file: no test has written a parameter yet, so these are the seed's rows.
  it('are seeded, the administrator’s to change, and positive whole numbers', async () => {
    const listed = value(await listParameters(kit.db, await admin()))
    expect(listed.find((p) => p.key === DEBIT_THRESHOLD_PARAMETER)?.value).toBe(5_000_000)
    expect(listed.find((p) => p.key === DEBIT_CLEARING_PARAMETER)?.value).toBe(5)
    for (const key of [DEBIT_THRESHOLD_PARAMETER, DEBIT_CLEARING_PARAMETER]) {
      expect(refusal(await updateParameter(kit.db, await kit.compliance(), key, 3))).toMatchObject({
        error: 'forbidden',
      })
      for (const bad of [0, -1, 1.5, '5', null]) {
        expect(refusal(await updateParameter(kit.db, await admin(), key, bad))).toMatchObject({
          fields: { value: 'positive_integer' },
        })
      }
    }
  })
})

describe('the method of a retail order', () => {
  it('is the direct debit when the holder chose nothing, written on the order at its signature', async () => {
    const draft = value(
      await createDraft(kit.db, await kit.adviser(), {
        holderId: CLIENT_HOLDER,
        shareClassId: VCE3_A,
        amount: 2_500_000,
        entryFeeBp: 0,
      }),
    )
    // Before the signature the read says the method the order would take, and that the debit
    // is offered, with the threshold the screen explains it by.
    expect((await read(draft.id, PEOPLE.adviser, 'partner' as never)).paymentMethod).toEqual({
      method: 'direct_debit',
      directDebitOffered: true,
      threshold: DEBIT_THRESHOLD_DEFAULT,
      exception: null,
      mandate: null,
      mandateToSign: false,
      debitWaits: null,
    })
    const signed = await kit.advisedToSigned({
      shareClassId: VCE3_A,
      amount: 2_500_000,
      answers: {},
    })
    expect(signed.answers.paymentMethod).toBe('direct_debit')
    // One act, two signatures: the form's and the mandate's, which names the account of the
    // file and covers its own text, not the order's.
    const reference = mandateReference(signed.reference)
    expect(await signaturesOf(signed.id)).toEqual([
      ['mandate', 'email_code', PEOPLE.client, null],
      ['subscription_form', 'email_code', PEOPLE.client, null],
    ])
    const [mandate] = await kit.db
      .select()
      .from(t.mandate)
      .where(eq(t.mandate.subscriptionId, signed.id))
    const [itsSignature] = await kit.db
      .select()
      .from(t.signature)
      .where(eq(t.signature.id, mandate?.signatureId as string))
    expect([
      mandate?.reference,
      mandate?.holderId,
      mandate?.creditorId,
      mandate?.accountIban,
      mandate?.endedAt,
      mandate?.signedAt.getTime(),
    ]).toEqual([
      reference,
      CLIENT_HOLDER,
      CREDITOR_ID,
      FICTITIOUS_IBAN,
      null,
      signed.signedAt?.getTime(),
    ])
    expect([itsSignature?.subject, itsSignature?.documentFingerprint]).toEqual([
      'mandate',
      mandateFingerprint({
        reference,
        creditorId: CREDITOR_ID,
        holderId: CLIENT_HOLDER,
        accountIban: FICTITIOUS_IBAN,
        accountHolder: mandate?.accountHolder as string,
      }),
    ])
    expect(
      (await history(signed.id, 'subscription.mandate_signed')).map((line) => line.after),
    ).toEqual([{ mandate: reference, method: 'email_code' }])
    // The line of the signature names the mandate too: the answers of an order can change
    // after, the timeline cannot.
    expect((await history(signed.id, 'subscription.signed')).map((line) => line.after)).toEqual([
      {
        status: 'under_review',
        ownerRole: 'middle_office',
        paymentMethod: 'direct_debit',
        mandate: mandateReference(signed.reference),
        method: 'email_code',
      },
    ])
    const now = new Date()
    const approved = value(
      await kit.check(await kit.as(PEOPLE.middle, 'backoffice', now), signed.id),
    )
    expect(approved.status).toBe('approved')
    // The payment expected is a debit: its mandate, its planned day two business days after
    // the approval, and no IBAN to send a transfer to.
    const [expected] = await lines(signed.id)
    const plannedOn = addBusinessDays(parisDay(now), 2)
    expect([
      expected?.status,
      expected?.method,
      expected?.expectedAmount,
      expected?.dedicatedIban,
      expected?.plannedOn,
      expected?.clearsOn,
    ]).toEqual(['expected', 'direct_debit', 2_500_000, null, plannedOn, null])
    expect(expected?.mandate).toEqual({
      reference: `DEMO-MANDAT-${signed.reference}`,
      signedAt: (await orderOf(signed.id)).signedAt?.toISOString(),
      creditorId: CREDITOR_ID,
    })
    expect(await history(expected?.id as string, 'payment.expected')).toEqual([
      {
        before: null,
        after: {
          subscriptionId: signed.id,
          expectedAmount: 2_500_000,
          method: 'direct_debit',
          plannedOn,
        },
        onBehalf: null,
      },
    ])
    // Once signed, the read says the method of the order and its mandate in force, the
    // account by its holder and its last four characters; no debit is left to offer.
    const view = await read(signed.id)
    expect(view.paymentMethod).toEqual({
      method: 'direct_debit',
      directDebitOffered: false,
      threshold: DEBIT_THRESHOLD_DEFAULT,
      exception: null,
      mandate: {
        reference,
        signedAt: mandate?.signedAt,
        creditorId: CREDITOR_ID,
        accountHolder: mandate?.accountHolder,
        ibanLast4: '0000',
      },
      mandateToSign: false,
      debitWaits: null,
    })
    expect([view.payment?.plannedOn, view.payment?.mandate?.creditorId]).toEqual([
      plannedOn,
      CREDITOR_ID,
    ])
  })

  it('stays the transfer the holder chose', async () => {
    const order = await approvedOrder({ paymentMethod: 'transfer' })
    expect((await orderOf(order.id)).answers.paymentMethod).toBe('transfer')
    expect((await history(order.id, 'subscription.signed')).map((line) => line.after)).toEqual([
      {
        status: 'under_review',
        ownerRole: 'middle_office',
        paymentMethod: 'transfer',
        method: 'email_code',
      },
    ])
    expect((await lines(order.id)).map((p) => [p.method, p.plannedOn, p.mandate])).toEqual([
      ['transfer', null, null],
    ])
  })

  it('is the transfer alone above the threshold, the entry fee counted', async () => {
    // 25 000 € and 2 % of fee: 25 500 € to pay. A threshold of 25 500 € offers the debit; one
    // cent less leaves the transfer alone.
    const draft = async () => {
      const opened = value(
        await createDraft(kit.db, await kit.adviser(), {
          holderId: CLIENT_HOLDER,
          shareClassId: VCE3_A,
          amount: 2_500_000,
          entryFeeBp: 200,
        }),
      )
      value(await act(kit.db, await kit.adviser(), opened.id, 'send_to_client'))
      return opened
    }
    await withParameter(DEBIT_THRESHOLD_PARAMETER, 2_550_000, DEBIT_THRESHOLD_DEFAULT, async () => {
      const at = await draft()
      expect((await read(at.id)).paymentMethod).toMatchObject({
        method: 'direct_debit',
        directDebitOffered: true,
        threshold: 2_550_000,
      })
      expect(
        value(await fill(kit.db, await kit.client(), at.id, { answers: DEBIT })).answers,
      ).toEqual(DEBIT)
    })
    await withParameter(DEBIT_THRESHOLD_PARAMETER, 2_549_999, DEBIT_THRESHOLD_DEFAULT, async () => {
      const over = await draft()
      expect((await read(over.id)).paymentMethod).toMatchObject({
        method: 'transfer',
        directDebitOffered: false,
      })
      expect(
        refusal(await fill(kit.db, await kit.client(), over.id, { answers: DEBIT })),
      ).toMatchObject({ fields: { paymentMethod: 'transfer_only' } })
      // Signed with no choice, it is a transfer.
      const signed = await kit.advisedToSigned({
        shareClassId: VCE3_A,
        amount: 2_500_000,
        entryFeeBp: 200,
        answers: {},
      })
      expect(signed.answers.paymentMethod).toBe('transfer')
    })
    // Only the two methods there are.
    const other = await draft()
    expect(
      refusal(
        await fill(kit.db, await kit.client(), other.id, { answers: { paymentMethod: 'cheque' } }),
      ),
    ).toMatchObject({ fields: { paymentMethod: 'unknown' } })
  })

  it('turns to the transfer with the change of amount that passes the threshold', async () => {
    const opened = value(
      await createDraft(kit.db, await kit.adviser(), {
        holderId: CLIENT_HOLDER,
        shareClassId: VCE3_A,
        amount: 2_500_000,
        entryFeeBp: 0,
      }),
    )
    value(await fill(kit.db, await kit.adviser(), opened.id, { answers: DEBIT }))
    const raised = value(await fill(kit.db, await kit.adviser(), opened.id, { amount: 6_000_000 }))
    expect([raised.amount, raised.answers.paymentMethod]).toEqual([6_000_000, 'transfer'])
    // And a debit asked with an amount above it is refused, nothing written.
    expect(
      refusal(await fill(kit.db, await kit.adviser(), opened.id, { answers: DEBIT })),
    ).toMatchObject({ fields: { paymentMethod: 'transfer_only' } })
  })

  it('follows the threshold until the signature, and never after it', async () => {
    // A debit chosen, then a lower threshold: the signature is refused, for the holder to
    // choose again.
    const draft = value(
      await createDraft(kit.db, await kit.adviser(), {
        holderId: CLIENT_HOLDER,
        shareClassId: VCE3_A,
        amount: 2_500_000,
        entryFeeBp: 0,
      }),
    )
    value(await act(kit.db, await kit.adviser(), draft.id, 'send_to_client'))
    value(await fill(kit.db, await kit.client(), draft.id, { answers: DEBIT }))
    value(await act(kit.db, await kit.client(), draft.id, 'complete'))
    value(
      await act(kit.db, await kit.adviser(), draft.id, 'attest', {
        reportDocumentId: await kit.personalDocument(),
      }),
    )
    value(await openKid(kit.db, await kit.client(), draft.id, '2026-02'))
    value(await acceptDeclarations(kit.db, await kit.client(), draft.id, DECLARATION_GROUPS))
    const signedBefore = await kit.advisedToSigned({
      shareClassId: VCE3_A,
      amount: 2_500_000,
      answers: DEBIT,
    })
    const sentBack = await kit.advisedToSigned({
      shareClassId: VCE3_A,
      amount: 2_500_000,
      answers: DEBIT,
    })
    await withParameter(DEBIT_THRESHOLD_PARAMETER, 1_000_000, DEBIT_THRESHOLD_DEFAULT, async () => {
      expect(refusal(await kit.sign(await kit.client(), draft.id))).toMatchObject({
        fields: { paymentMethod: 'transfer_only' },
      })
      expect((await orderOf(draft.id)).signedAt).toBeNull()
      // An order already signed keeps its debit: its mandate was accepted. The read says so.
      expect((await read(signedBefore.id)).paymentMethod).toMatchObject({
        method: 'direct_debit',
        directDebitOffered: false,
        threshold: 1_000_000,
      })
      value(await kit.check(await kit.middle(), signedBefore.id))
      expect((await lines(signedBefore.id)).map((p) => p.method)).toEqual(['direct_debit'])
      // Sent back to be filled again, and filled with nothing that changes its total: the
      // debit it was signed with stays, sent again or not, and so does the signature.
      value(
        await act(kit.db, await kit.middle(), sentBack.id, 'take_over', {
          to: 'awaiting_investor',
          reason: 'Correction demandée',
        }),
      )
      for (const answers of [{}, DEBIT]) {
        const filled = value(await fill(kit.db, await kit.client(), sentBack.id, { answers }))
        expect([filled.answers.paymentMethod, filled.signedAt !== null]).toEqual([
          'direct_debit',
          true,
        ])
      }
      // Its total changes: the order is read against the threshold as it is now, and what was
      // signed is no longer this order.
      const changed = value(
        await fill(kit.db, await kit.adviser(), sentBack.id, { amount: 2_400_000 }),
      )
      expect([changed.answers.paymentMethod, changed.signedAt]).toEqual(['transfer', null])
      expect(
        (await history(sentBack.id, 'subscription.payment_method_changed')).map((l) => l.after),
      ).toEqual([{ paymentMethod: 'transfer', cause: 'threshold' }])
      // Its mandate is no longer in force.
      expect(await mandatesOf(sentBack.id)).toEqual([
        [mandateReference(sentBack.reference), 'threshold', true],
      ])
    })
  })

  it('is no longer an answer once the form is signed: a filling that names another is refused', async () => {
    const back = async (id: string) =>
      value(
        await act(kit.db, await kit.middle(), id, 'take_over', {
          to: 'awaiting_investor',
          reason: 'Correction demandée',
        }),
      )
    // Signed by transfer: a debit comes with its mandate signed, never by a filling. Not the
    // middle office's correction in review, nor anyone's filling of the order sent back.
    const order = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    expect(
      refusal(
        await fill(kit.db, await kit.middle(), order.id, {
          answers: DEBIT,
          reason: 'Mode de paiement corrigé à la demande du client',
        }),
      ),
    ).toMatchObject({ fields: { paymentMethod: 'by_its_action' } })
    await back(order.id)
    for (const who of [kit.client, kit.adviser, kit.middle]) {
      expect(refusal(await fill(kit.db, await who(), order.id, { answers: DEBIT }))).toMatchObject({
        fields: { paymentMethod: 'by_its_action' },
      })
    }
    // The method it has, named again, is no change.
    const same = value(
      await fill(kit.db, await kit.client(), order.id, { answers: { paymentMethod: 'transfer' } }),
    )
    expect([same.answers.paymentMethod, same.signedAt !== null]).toEqual(['transfer', true])
    expect(await mandatesOf(order.id)).toEqual([])
    // Signed with a debit: it is not left by a filling either, whoever fills.
    const debit = await kit.advisedToSigned({
      shareClassId: VCE3_A,
      amount: 2_500_000,
      answers: DEBIT,
    })
    await back(debit.id)
    for (const who of [kit.client, kit.adviser, kit.middle]) {
      expect(
        refusal(
          await fill(kit.db, await who(), debit.id, { answers: { paymentMethod: 'transfer' } }),
        ),
      ).toMatchObject({ fields: { paymentMethod: 'by_its_action' } })
    }
    expect((await orderOf(debit.id)).answers.paymentMethod).toBe('direct_debit')
    // « Régler par virement » does it where the order stands, sent back as in review.
    const left = value(await payByTransfer(kit.db, await kit.client(), debit.id))
    expect([left.status, left.answers.paymentMethod, left.signedAt !== null]).toEqual([
      'awaiting_investor',
      'transfer',
      true,
    ])
    expect(await mandatesOf(debit.id)).toEqual([
      [mandateReference(debit.reference), 'holder_choice', true],
    ])
  })

  it('keeps its mandate when the form is signed again: the mandate is not signed twice', async () => {
    const order = await kit.advisedToSigned({
      shareClassId: VCE3_A,
      amount: 2_500_000,
      answers: DEBIT,
    })
    value(
      await act(kit.db, await kit.middle(), order.id, 'take_over', {
        to: 'awaiting_investor',
        reason: 'Montant à revoir',
      }),
    )
    // Another amount under the threshold: the form is to sign again, the mandate stands.
    const changed = value(await fill(kit.db, await kit.adviser(), order.id, { amount: 2_400_000 }))
    expect([changed.answers.paymentMethod, changed.signedAt]).toEqual(['direct_debit', null])
    // The method stays out of a filling while the mandate is in force.
    expect(
      refusal(
        await fill(kit.db, await kit.client(), order.id, {
          answers: { paymentMethod: 'transfer' },
        }),
      ),
    ).toMatchObject({ fields: { paymentMethod: 'by_its_action' } })
    value(await act(kit.db, await kit.client(), order.id, 'complete'))
    value(
      await act(kit.db, await kit.adviser(), order.id, 'attest', {
        reportDocumentId: await kit.personalDocument(),
      }),
    )
    value(await openKid(kit.db, await kit.client(), order.id, '2026-02'))
    value(await acceptDeclarations(kit.db, await kit.client(), order.id, DECLARATION_GROUPS))
    // Signed again under a threshold lowered since: a later change of the threshold never
    // changes a mandate already signed.
    await withParameter(DEBIT_THRESHOLD_PARAMETER, 1_000_000, DEBIT_THRESHOLD_DEFAULT, async () => {
      const again = value(await kit.sign(await kit.client(), order.id))
      expect(again.answers.paymentMethod).toBe('direct_debit')
    })
    const reference = mandateReference(order.reference)
    expect(await mandatesOf(order.id)).toEqual([[reference, null, false]])
    expect((await signaturesOf(order.id)).map(([subject]) => subject)).toEqual([
      'mandate',
      'subscription_form',
      'subscription_form',
    ])
    // The second signature's line names the mandate it kept.
    expect(
      (await history(order.id, 'subscription.signed')).map((line) => line.after?.mandate),
    ).toEqual([reference, reference])
  })

  it('keeps its amount under the threshold once a debit is collected: a filling never leaves it', async () => {
    const order = await approvedOrder()
    value(await simulate(order.id, 'debit_collected'))
    value(
      await act(kit.db, await kit.middle(), order.id, 'take_over', {
        to: 'awaiting_investor',
        reason: 'Montant à revoir',
      }),
    )
    expect(
      refusal(await fill(kit.db, await kit.adviser(), order.id, { amount: 6_000_000 })),
    ).toMatchObject({ fields: { amount: 'debit_collected' } })
    const kept = await orderOf(order.id)
    expect([kept.amount, kept.answers.paymentMethod]).toEqual([2_500_000, 'direct_debit'])
    expect(await mandatesOf(order.id)).toEqual([[mandateReference(order.reference), null, false]])
    expect(await history(order.id, 'subscription.payment_method_changed')).toEqual([])
    // Another amount under the threshold is taken: the debit stays.
    value(await fill(kit.db, await kit.adviser(), order.id, { amount: 2_400_000 }))
    expect((await orderOf(order.id)).answers.paymentMethod).toBe('direct_debit')
  })
})

describe('the method of an order signed on paper', () => {
  /** An advised order of client 1 ready for its signature, with the answers given. */
  async function toSign(answers?: Record<string, unknown>) {
    const draft = value(
      await createDraft(kit.db, await kit.adviser(), {
        holderId: CLIENT_HOLDER,
        shareClassId: VCE3_A,
        amount: 2_500_000,
        entryFeeBp: 0,
      }),
    )
    value(await act(kit.db, await kit.adviser(), draft.id, 'send_to_client'))
    if (answers) value(await fill(kit.db, await kit.client(), draft.id, { answers }))
    value(await act(kit.db, await kit.client(), draft.id, 'complete'))
    value(
      await act(kit.db, await kit.adviser(), draft.id, 'attest', {
        reportDocumentId: await kit.personalDocument(),
      }),
    )
    return draft
  }
  const onPaper = async (id: string, more: Record<string, unknown> = {}) =>
    act(kit.db, await kit.middle(), id, 'record_offline_signature', {
      documentId: await kit.personalDocument(CLIENT_HOLDER, 'subscription_form'),
      reason: 'Bulletin reçu par courrier',
      ...more,
    })

  it('is the direct debit with the paper mandate uploaded with the form, recorded as a signature of its own', async () => {
    const draft = await toSign()
    const received = new Date()
    const paper = await kit.personalDocument(CLIENT_HOLDER, 'direct_debit_mandate')
    const signed = value(
      await onPaper(draft.id, { receivedAt: received.toISOString(), mandateDocumentId: paper }),
    )
    expect([signed.status, signed.answers.paymentMethod]).toEqual(['under_review', 'direct_debit'])
    const reference = mandateReference(signed.reference)
    expect(
      (await history(draft.id, 'subscription.signed_offline')).map((line) => line.after),
    ).toEqual([
      {
        status: 'under_review',
        ownerRole: 'middle_office',
        paymentMethod: 'direct_debit',
        mandate: reference,
      },
    ])
    // Both are recorded by the middle office, for the holder, at the date the form was
    // received; the mandate's signature names its own scan.
    expect(await signaturesOf(draft.id)).toEqual([
      ['mandate', 'offline_paper', null, PEOPLE.middle],
      ['subscription_form', 'offline_paper', null, PEOPLE.middle],
    ])
    const [mandate] = await kit.db
      .select()
      .from(t.mandate)
      .where(eq(t.mandate.subscriptionId, draft.id))
    const [itsSignature] = await kit.db
      .select()
      .from(t.signature)
      .where(eq(t.signature.id, mandate?.signatureId as string))
    expect([
      mandate?.reference,
      mandate?.accountIban,
      mandate?.signedAt.getTime(),
      itsSignature?.documentFingerprint,
    ]).toEqual([
      reference,
      FICTITIOUS_IBAN,
      received.getTime(),
      `document:${paper}:mandate:${reference}`,
    ])
    // Its own line (« Mandat signé hors ligne »), and the holder is told.
    expect(
      (await history(draft.id, 'subscription.mandate_signed_offline')).map((line) => line.after),
    ).toEqual([{ mandate: reference, method: 'offline_paper' }])
    expect(await history(draft.id, 'subscription.mandate_signed')).toEqual([])
    expect(await noticesOn(draft.id)).toContain(`N16:${PEOPLE.client}`)
  })

  it('is the transfer with no paper mandate, whatever the order said: no debit without a signed mandate', async () => {
    for (const answers of [undefined, DEBIT]) {
      const draft = await toSign(answers)
      const signed = value(await onPaper(draft.id))
      expect([signed.status, signed.answers.paymentMethod]).toEqual(['under_review', 'transfer'])
      expect(
        (await history(draft.id, 'subscription.signed_offline')).map((line) => line.after),
      ).toEqual([{ status: 'under_review', ownerRole: 'middle_office', paymentMethod: 'transfer' }])
      // A form received by post, filed by no adviser: the turn is said, as for a filing (D3 v109).
      expect(
        (await history(draft.id, 'subscription.payment_method_changed')).map((line) => line.after),
      ).toEqual([{ paymentMethod: 'transfer', cause: 'paper_without_mandate' }])
      expect(await mandatesOf(draft.id)).toEqual([])
      expect(await signaturesOf(draft.id)).toEqual([
        ['subscription_form', 'offline_paper', null, PEOPLE.middle],
      ])
      expect(await noticesOn(draft.id)).not.toContain(`N16:${PEOPLE.client}`)
      // The payment expected at the approval is a transfer, once the holder confirmed what was
      // entered for them (BO-21, line 12).
      value(await confirmInformation(kit.db, await kit.client(), draft.id))
      expect(value(await kit.check(await kit.middle(), draft.id)).status).toBe('approved')
      expect((await lines(draft.id)).map((p) => [p.method, p.mandate])).toEqual([
        ['transfer', null],
      ])
    }
    // Already on the transfer, chosen or by the threshold: nothing turns, and no line says so.
    const chosen = await toSign({ paymentMethod: 'transfer' })
    value(await onPaper(chosen.id))
    const above = await toSign(DEBIT)
    await withParameter(DEBIT_THRESHOLD_PARAMETER, 1_000_000, DEBIT_THRESHOLD_DEFAULT, async () => {
      expect(value(await onPaper(above.id)).answers.paymentMethod).toBe('transfer')
    })
    for (const id of [chosen.id, above.id]) {
      expect(await history(id, 'subscription.payment_method_changed')).toEqual([])
    }
  })

  it('refuses a paper mandate that is no document of the holder, or for an order that pays by transfer', async () => {
    const draft = await toSign()
    expect(
      refusal(
        await onPaper(draft.id, { mandateDocumentId: '00000000-0000-4000-8000-000000000000' }),
      ),
    ).toMatchObject({ fields: { mandateDocumentId: 'unknown' } })
    const byTransfer = await toSign({ paymentMethod: 'transfer' })
    const paper = await kit.personalDocument(CLIENT_HOLDER, 'direct_debit_mandate')
    // Refused before the screening: the provider is not asked (#807).
    let asked = 0
    const screening = {
      name: 'opensanctions',
      match: async () => {
        asked++
        return []
      },
    }
    expect(
      refusal(await onPaper(byTransfer.id, { mandateDocumentId: paper, screening })),
    ).toMatchObject({ fields: { mandateDocumentId: 'not_direct_debit' } })
    expect(asked).toBe(0)
    // The mandate's own refusal too, as an online signature: no account, nothing asked.
    const noAccount = await toSign()
    const itsPaper = await kit.personalDocument(CLIENT_HOLDER, 'direct_debit_mandate')
    await withoutAccount(async () => {
      expect(
        refusal(await onPaper(noAccount.id, { mandateDocumentId: itsPaper, screening })),
      ).toMatchObject({ fields: { paymentMethod: 'no_bank_account' } })
    })
    expect(asked).toBe(0)
    // Above the threshold too: the transfer is the only method.
    await withParameter(DEBIT_THRESHOLD_PARAMETER, 1_000_000, DEBIT_THRESHOLD_DEFAULT, async () => {
      expect(refusal(await onPaper(draft.id, { mandateDocumentId: paper }))).toMatchObject({
        fields: { mandateDocumentId: 'not_direct_debit' },
      })
    })
    // A scan of its own: not the form's, nor one another signature names.
    const form = await kit.personalDocument(CLIENT_HOLDER, 'subscription_form')
    expect(
      refusal(
        await act(kit.db, await kit.middle(), draft.id, 'record_offline_signature', {
          documentId: form,
          reason: 'Bulletin reçu par courrier',
          mandateDocumentId: form,
        }),
      ),
    ).toMatchObject({ fields: { mandateDocumentId: 'form_scan' } })
    const other = await toSign()
    value(await onPaper(other.id, { mandateDocumentId: paper }))
    expect(refusal(await onPaper(draft.id, { mandateDocumentId: paper }))).toMatchObject({
      fields: { mandateDocumentId: 'already_used' },
    })
    const otherForm = await kit.personalDocument(CLIENT_HOLDER, 'subscription_form')
    const third = await toSign()
    value(await onPaper(third.id, { documentId: otherForm }))
    expect(refusal(await onPaper(draft.id, { mandateDocumentId: otherForm }))).toMatchObject({
      fields: { mandateDocumentId: 'already_used' },
    })
    // Nor the other way: a mandate's scan is no form of another order.
    expect(refusal(await onPaper(draft.id, { documentId: paper }))).toMatchObject({
      fields: { documentId: 'already_used' },
    })
    // Two recordings at once on one scan: one takes it.
    const shared = await kit.personalDocument(CLIENT_HOLDER, 'direct_debit_mandate')
    const [first, second] = [await toSign(), await toSign()]
    const both = await Promise.all(
      [first, second].map((order) => onPaper(order.id, { mandateDocumentId: shared })),
    )
    expect(both.map((outcome) => outcome.ok).sort()).toEqual([false, true])
    for (const id of [draft.id, byTransfer.id]) {
      expect((await orderOf(id)).signedAt).toBeNull()
      expect(await mandatesOf(id)).toEqual([])
      expect(await signaturesOf(id)).toEqual([])
    }
  })

  // Lot 6: the route passes the platform's provider (live in production); the paper signature
  // screens with it, as the online one does.
  it('is screened with the provider it is given', async () => {
    const draft = await toSign()
    const live = { name: 'opensanctions', match: async () => [] }
    value(await onPaper(draft.id, { screening: live }))
    const runs = await kit.db
      .select({ provider: t.screeningRun.provider })
      .from(t.screeningRun)
      .where(eq(t.screeningRun.subscriptionId, draft.id))
    expect(runs.map((r) => r.provider)).toEqual(['opensanctions'])
  })
})

describe('the day a debit is planned', () => {
  it('follows the approval: an order approved again after a step back plans its debit anew', async () => {
    const order = await approvedOrder()
    const [first] = await lines(order.id)
    value(
      await act(kit.db, await kit.middle(), order.id, 'take_over', {
        to: 'under_review',
        reason: 'Contrôle à refaire',
      }),
    )
    // Approved again a week later, nothing else changed: the same payment, planned from that day.
    const later = new Date(Date.now() + 7 * 86_400_000)
    const again = value(await kit.check(await kit.as(PEOPLE.middle, 'backoffice', later), order.id))
    expect(again.status).toBe('approved')
    const plannedOn = addBusinessDays(parisDay(later), 2)
    const after = await lines(order.id)
    expect(after.map((p) => [p.id, p.status, p.method, p.expectedAmount, p.plannedOn])).toEqual([
      [first?.id, 'expected', 'direct_debit', 2_500_000, plannedOn],
    ])
    expect(first?.plannedOn !== plannedOn).toBe(true)
    expect((await history(first?.id as string, 'payment.expected')).slice(1)).toEqual([
      {
        before: { expectedAmount: 2_500_000, method: 'direct_debit', plannedOn: first?.plannedOn },
        after: {
          subscriptionId: order.id,
          expectedAmount: 2_500_000,
          method: 'direct_debit',
          plannedOn,
        },
        onBehalf: null,
      },
    ])
  })
})

describe('a direct debit collected (« Simuler un prélèvement »)', () => {
  it('is received and inside its clearing delay: the order waits, nothing more is expected', async () => {
    const order = await approvedOrder()
    // No transfer is simulated while a debit is expected, and a debit has no other amount.
    expect(refusal(await simulate(order.id, 'exact'))).toMatchObject({
      fields: { scenario: 'debit_expected' },
    })
    expect(
      refusal(
        await simulateIncoming(kit.db, await kit.middle(), order.id, 'debit_collected', 1_000_000),
      ),
    ).toMatchObject({ fields: { amount: 'transfer_only' } })
    // Nothing is collected yet: nothing to clear.
    expect(refusal(await simulate(order.id, 'debit_cleared'))).toMatchObject({
      fields: { scenario: 'no_debit_collected' },
    })
    const now = new Date()
    const collected = value(await simulate(order.id, 'debit_collected', now))
    const clearsOn = addBusinessDays(parisDay(now), DEBIT_CLEARING_DEFAULT)
    expect([
      collected.status,
      collected.receivedAmount,
      collected.clearsOn,
      collected.matchedAt,
      collected.mismatchReason,
    ]).toEqual(['received', 2_500_000, clearsOn, null, null])
    expect(await history(collected.id, 'payment.received')).toEqual([
      {
        before: { status: 'expected' },
        after: { status: 'received', method: 'direct_debit', clearsOn },
        onBehalf: null,
      },
    ])
    // The order waits at `approved`: the debit is neither matched nor to check, nothing is
    // left to pay, no payment is expected and nobody has a task.
    const view = await read(order.id)
    expect(view.status).toBe('approved')
    expect(view.funds).toEqual({
      asked: 2_500_000,
      matched: 0,
      toCheck: 0,
      clearing: 2_500_000,
      refunded: 0,
      remainder: 0,
      surplus: 0,
    })
    expect([view.payment?.status, view.payment?.clearsOn]).toEqual(['received', clearsOn])
    expect((await lines(order.id)).map((p) => p.status)).toEqual(['received'])
    expect((await openTasks(order.id)).filter((task) => task.includes('payment'))).toEqual([])
    // A second collection finds no debit expected; the middle office does not send a debit
    // back by hand.
    expect(refusal(await simulate(order.id, 'debit_collected'))).toMatchObject({
      fields: { scenario: 'no_debit_expected' },
    })
    expect(
      refusal(await rejectPayment(kit.db, await kit.middle(), collected.id, 'Erreur')),
    ).toMatchObject({ fields: { payment: 'direct_debit' } })
    // Left cleared, so that the daily run of this file finds its own debit alone.
    value(await simulate(order.id, 'debit_cleared'))
  })

  it('counts its delay in the business days the house sets', async () => {
    const order = await approvedOrder()
    await withParameter(DEBIT_CLEARING_PARAMETER, 1, DEBIT_CLEARING_DEFAULT, async () => {
      // Collected on Friday 27 November 2026: received from Monday.
      const friday = new Date('2026-11-27T10:00:00Z')
      const collected = value(await simulate(order.id, 'debit_collected', friday))
      expect(collected.clearsOn).toBe('2026-11-30')
    })
    value(await simulate(order.id, 'debit_cleared'))
  })

  it('is matched by the simulation, which says so, and the order is funded', async () => {
    const order = await approvedOrder()
    const collected = value(await simulate(order.id, 'debit_collected'))
    const cleared = value(await simulate(order.id, 'debit_cleared'))
    expect([cleared.id, cleared.status, cleared.matchedAt !== null, cleared.matchedBy]).toEqual([
      collected.id,
      'matched',
      true,
      null,
    ])
    expect(await history(cleared.id, 'payment.matched')).toEqual([
      {
        before: { status: 'received' },
        after: {
          status: 'matched',
          cleared: 'simulated',
          expectedAmount: 2_500_000,
          receivedAmount: 2_500_000,
        },
        onBehalf: null,
      },
    ])
    expect((await orderOf(order.id)).status).toBe('funded')
  })
})

describe('a direct debit collected for an order that ends', () => {
  it('is refunded with the order, inside its delay as after it', async () => {
    const order = await approvedOrder()
    const collected = value(await simulate(order.id, 'debit_collected'))
    const ended = value(
      await act(kit.db, await kit.middle(), order.id, 'cancel', {
        reason: 'Demande du client',
        sharedReason: 'Annulée à sa demande.',
      }),
    )
    expect(ended.status).toBe('cancelled')
    expect((await lines(order.id)).map((p) => [p.method, p.status])).toEqual([
      ['direct_debit', 'refunded'],
    ])
    expect((await history(collected.id, 'payment.refunded')).map((line) => line.after)).toEqual([
      { status: 'refunded', amount: 2_500_000 },
    ])
    // Nothing more is debited for an order that ended: its mandate is no longer in force.
    expect(await mandatesOf(order.id)).toEqual([
      [mandateReference(order.reference), 'order_ended', true],
    ])
    expect(
      (await history(order.id, 'subscription.mandate_ended')).map((line) => line.after),
    ).toEqual([{ mandate: mandateReference(order.reference), cause: 'order_ended' }])
    // Nothing is left for the daily run to clear.
    const later = new Date(`${collected.clearsOn}T11:00:00Z`)
    expect(value(await runFileSchedule(kit.db, await admin(later))).debitsCleared).toBe(0)
  })
})

describe('a direct debit sent back by the bank', () => {
  it('is rejected as a debit: the order turns to the transfer and stays signed, N18 and a task', async () => {
    const order = await approvedOrder()
    const collected = value(await simulate(order.id, 'debit_collected'))
    const rejected = value(await simulate(order.id, 'debit_rejected'))
    expect([rejected.id, rejected.status, rejected.rejectedAs]).toEqual([
      collected.id,
      'rejected',
      'debit_rejected',
    ])
    expect(await history(rejected.id, 'payment.rejected')).toEqual([
      {
        before: { status: 'received' },
        after: { status: 'rejected', rejectedAs: 'debit_rejected' },
        onBehalf: null,
      },
    ])
    // The method of the order is the transfer now, and its line says why.
    expect((await orderOf(order.id)).answers.paymentMethod).toBe('transfer')
    expect(await history(order.id, 'subscription.payment_method_changed')).toEqual([
      {
        before: { paymentMethod: 'direct_debit' },
        after: { paymentMethod: 'transfer', cause: 'debit_rejected' },
        onBehalf: null,
      },
    ])
    // Its mandate ended with it.
    expect(await mandatesOf(order.id)).toEqual([
      [mandateReference(order.reference), 'debit_rejected', true],
    ])
    // The payment expected next is a transfer, under its own reference, to the order's IBAN.
    const [, next] = await lines(order.id)
    expect([
      next?.status,
      next?.method,
      next?.expectedAmount,
      next?.reference,
      next?.dedicatedIban,
      next?.mandate,
      next?.plannedOn,
    ]).toEqual([
      'expected',
      'transfer',
      2_500_000,
      `DEMO-${order.reference}-2`,
      dedicatedIbanOf(order.reference),
      null,
      null,
    ])
    // The investor and the adviser are told (N18), and the middle office has its task.
    expect(await noticesOn(next?.id as string)).toEqual(
      [`N18:${PEOPLE.adviser}`, `N18:${PEOPLE.client}`].sort(),
    )
    expect(await openTasks(order.id)).toContain(`middle_office:${DEBIT_REJECTED_TASK}`)
    // Each by e-mail too, the notice E5, which names no amount.
    const mails = await kit.db
      .select({
        to: t.outboxMessage.recipientUserId,
        template: t.outboxMessage.template,
        params: t.outboxMessage.params,
      })
      .from(t.outboxMessage)
      .innerJoin(t.notification, eq(t.notification.id, t.outboxMessage.notificationId))
      .where(and(eq(t.notification.subjectId, next?.id as string), eq(t.notification.code, 'N18')))
    expect(mails.map((m) => `${m.template}:${m.to}`).sort()).toEqual(
      [`notice.E5:${PEOPLE.adviser}`, `notice.E5:${PEOPLE.client}`].sort(),
    )
    expect(mails.map((m) => Object.keys(m.params).sort())).toEqual([
      ['code', 'locale', 'target'],
      ['code', 'locale', 'target'],
    ])
    const view = await read(order.id, PEOPLE.client, 'investor' as never)
    expect([view.paymentMethod.method, view.payment?.method, view.funds?.remainder]).toEqual([
      'transfer',
      'transfer',
      2_500_000,
    ])
    // The order is still signed: the transfer that pays it is matched and the order funded.
    const paid = value(await simulate(order.id, 'exact'))
    expect([paid.id, paid.status]).toEqual([next?.id, 'matched'])
    expect((await orderOf(order.id)).status).toBe('funded')
    expect(await openTasks(order.id)).not.toContain(`middle_office:${DEBIT_REJECTED_TASK}`)
  })

  it('is rejected at its date, not before, when nothing was collected', async () => {
    const order = await approvedOrder()
    const [planned] = await lines(order.id)
    // Planned two business days on: no bank has it yet.
    expect(refusal(await simulate(order.id, 'debit_rejected'))).toMatchObject({
      fields: { scenario: 'not_due' },
    })
    const onItsDay = new Date(`${planned?.plannedOn}T11:00:00Z`)
    const rejected = value(await simulate(order.id, 'debit_rejected', onItsDay))
    expect([rejected.id, rejected.status, rejected.rejectedAs, rejected.receivedAmount]).toEqual([
      planned?.id,
      'rejected',
      'debit_rejected',
      null,
    ])
    expect((await lines(order.id)).map((p) => [p.status, p.method])).toEqual([
      ['rejected', 'direct_debit'],
      ['expected', 'transfer'],
    ])
    // No debit is left to send back.
    expect(refusal(await simulate(order.id, 'debit_rejected', onItsDay))).toMatchObject({
      fields: { scenario: 'no_debit_expected' },
    })
  })

  it('is rejected inside its delay once collected, not from the day it counts as received', async () => {
    const order = await approvedOrder()
    const collected = value(await simulate(order.id, 'debit_collected'))
    const onTheDay = new Date(`${collected.clearsOn}T11:00:00Z`)
    expect(refusal(await simulate(order.id, 'debit_rejected', onTheDay))).toMatchObject({
      fields: { scenario: 'delay_passed' },
    })
    const dayBefore = new Date(onTheDay)
    dayBefore.setUTCDate(dayBefore.getUTCDate() - 1)
    expect(value(await simulate(order.id, 'debit_rejected', dayBefore)).status).toBe('rejected')
  })

  it('can be tried again: « Régler par prélèvement » signs a new mandate for the transfer expected', async () => {
    const order = await approvedOrder()
    value(await simulate(order.id, 'debit_collected'))
    value(await simulate(order.id, 'debit_rejected'))
    const now = new Date()
    const again = value(await byDebit(order.id, now))
    expect(again.answers.paymentMethod).toBe('direct_debit')
    const reference = mandateReference(order.reference)
    expect(await mandatesOf(order.id)).toEqual([
      [reference, 'debit_rejected', true],
      [`${reference}-2`, null, false],
    ])
    // The transfer expected after the rejection is the debit now, on the new mandate.
    expect(
      (await lines(order.id)).map((p) => [p.status, p.method, p.mandate?.reference, p.plannedOn]),
    ).toEqual([
      ['rejected', 'direct_debit', reference, expect.any(String)],
      ['expected', 'direct_debit', `${reference}-2`, addBusinessDays(parisDay(now), 2)],
    ])
    // The middle office no longer has a transfer to ask for.
    expect(await openTasks(order.id)).not.toContain(`middle_office:${DEBIT_REJECTED_TASK}`)
    value(await simulate(order.id, 'debit_collected'))
    value(await simulate(order.id, 'debit_cleared'))
    expect((await orderOf(order.id)).status).toBe('funded')
  })

  it('is told apart from a transfer the middle office sends back', async () => {
    const order = await approvedOrder({ paymentMethod: 'transfer' })
    const short = value(await simulate(order.id, 'wrong_amount'))
    const sent = value(await rejectPayment(kit.db, await kit.middle(), short.id, 'Montant erroné'))
    expect([sent.status, sent.rejectedAs]).toEqual(['rejected', 'sent_back'])
    expect((await history(sent.id, 'payment.rejected')).map((line) => line.after)).toEqual([
      { status: 'rejected', rejectedAs: 'sent_back' },
    ])
    // A debit scenario finds no debit on a transfer order.
    expect(refusal(await simulate(order.id, 'debit_collected'))).toMatchObject({
      fields: { scenario: 'no_debit_expected' },
    })
    // The method did not change: no notice of a rejected debit, no task for it.
    expect((await orderOf(order.id)).answers.paymentMethod).toBe('transfer')
    expect(await openTasks(order.id)).not.toContain(`middle_office:${DEBIT_REJECTED_TASK}`)
  })

  it('is said on a rejected payment only, and as one of the two (the table’s check)', async () => {
    const order = await approvedOrder()
    const [planned] = await lines(order.id)
    const write = (rejectedAs: string) =>
      kit.db
        .update(t.payment)
        .set({ rejectedAs: rejectedAs as 'sent_back' })
        .where(eq(t.payment.id, planned?.id as string))
    const refusedByCheck = async (rejectedAs: string) => {
      try {
        await write(rejectedAs)
        return false
      } catch (error) {
        const failure = error as { message: string; cause?: { message?: string } }
        return `${failure.message} ${failure.cause?.message ?? ''}`.includes('payment_rejected_as')
      }
    }
    // Not on a payment that is not rejected.
    expect(await refusedByCheck('debit_rejected')).toBe(true)
    value(await simulate(order.id, 'debit_collected'))
    value(await simulate(order.id, 'debit_rejected'))
    // Nor another word on one that is.
    expect(await refusedByCheck('refused')).toBe(true)
    expect(await refusedByCheck('sent_back')).toBe(false)
    expect((await lines(order.id))[0]?.rejectedAs).toBe('sent_back')
  })
})

describe('« Régler par virement »', () => {
  it('turns a signed order to the transfer while nothing is collected, the same payment rewritten', async () => {
    const order = await approvedOrder()
    const [planned] = await lines(order.id)
    const turned = value(await payByTransfer(kit.db, await kit.client(), order.id))
    expect([turned.answers.paymentMethod, turned.status, turned.signedAt !== null]).toEqual([
      'transfer',
      'approved',
      true,
    ])
    expect(await history(order.id, 'subscription.payment_method_changed')).toEqual([
      {
        before: { paymentMethod: 'direct_debit' },
        after: { paymentMethod: 'transfer', cause: 'holder_choice' },
        onBehalf: null,
      },
    ])
    // The planned debit is no longer: the transfer instructions take its place.
    expect(
      (await lines(order.id)).map((p) => [
        p.id,
        p.status,
        p.method,
        p.reference,
        p.dedicatedIban,
        p.mandate,
        p.plannedOn,
      ]),
    ).toEqual([
      [
        planned?.id,
        'expected',
        'transfer',
        `DEMO-${order.reference}`,
        dedicatedIbanOf(order.reference),
        null,
        null,
      ],
    ])
    // Once only, and the transfer pays the order.
    expect(refusal(await payByTransfer(kit.db, await kit.client(), order.id))).toMatchObject({
      fields: { paymentMethod: 'not_direct_debit' },
    })
    value(await simulate(order.id, 'exact'))
    expect((await orderOf(order.id)).status).toBe('funded')
    expect(refusal(await payByTransfer(kit.db, await kit.client(), order.id))).toMatchObject({
      error: 'wrong_status',
    })
  })

  it('is refused once the debit is collected, before the signature, and to those it is not for', async () => {
    const order = await approvedOrder()
    // Not the adviser's, nor the staff's who do not record payments.
    expect(refusal(await payByTransfer(kit.db, await kit.adviser(), order.id))).toMatchObject({
      status: 403,
    })
    for (const staff of [PEOPLE.sales, PEOPLE.compliance]) {
      expect(
        refusal(
          await payByTransfer(kit.db, await kit.as(staff, 'backoffice'), order.id, 'Demande'),
        ),
      ).toMatchObject({ status: 403 })
    }
    // An investor of another client does not find the order. One who prepares for this holder
    // without the right to sign finds it and is refused: the mandate is the signatory's to leave.
    const other = user('lp3-contact')
    expect(
      refusal(await payByTransfer(kit.db, await kit.as(other, 'investor'), order.id)),
    ).toMatchObject({ status: 404 })
    await asPreparer(async (preparer) => {
      expect(
        refusal(await payByTransfer(kit.db, await kit.as(preparer, 'investor'), order.id)),
      ).toMatchObject({ status: 403 })
    })
    expect((await orderOf(order.id)).answers.paymentMethod).toBe('direct_debit')
    value(await simulate(order.id, 'debit_collected'))
    expect(refusal(await payByTransfer(kit.db, await kit.client(), order.id))).toMatchObject({
      fields: { paymentMethod: 'debit_collected' },
    })
    expect((await orderOf(order.id)).answers.paymentMethod).toBe('direct_debit')
    value(await simulate(order.id, 'debit_cleared'))
    // Before the signature the method is an answer of the journey, filled as the others.
    const draft = value(
      await createDraft(kit.db, await kit.adviser(), {
        holderId: CLIENT_HOLDER,
        shareClassId: VCE3_A,
        amount: 2_500_000,
        entryFeeBp: 0,
      }),
    )
    value(await act(kit.db, await kit.adviser(), draft.id, 'send_to_client'))
    value(await fill(kit.db, await kit.client(), draft.id, { answers: DEBIT }))
    expect(refusal(await payByTransfer(kit.db, await kit.client(), draft.id))).toMatchObject({
      error: 'wrong_status',
    })
    // The switch reads no signature of its own: the steps it is open at are closed to an order
    // not signed, whoever moves it (« Complément demandé » is opened by a request, never by a
    // take-over, #323).
    for (const to of ['under_review', 'approved'] as const) {
      expect(
        refusal(
          await act(kit.db, await kit.middle(), draft.id, 'take_over', {
            to,
            reason: 'Reprise du dossier',
          }),
        ),
      ).toMatchObject({ error: 'gate', gate: 'signature' })
    }
  })

  it('is refused once the debit is matched, as inside its delay, wherever the order stands', async () => {
    const order = await approvedOrder()
    value(await simulate(order.id, 'debit_collected'))
    value(await simulate(order.id, 'debit_cleared'))
    const back = async (to: 'under_review' | 'awaiting_investor') =>
      value(
        await act(kit.db, await kit.middle(), order.id, 'take_over', {
          to,
          reason: 'Contrôle à refaire',
        }),
      )
    await back('under_review')
    expect(refusal(await payByTransfer(kit.db, await kit.client(), order.id))).toMatchObject({
      fields: { paymentMethod: 'debit_collected' },
    })
    await back('awaiting_investor')
    expect(refusal(await payByTransfer(kit.db, await kit.client(), order.id))).toMatchObject({
      fields: { paymentMethod: 'debit_collected' },
    })
    expect((await orderOf(order.id)).answers.paymentMethod).toBe('direct_debit')
    expect(await history(order.id, 'subscription.payment_method_changed')).toEqual([])
    // The mandate the debit was collected on stays in force.
    expect(await mandatesOf(order.id)).toEqual([[mandateReference(order.reference), null, false]])
  })

  it('rewrites the debit an order kept from its approval when it stepped back to the review', async () => {
    const order = await approvedOrder()
    value(
      await act(kit.db, await kit.middle(), order.id, 'take_over', {
        to: 'under_review',
        reason: 'Contrôle à refaire',
      }),
    )
    expect((await lines(order.id)).map((p) => [p.status, p.method])).toEqual([
      ['expected', 'direct_debit'],
    ])
    value(await payByTransfer(kit.db, await kit.client(), order.id))
    expect(
      (await lines(order.id)).map((p) => [p.status, p.method, p.mandate, p.plannedOn]),
    ).toEqual([['expected', 'transfer', null, null]])
  })

  it('is done by the middle office on the holder’s behalf, with a reason, before the approval too: the holder and the adviser are told (N18)', async () => {
    const signed = await kit.advisedToSigned({
      shareClassId: VCE3_A,
      amount: 2_500_000,
      answers: DEBIT,
    })
    expect(signed.status).toBe('under_review')
    // « Passer au virement » asks for its reason.
    for (const reason of [undefined, null, '', '  ']) {
      expect(
        refusal(await payByTransfer(kit.db, await kit.middle(), signed.id, reason)),
      ).toMatchObject({ fields: { reason: 'required' } })
    }
    expect((await orderOf(signed.id)).answers.paymentMethod).toBe('direct_debit')
    const turned = value(
      await payByTransfer(
        kit.db,
        await kit.middle(),
        signed.id,
        ' Demande du client par téléphone ',
      ),
    )
    expect(turned.answers.paymentMethod).toBe('transfer')
    const [line] = await kit.db
      .select({
        before: t.timelineEvent.before,
        after: t.timelineEvent.after,
        onBehalf: t.timelineEvent.onBehalfOfHolderId,
        reason: t.timelineEvent.reason,
      })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, signed.id),
          eq(t.timelineEvent.action, 'subscription.payment_method_changed'),
        ),
      )
    expect(line).toEqual({
      before: { paymentMethod: 'direct_debit' },
      after: { paymentMethod: 'transfer', cause: 'holder_choice' },
      onBehalf: CLIENT_HOLDER,
      reason: 'Demande du client par téléphone',
    })
    // Told as after a debit sent back: the investor and the adviser, on the order while no
    // payment is expected yet.
    expect((await noticesOn(signed.id)).filter((notice) => notice.startsWith('N18'))).toEqual(
      [`N18:${PEOPLE.adviser}`, `N18:${PEOPLE.client}`].sort(),
    )
    expect(await mandatesOf(signed.id)).toEqual([
      [mandateReference(signed.reference), 'holder_choice', true],
    ])
    // No payment yet: the one expected at the approval is a transfer, and the order is still
    // signed for the check.
    expect(await lines(signed.id)).toEqual([])
    expect(value(await kit.check(await kit.middle(), signed.id)).status).toBe('approved')
    expect((await lines(signed.id)).map((p) => p.method)).toEqual(['transfer'])
    // On an approved order the notice opens the payment expected, now a transfer; the holder's
    // own switch tells nobody.
    const approved = await approvedOrder()
    value(await payByTransfer(kit.db, await kit.middle(), approved.id, 'Demande du client'))
    const [expected] = await lines(approved.id)
    expect(await noticesOn(expected?.id as string)).toEqual(
      [`N18:${PEOPLE.adviser}`, `N18:${PEOPLE.client}`].sort(),
    )
    const own = await approvedOrder()
    value(await payByTransfer(kit.db, await kit.client(), own.id))
    const [itsLine] = await lines(own.id)
    expect(
      [...(await noticesOn(own.id)), ...(await noticesOn(itsLine?.id as string))].filter((notice) =>
        notice.startsWith('N18'),
      ),
    ).toEqual([])
  })

  it('stays open while the order is sent back for information', async () => {
    const signed = await kit.advisedToSigned({
      shareClassId: VCE3_A,
      amount: 2_500_000,
      answers: DEBIT,
    })
    value(
      await act(kit.db, await kit.middle(), signed.id, 'request_info', {
        subject: 'Pièce demandée',
        addressee: 'adviser',
      }),
    )
    const turned = value(await payByTransfer(kit.db, await kit.client(), signed.id))
    expect([turned.status, turned.answers.paymentMethod, turned.signedAt !== null]).toEqual([
      'info_requested',
      'transfer',
      true,
    ])
  })
})

describe('the table of mandates', () => {
  it('holds one mandate in force per order, a unique reference, and an end with its cause (its checks)', async () => {
    const order = await kit.advisedToSigned({
      shareClassId: VCE3_A,
      amount: 2_500_000,
      answers: DEBIT,
    })
    const [mandate] = await kit.db
      .select()
      .from(t.mandate)
      .where(eq(t.mandate.subscriptionId, order.id))
    if (!mandate) throw new Error('no mandate')
    const refusedBy = async (constraint: string, write: () => Promise<unknown>) => {
      try {
        await write()
        return false
      } catch (error) {
        const failure = error as { message: string; cause?: { message?: string } }
        return `${failure.message} ${failure.cause?.message ?? ''}`.includes(constraint)
      }
    }
    const { id: _id, ...copy } = mandate
    // A second mandate in force for the same order.
    expect(
      await refusedBy('mandate_in_force_key', () =>
        kit.db.insert(t.mandate).values({ ...copy, reference: `${mandate.reference}-2` }),
      ),
    ).toBe(true)
    // The same reference twice, even on a mandate that ended.
    expect(
      await refusedBy('mandate_reference_key', () =>
        kit.db.insert(t.mandate).values({ ...copy, endedAt: new Date(), endedAs: 'holder_choice' }),
      ),
    ).toBe(true)
    // An end with no cause, a cause with no end, a cause that is none of the five.
    const end = (endedAt: Date | null, endedAs: string | null) =>
      kit.db
        .update(t.mandate)
        .set({ endedAt, endedAs: endedAs as 'holder_choice' })
        .where(eq(t.mandate.id, mandate.id))
    expect(await refusedBy('mandate_ended', () => end(new Date(), null))).toBe(true)
    expect(await refusedBy('mandate_ended', () => end(null, 'holder_choice'))).toBe(true)
    expect(await refusedBy('mandate_ended', () => end(new Date(), 'lost'))).toBe(true)
    for (const cause of [
      'holder_choice',
      'threshold',
      'debit_rejected',
      'account_changed',
      'order_ended',
    ]) {
      expect(await refusedBy('mandate_ended', () => end(new Date(), cause))).toBe(false)
    }
    // Ended, the order may have another in force.
    expect(
      await refusedBy('mandate_in_force_key', () =>
        kit.db.insert(t.mandate).values({ ...copy, reference: `${mandate.reference}-2` }),
      ),
    ).toBe(false)
  })
})

describe('« Régler par prélèvement »', () => {
  it('signs a mandate, and only the mandate: an order signed by transfer pays by debit', async () => {
    const signed = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    expect([signed.status, signed.answers.paymentMethod]).toEqual(['under_review', 'transfer'])
    // The debit is offered to the order: at or under the threshold, nothing received, no mandate.
    expect((await read(signed.id, PEOPLE.client, 'investor' as never)).paymentMethod).toEqual({
      method: 'transfer',
      directDebitOffered: true,
      threshold: DEBIT_THRESHOLD_DEFAULT,
      exception: null,
      mandate: null,
      mandateToSign: false,
      debitWaits: null,
    })
    const turned = value(await byDebit(signed.id))
    // The form is not signed again: its date and its one signature stand.
    expect([turned.status, turned.answers.paymentMethod, turned.signedAt?.getTime()]).toEqual([
      'under_review',
      'direct_debit',
      signed.signedAt?.getTime(),
    ])
    expect(await signaturesOf(signed.id)).toEqual([
      ['mandate', 'email_code', PEOPLE.client, null],
      ['subscription_form', 'email_code', PEOPLE.client, null],
    ])
    const reference = mandateReference(signed.reference)
    expect(await mandatesOf(signed.id)).toEqual([[reference, null, false]])
    expect(await history(signed.id, 'subscription.payment_method_changed')).toEqual([
      {
        before: { paymentMethod: 'transfer' },
        after: { paymentMethod: 'direct_debit', cause: 'holder_choice', mandate: reference },
        onBehalf: null,
      },
    ])
    expect(
      (await history(signed.id, 'subscription.mandate_signed')).map((line) => line.after),
    ).toEqual([{ mandate: reference, method: 'email_code' }])
    const view = await read(signed.id, PEOPLE.client, 'investor' as never)
    expect(view.paymentMethod).toMatchObject({
      method: 'direct_debit',
      directDebitOffered: false,
      mandate: { reference, creditorId: CREDITOR_ID, ibanLast4: '0000' },
      mandateToSign: false,
      debitWaits: null,
    })
    // Once only; and the payment expected at the approval is the debit, on this mandate.
    expect(refusal(await byDebit(signed.id))).toMatchObject({
      fields: { paymentMethod: 'already_direct_debit' },
    })
    expect(await lines(signed.id)).toEqual([])
    expect(value(await kit.check(await kit.middle(), signed.id)).status).toBe('approved')
    expect((await lines(signed.id)).map((p) => [p.method, p.mandate?.reference])).toEqual([
      ['direct_debit', reference],
    ])
  })

  it('is signed by Face ID too, on the device named', async () => {
    const signed = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    const device = await kit.faceIdDevice(PEOPLE.client, { platform: 'android' })
    value(
      await kit.payByDebit(
        await kit.client(),
        signed.id,
        await kit.faceId(await kit.client(), device, 'mandate', signed.id),
      ),
    )
    const [signature] = await kit.db
      .select()
      .from(t.signature)
      .where(and(eq(t.signature.subscriptionId, signed.id), eq(t.signature.subject, 'mandate')))
    expect([signature?.method, signature?.deviceId, signature?.signatoryUserId]).toEqual([
      'face_id',
      device.id,
      PEOPLE.client,
    ])
    // The mandate's line says the phone that signed (#494).
    expect((await history(signed.id, 'subscription.mandate_signed')).map((l) => l.after)).toEqual([
      { mandate: mandateReference(signed.reference), method: 'face_id', platform: 'android' },
    ])
    // The mandate used its challenge up (#393).
    const [challenge] = await kit.db
      .select({ usedAt: t.signingChallenge.usedAt })
      .from(t.signingChallenge)
      .where(eq(t.signingChallenge.subscriptionId, signed.id))
    expect(challenge?.usedAt instanceof Date).toBe(true)
  })

  it('rewrites the transfer expected of an approved order as a debit planned from that day, and comes back with a new mandate', async () => {
    const order = await approvedOrder({ paymentMethod: 'transfer' })
    const [expected] = await lines(order.id)
    expect([expected?.method, expected?.plannedOn]).toEqual(['transfer', null])
    // A week after the approval: the debit is planned from the day its mandate is signed.
    const later = new Date(Date.now() + 7 * 86_400_000)
    const plus = (minutes: number) => new Date(later.getTime() + minutes * 60_000)
    value(await byDebit(order.id, later))
    const reference = mandateReference(order.reference)
    const shownLine = async () =>
      (await lines(order.id)).map((p) => [
        p.id,
        p.status,
        p.method,
        p.reference,
        p.dedicatedIban,
        p.mandate?.reference ?? null,
        p.plannedOn,
      ])
    expect(await shownLine()).toEqual([
      [
        expected?.id,
        'expected',
        'direct_debit',
        `DEMO-${order.reference}`,
        null,
        reference,
        addBusinessDays(parisDay(later), 2),
      ],
    ])
    // Left for the transfer: the mandate ends, the instructions come back.
    value(await payByTransfer(kit.db, await kit.as(PEOPLE.client, 'investor', plus(1)), order.id))
    expect(await shownLine()).toEqual([
      [
        expected?.id,
        'expected',
        'transfer',
        `DEMO-${order.reference}`,
        dedicatedIbanOf(order.reference),
        null,
        null,
      ],
    ])
    // Back to the debit: a new mandate, under the next reference.
    value(await byDebit(order.id, plus(2)))
    expect(await mandatesOf(order.id)).toEqual([
      [reference, 'holder_choice', true],
      [`${reference}-2`, null, false],
    ])
    expect((await shownLine()).map((line) => [line[2], line[5]])).toEqual([
      ['direct_debit', `${reference}-2`],
    ])
    expect(
      (await history(order.id, 'subscription.payment_method_changed')).map((l) => l.after),
    ).toEqual([
      { paymentMethod: 'direct_debit', cause: 'holder_choice', mandate: reference },
      { paymentMethod: 'transfer', cause: 'holder_choice' },
      { paymentMethod: 'direct_debit', cause: 'holder_choice', mandate: `${reference}-2` },
    ])
    expect(
      (await history(order.id, 'subscription.mandate_ended')).map((line) => line.after),
    ).toEqual([{ mandate: reference, cause: 'holder_choice' }])
    // Collected on the mandate in force, and the order funded: nothing is left to change.
    const collected = value(await simulate(order.id, 'debit_collected', plus(3)))
    expect(collected.mandate?.reference).toBe(`${reference}-2`)
    value(await simulate(order.id, 'debit_cleared', plus(4)))
    expect((await orderOf(order.id)).status).toBe('funded')
    expect(refusal(await byDebit(order.id, plus(5)))).toMatchObject({ error: 'wrong_status' })
  })

  it('is the signatory’s alone: never on their behalf, nor by who may not sign', async () => {
    const order = await approvedOrder({ paymentMethod: 'transfer' })
    const how = { method: 'email_code', deviceId: null } as const
    // Not the middle office, which leaves a debit for the holder but never signs a mandate;
    // not the adviser; not the other staff.
    for (const staff of [PEOPLE.middle, PEOPLE.sales, PEOPLE.compliance, PEOPLE.admin]) {
      expect(
        refusal(await kit.payByDebit(await kit.as(staff, 'backoffice'), order.id, how)),
      ).toMatchObject({ status: 403 })
    }
    expect(refusal(await kit.payByDebit(await kit.adviser(), order.id, how))).toMatchObject({
      status: 403,
    })
    // Nor an investor writing on the holder's behalf.
    expect(
      refusal(
        await kit.payByDebit(
          { ...(await kit.client()), onBehalfOfHolderId: CLIENT_HOLDER },
          order.id,
          how,
        ),
      ),
    ).toMatchObject({ status: 403 })
    // An investor of another client does not find the order; one who prepares for this holder
    // without the right to sign finds it and is refused.
    expect(
      refusal(await kit.payByDebit(await kit.as(user('lp3-contact'), 'investor'), order.id, how)),
    ).toMatchObject({ status: 404 })
    await asPreparer(async (preparer) => {
      expect(
        refusal(await kit.payByDebit(await kit.as(preparer, 'investor'), order.id, how)),
      ).toMatchObject({ status: 403 })
    })
    expect(await mandatesOf(order.id)).toEqual([])
    expect((await orderOf(order.id)).answers.paymentMethod).toBe('transfer')
  })

  it('is refused above the threshold of that day, once something is received, before the signature and once funded', async () => {
    const order = await approvedOrder({ paymentMethod: 'transfer' })
    // The threshold as it stands the day the mandate would be signed.
    await withParameter(DEBIT_THRESHOLD_PARAMETER, 1_000_000, DEBIT_THRESHOLD_DEFAULT, async () => {
      expect((await read(order.id)).paymentMethod).toMatchObject({
        method: 'transfer',
        directDebitOffered: false,
      })
      expect(refusal(await byDebit(order.id))).toMatchObject({
        fields: { paymentMethod: 'transfer_only' },
      })
    })
    // A transfer received for a part, to check: no debit for the rest.
    const part = value(
      await simulateIncoming(kit.db, await kit.middle(), order.id, 'exact', 1_000_000),
    )
    expect(part.status).toBe('mismatch')
    expect((await read(order.id)).paymentMethod.directDebitOffered).toBe(false)
    expect(refusal(await byDebit(order.id))).toMatchObject({
      fields: { paymentMethod: 'payment_received' },
    })
    // Sent back whole: nothing is received any more, and the debit is offered again.
    value(await rejectPayment(kit.db, await kit.middle(), part.id, 'Montant erroné'))
    expect((await read(order.id)).paymentMethod.directDebitOffered).toBe(true)
    value(await byDebit(order.id))
    expect((await lines(order.id)).map((p) => [p.status, p.method])).toEqual([
      ['rejected', 'transfer'],
      ['expected', 'direct_debit'],
    ])
    // Matched money counts as received too.
    const kept = await approvedOrder({ paymentMethod: 'transfer' })
    const first = value(
      await simulateIncoming(kit.db, await kit.middle(), kept.id, 'exact', 1_000_000),
    )
    value(await matchManually(kit.db, await kit.middle(), first.id, 'Premier versement'))
    expect(refusal(await byDebit(kept.id))).toMatchObject({
      fields: { paymentMethod: 'payment_received' },
    })
    // Before the signature the method is an answer of the journey, and the mandate is signed
    // with the form.
    const draft = value(
      await createDraft(kit.db, await kit.adviser(), {
        holderId: CLIENT_HOLDER,
        shareClassId: VCE3_A,
        amount: 2_500_000,
        entryFeeBp: 0,
      }),
    )
    value(await act(kit.db, await kit.adviser(), draft.id, 'send_to_client'))
    expect(refusal(await byDebit(draft.id))).toMatchObject({ error: 'wrong_status' })
    expect(await mandatesOf(draft.id)).toEqual([])
  })

  it('asks for an account in the file, as the signature of a debit order does', async () => {
    const signed = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    const draft = value(
      await createDraft(kit.db, await kit.adviser(), {
        holderId: CLIENT_HOLDER,
        shareClassId: VCE3_A,
        amount: 2_500_000,
        entryFeeBp: 0,
      }),
    )
    value(await act(kit.db, await kit.adviser(), draft.id, 'send_to_client'))
    value(await fill(kit.db, await kit.client(), draft.id, { answers: DEBIT }))
    value(await act(kit.db, await kit.client(), draft.id, 'complete'))
    value(
      await act(kit.db, await kit.adviser(), draft.id, 'attest', {
        reportDocumentId: await kit.personalDocument(),
      }),
    )
    value(await openKid(kit.db, await kit.client(), draft.id, '2026-02'))
    value(await acceptDeclarations(kit.db, await kit.client(), draft.id, DECLARATION_GROUPS))
    await withoutAccount(async () => {
      // Said before the click (#897): the order's read names why the debit waits.
      expect((await read(signed.id)).paymentMethod.debitWaits).toEqual({
        reason: 'no_bank_account',
      })
      expect(refusal(await byDebit(signed.id))).toMatchObject({
        fields: { paymentMethod: 'no_bank_account' },
      })
      expect(refusal(await kit.sign(await kit.client(), draft.id))).toMatchObject({
        fields: { paymentMethod: 'no_bank_account' },
      })
    })
    // Nothing was written by either refusal: no mandate, no signature, no change of method.
    expect(await mandatesOf(signed.id)).toEqual([])
    expect(await mandatesOf(draft.id)).toEqual([])
    expect((await signaturesOf(draft.id)).length).toBe(0)
    expect((await orderOf(signed.id)).answers.paymentMethod).toBe('transfer')
    expect((await orderOf(draft.id)).signedAt).toBeNull()
    // With the account back, both go through.
    value(await byDebit(signed.id))
    value(await kit.sign(await kit.client(), draft.id))
    expect((await mandatesOf(draft.id)).length).toBe(1)
  })
})

describe('a change of the bank account of the file', () => {
  it('changes nothing when the account is the same, written another way', async () => {
    const order = await approvedOrder()
    await withOpenFile(async (fileId) => {
      value(
        await saveBlock(kit.db, await kit.client(), fileId, {
          kind: 'bank_details',
          data: {
            iban: FICTITIOUS_IBAN.replace(/\s+/g, '').toLowerCase(),
            accountHolder: 'Titulaire Démo',
          },
        }),
      )
      expect(await mandatesOf(order.id)).toEqual([[mandateReference(order.reference), null, false]])
      // Nor does another block of the file: it names no account, and none is taken away.
      value(
        await saveBlock(kit.db, await kit.client(), fileId, {
          kind: 'contact',
          data: { phone: '+33 1 00 00 00 00' },
        }),
      )
      expect(await mandatesOf(order.id)).toEqual([[mandateReference(order.reference), null, false]])
      expect((await lines(order.id)).map((p) => [p.method, p.plannedOn !== null])).toEqual([
        ['direct_debit', true],
      ])
    })
    // Nor does the account put back after: the same IBAN again.
    expect(await mandatesOf(order.id)).toEqual([[mandateReference(order.reference), null, false]])
  })

  it('ends the mandate of a debit not yet collected: the order waits for a new one, on the new account', async () => {
    const planned = await approvedOrder()
    const waiting = await kit.advisedToSigned({
      shareClassId: VCE3_A,
      amount: 2_500_000,
      answers: DEBIT,
    })
    const collected = await approvedOrder()
    value(await simulate(collected.id, 'debit_collected'))
    const byTransfer = await approvedOrder({ paymentMethod: 'transfer' })
    const reference = mandateReference(planned.reference)
    await withOpenFile(async (fileId) => {
      // An account typed halfway or with a typo, saved as it is (PRD 1.3), names no other account.
      for (const iban of [
        OTHER_IBAN.slice(0, 9),
        OTHER_IBAN.slice(0, -1),
        OTHER_IBAN.replace('FR29', 'FR28'),
        'DE89 3704 0044 053',
        'FR00 0000 0000 0000',
        '',
      ]) {
        value(
          await saveBlock(kit.db, await kit.client(), fileId, {
            kind: 'bank_details',
            data: { iban, accountHolder: 'Titulaire Démo' },
          }),
        )
        expect(await mandatesOf(planned.id)).toEqual([[reference, null, false]])
      }
      value(
        await saveBlock(kit.db, await kit.client(), fileId, {
          kind: 'bank_details',
          data: { iban: OTHER_IBAN, accountHolder: 'Titulaire Démo' },
        }),
      )
      // The mandates on the former account end, of the planned debit and of the order not
      // approved yet; the one a debit was collected on stays.
      expect(await mandatesOf(planned.id)).toEqual([[reference, 'account_changed', true]])
      expect(await mandatesOf(waiting.id)).toEqual([
        [mandateReference(waiting.reference), 'account_changed', true],
      ])
      expect(await mandatesOf(collected.id)).toEqual([
        [mandateReference(collected.reference), null, false],
      ])
      expect(await mandatesOf(byTransfer.id)).toEqual([])
      expect(
        (await history(planned.id, 'subscription.mandate_ended')).map((line) => line.after),
      ).toEqual([{ mandate: reference, cause: 'account_changed' }])
      // The order still pays by debit, with no line of a change of method; its debit has no
      // mandate and no day, and the investor is not told of their own change.
      expect((await orderOf(planned.id)).answers.paymentMethod).toBe('direct_debit')
      expect(await history(planned.id, 'subscription.payment_method_changed')).toEqual([])
      expect(
        (await lines(planned.id)).map((p) => [p.status, p.method, p.mandate, p.plannedOn]),
      ).toEqual([['expected', 'direct_debit', null, null]])
      expect(await noticesOn(planned.id)).not.toContain(`N16:${PEOPLE.client}`)
      const view = await read(planned.id, PEOPLE.client, 'investor' as never)
      // A mandate is to sign, and « Régler par prélèvement » is not offered while the new
      // account waits for its review.
      expect(view.paymentMethod).toEqual({
        method: 'direct_debit',
        directDebitOffered: false,
        threshold: DEBIT_THRESHOLD_DEFAULT,
        exception: null,
        mandate: null,
        mandateToSign: true,
        // Said before the click (#897): the file awaits its update, with which the account is
        // reviewed (no review task of its own): no date of a review.
        debitWaits: { reason: 'account_with_update' },
      })
      // A review task open on the file: under review since that day.
      const [file] = await kit.db
        .select({ id: t.investorFile.id })
        .from(t.investorFile)
        .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
      const [review] = await kit.db
        .insert(t.task)
        .values({
          kind: 'validate_bank_account',
          role: 'middle_office',
          investorFileId: file?.id as string,
        })
        .returning({ id: t.task.id, at: t.task.createdAt })
      expect((await read(planned.id)).paymentMethod.debitWaits).toEqual({
        reason: 'account_in_review',
        since: review?.at.toISOString(),
      })
      await kit.db.delete(t.task).where(eq(t.task.id, review?.id as string))
      expect([view.payment?.method, view.payment?.mandate, view.payment?.plannedOn]).toEqual([
        'direct_debit',
        null,
        null,
      ])
      // Nothing is collected before the new mandate is signed.
      expect(refusal(await simulate(planned.id, 'debit_collected'))).toMatchObject({
        fields: { scenario: 'mandate_required' },
      })
      expect((await lines(planned.id)).map((p) => p.status)).toEqual(['expected'])
      // No mandate on an account the middle office has not reviewed; nor for an order paying by
      // transfer, which may not come to the debit yet.
      for (const id of [planned.id, byTransfer.id]) {
        expect(refusal(await byDebit(id))).toMatchObject({
          fields: { paymentMethod: 'account_in_review' },
        })
      }
      expect((await read(byTransfer.id)).paymentMethod.directDebitOffered).toBe(false)
      expect((await mandatesOf(planned.id)).length).toBe(1)
      // Reviewed: the investor signs the new mandate, on the new account. No change of method,
      // the debit planned from that day.
      await reviewAccount()
      expect((await read(planned.id)).paymentMethod).toMatchObject({
        directDebitOffered: true,
        mandateToSign: true,
        debitWaits: null,
      })
      expect((await read(byTransfer.id)).paymentMethod.directDebitOffered).toBe(true)
      const now = new Date()
      value(await byDebit(planned.id, now))
      expect(await mandatesOf(planned.id)).toEqual([
        [reference, 'account_changed', true],
        [`${reference}-2`, null, false],
      ])
      expect(await history(planned.id, 'subscription.payment_method_changed')).toEqual([])
      expect(
        (await lines(planned.id)).map((p) => [p.method, p.mandate?.reference, p.plannedOn]),
      ).toEqual([['direct_debit', `${reference}-2`, addBusinessDays(parisDay(now), 2)]])
      expect((await read(planned.id)).paymentMethod).toMatchObject({
        mandate: { reference: `${reference}-2`, ibanLast4: '1234' },
        mandateToSign: false,
        debitWaits: null,
      })
      const paid = value(await simulate(planned.id, 'debit_collected'))
      expect(paid.mandate?.reference).toBe(`${reference}-2`)
      // The order not approved yet signs its own before or after its approval: here before.
      expect((await read(waiting.id)).paymentMethod).toMatchObject({
        method: 'direct_debit',
        mandate: null,
        mandateToSign: true,
        debitWaits: null,
      })
      value(await byDebit(waiting.id))
      expect(value(await kit.check(await kit.middle(), waiting.id)).status).toBe('approved')
      expect((await lines(waiting.id)).map((p) => [p.method, p.mandate?.reference])).toEqual([
        ['direct_debit', `${mandateReference(waiting.reference)}-2`],
      ])
      // Left cleared, so that the daily run of this file finds its own debit alone.
      value(await simulate(planned.id, 'debit_cleared'))
      value(await simulate(collected.id, 'debit_cleared'))
    })
  })

  it('leaves the transfer open instead of a new mandate, and an order approved without one expects a debit with no day', async () => {
    const left = await approvedOrder()
    const signed = await kit.advisedToSigned({
      shareClassId: VCE3_A,
      amount: 2_500_000,
      answers: DEBIT,
    })
    await withOpenFile(async (fileId) => {
      value(
        await saveBlock(kit.db, await kit.client(), fileId, {
          kind: 'bank_details',
          data: { iban: OTHER_IBAN, accountHolder: 'Titulaire Démo' },
        }),
      )
      // « Régler par virement » while the mandate is to sign: the order turns to the transfer,
      // and no mandate is left to end.
      const turned = value(await payByTransfer(kit.db, await kit.client(), left.id))
      expect(turned.answers.paymentMethod).toBe('transfer')
      expect(
        (await lines(left.id)).map((p) => [p.method, p.dedicatedIban !== null, p.plannedOn]),
      ).toEqual([['transfer', true, null]])
      expect(
        (await history(left.id, 'subscription.mandate_ended')).map((line) => line.after?.cause),
      ).toEqual(['account_changed'])
      // Approved while its mandate is to sign: the debit is expected, with no day to collect it.
      expect(value(await kit.check(await kit.middle(), signed.id)).status).toBe('approved')
      expect(
        (await lines(signed.id)).map((p) => [p.status, p.method, p.mandate, p.plannedOn]),
      ).toEqual([['expected', 'direct_debit', null, null]])
      expect(refusal(await simulate(signed.id, 'debit_collected'))).toMatchObject({
        fields: { scenario: 'mandate_required' },
      })
      // Never issued, it cannot come back from a bank either.
      expect(refusal(await simulate(signed.id, 'debit_rejected'))).toMatchObject({
        fields: { scenario: 'mandate_required' },
      })
      expect((await orderOf(signed.id)).answers.paymentMethod).toBe('direct_debit')
    })
  })

  it('signs the new mandate with a form signed again only once the new account is reviewed', async () => {
    const order = await kit.advisedToSigned({
      shareClassId: VCE3_A,
      amount: 2_500_000,
      answers: DEBIT,
    })
    await withOpenFile(async (fileId) => {
      value(
        await saveBlock(kit.db, await kit.client(), fileId, {
          kind: 'bank_details',
          data: { iban: OTHER_IBAN, accountHolder: 'Titulaire Démo' },
        }),
      )
      const reference = mandateReference(order.reference)
      expect(await mandatesOf(order.id)).toEqual([[reference, 'account_changed', true]])
      value(
        await act(kit.db, await kit.middle(), order.id, 'take_over', {
          to: 'awaiting_investor',
          reason: 'Montant à revoir',
        }),
      )
      value(await fill(kit.db, await kit.adviser(), order.id, { amount: 2_400_000 }))
      value(await act(kit.db, await kit.client(), order.id, 'complete'))
      value(
        await act(kit.db, await kit.adviser(), order.id, 'attest', {
          reportDocumentId: await kit.personalDocument(),
        }),
      )
      value(await openKid(kit.db, await kit.client(), order.id, '2026-02'))
      value(await acceptDeclarations(kit.db, await kit.client(), order.id, DECLARATION_GROUPS))
      expect(refusal(await kit.sign(await kit.client(), order.id))).toMatchObject({
        fields: { paymentMethod: 'account_in_review' },
      })
      expect((await orderOf(order.id)).signedAt).toBeNull()
      await reviewAccount()
      value(await kit.sign(await kit.client(), order.id))
      expect(await mandatesOf(order.id)).toEqual([
        [reference, 'account_changed', true],
        [`${reference}-2`, null, false],
      ])
      const [second] = await kit.db
        .select({ iban: t.mandate.accountIban })
        .from(t.mandate)
        .where(eq(t.mandate.reference, `${reference}-2`))
      expect(compactIbanOf(second?.iban)).toBe(compactIbanOf(OTHER_IBAN))
    })
  })

  it('suspends nothing when someone else enters the account, until the holder confirms it', async () => {
    const order = await approvedOrder()
    const other = await approvedOrder()
    const reference = mandateReference(order.reference)
    await withOpenFile(async (fileId) => {
      // Entered for the holder cut short, then confirmed by them: no other account yet.
      const cut = value(
        await saveBlock(kit.db, await emailed(), fileId, {
          ...EMAILED,
          kind: 'bank_details',
          data: { iban: OTHER_IBAN.slice(0, -1), accountHolder: 'Titulaire Démo' },
        }),
      )
      value(await confirmBlock(kit.db, await kit.client(), cut.id))
      expect(await mandatesOf(order.id)).toEqual([[reference, null, false]])
      const entered = value(
        await saveBlock(kit.db, await emailed(), fileId, {
          ...EMAILED,
          kind: 'bank_details',
          data: { iban: OTHER_IBAN, accountHolder: 'Titulaire Démo' },
        }),
      )
      // Entered for the holder: the mandate stands and the debit keeps its day.
      expect(await mandatesOf(order.id)).toEqual([[reference, null, false]])
      expect((await lines(order.id)).map((p) => [p.method, p.plannedOn !== null])).toEqual([
        ['direct_debit', true],
      ])
      // Confirmed by the holder, it is their change.
      value(await confirmBlock(kit.db, await kit.client(), entered.id))
      expect(await mandatesOf(order.id)).toEqual([[reference, 'account_changed', true]])
      expect(await mandatesOf(other.id)).toEqual([
        [mandateReference(other.reference), 'account_changed', true],
      ])
      expect((await lines(order.id)).map((p) => [p.method, p.mandate, p.plannedOn])).toEqual([
        ['direct_debit', null, null],
      ])
    })
  })

  it('takes the holder’s confirmation that nothing changed as the confirmation of an account entered for them', async () => {
    const order = await approvedOrder()
    await withOpenFile(async (fileId) => {
      const enter = async (iban: string) =>
        saveBlock(kit.db, await emailed(), fileId, {
          ...EMAILED,
          kind: 'bank_details',
          data: { iban, accountHolder: 'Titulaire Démo' },
        })
      // An account cut short, confirmed as it stands, names no other account.
      value(await enter(OTHER_IBAN.slice(0, -1)))
      value(await confirmUnchanged(kit.db, await kit.client(), fileId))
      expect(await mandatesOf(order.id)).toEqual([[mandateReference(order.reference), null, false]])
      await kit.db
        .update(t.investorFile)
        .set({ status: 'update_due' })
        .where(eq(t.investorFile.id, fileId))
      value(await enter(OTHER_IBAN))
      expect(await mandatesOf(order.id)).toEqual([[mandateReference(order.reference), null, false]])
      value(await confirmUnchanged(kit.db, await kit.client(), fileId))
      expect(await mandatesOf(order.id)).toEqual([
        [mandateReference(order.reference), 'account_changed', true],
      ])
    })
  })
})

describe('a change of the bank account, against the mandates', () => {
  it('is not made by confirming another block entered for the holder', async () => {
    const order = await approvedOrder()
    const reference = mandateReference(order.reference)
    await withOpenFile(async (fileId) => {
      const entered = value(
        await saveBlock(kit.db, await emailed(), fileId, {
          ...EMAILED,
          kind: 'contact',
          data: { phone: '+33 1 00 00 00 01' },
        }),
      )
      value(await confirmBlock(kit.db, await kit.client(), entered.id))
      expect(await mandatesOf(order.id)).toEqual([[reference, null, false]])
      expect((await lines(order.id)).map((p) => [p.method, p.plannedOn !== null])).toEqual([
        ['direct_debit', true],
      ])
    })
  })

  it('waits for a mandate being signed, then ends it: the account it is signed on is held', async () => {
    const order = await orderOf((await approvedOrder({ paymentMethod: 'transfer' })).id)
    const holder = await kit.client()
    await withOpenFile(async (fileId) => {
      let release: () => void = () => {}
      const held = new Promise<void>((resolve) => {
        release = resolve
      })
      let locked: () => void = () => {}
      const isLocked = new Promise<void>((resolve) => {
        locked = resolve
      })
      const signing = kit.db.transaction(async (tx) => {
        await signMandate(tx, holder, order, { method: 'email_code', deviceId: null })
        locked()
        await held
      })
      await isLocked
      let saved = false
      const saving = saveBlock(kit.db, await kit.client(), fileId, {
        kind: 'bank_details',
        data: { iban: OTHER_IBAN, accountHolder: 'Titulaire Démo' },
      }).then((outcome) => {
        saved = true
        return outcome
      })
      await new Promise((resolve) => setTimeout(resolve, 300))
      // The change of account waits for the signature, then ends what it signed.
      expect(saved).toBe(false)
      release()
      await signing
      value(await saving)
      expect(saved).toBe(true)
      expect(await mandatesOf(order.id)).toEqual([
        [mandateReference(order.reference), 'account_changed', true],
      ])
    })
  })
})

describe('the daily run', () => {
  it('matches a debit once its clearing delay has passed, not before, and funds its order', async () => {
    const order = await approvedOrder()
    const collectedAt = new Date()
    const collected = value(await simulate(order.id, 'debit_collected', collectedAt))
    const clearsOn = collected.clearsOn as string
    // The day before: nothing. Noon in Paris, so the day is the same in UTC.
    const dayBefore = new Date(`${clearsOn}T11:00:00Z`)
    dayBefore.setUTCDate(dayBefore.getUTCDate() - 1)
    const early = value(await runFileSchedule(kit.db, await admin(dayBefore)))
    expect(early.debitsCleared).toBe(0)
    expect((await lines(order.id)).map((p) => p.status)).toEqual(['received'])
    // An order sent back to an earlier step keeps its debit as it is, delay passed or not.
    const held = await approvedOrder()
    value(await simulate(held.id, 'debit_collected', collectedAt))
    value(
      await act(kit.db, await kit.middle(), held.id, 'take_over', {
        to: 'under_review',
        reason: 'Contrôle à refaire',
      }),
    )
    const onTheDay = new Date(`${clearsOn}T11:00:00Z`)
    const run = value(await runFileSchedule(kit.db, await admin(onTheDay)))
    expect(run.debitsCleared).toBe(1)
    const [cleared] = await lines(order.id)
    expect([cleared?.status, cleared?.matchedAt?.toISOString()]).toEqual([
      'matched',
      onTheDay.toISOString(),
    ])
    expect((await history(collected.id, 'payment.matched')).map((line) => line.after)).toEqual([
      {
        status: 'matched',
        cleared: 'delay_passed',
        expectedAmount: 2_500_000,
        receivedAmount: 2_500_000,
      },
    ])
    expect((await orderOf(order.id)).status).toBe('funded')
    expect((await lines(held.id)).map((p) => p.status)).toEqual(['received'])
    // A second run finds nothing left to clear.
    expect(value(await runFileSchedule(kit.db, await admin(onTheDay))).debitsCleared).toBe(0)
  })
})

describe('a file refused after the signature, or a change of the bank account dropped', () => {
  /** The method of an order and the causes its changes of method were written with. */
  const turnedAs = async (id: string) => [
    (await orderOf(id)).answers.paymentMethod,
    ...(await history(id, 'subscription.payment_method_changed')).map(
      (line) => (line.after as { cause?: string }).cause,
    ),
  ]
  /** An item asked of client 1 on the file being changed, received. */
  async function itemAsked(fileId: string, kind = 'bank_statement_header') {
    const [row] = await kit.db
      .insert(t.requirement)
      .values({
        investorFileId: fileId,
        kind,
        status: 'received',
        addresseeUserId: PEOPLE.client,
        addresseeRole: 'investor',
      })
      .returning({ id: t.requirement.id })
    return row?.id as string
  }
  const newAccount = async (fileId: string, by = kit.client, iban = OTHER_IBAN) => {
    const w = await by()
    const staff = w.rights.audience === 'backoffice'
    return value(
      await saveBlock(kit.db, staff ? { ...w, source: 'email' } : w, fileId, {
        ...(staff ? EMAILED : {}),
        kind: 'bank_details',
        data: { iban, accountHolder: 'Titulaire Démo' },
      }),
    )
  }
  /** The holder's confirmation of the account waiting, moved back by some days. */
  const confirmedDaysAgo = (fileId: string, days: number) =>
    kit.db
      .update(t.fileBlock)
      .set({ confirmedByHolderAt: new Date(Date.now() - days * day) })
      .where(
        and(
          eq(t.fileBlock.investorFileId, fileId),
          eq(t.fileBlock.kind, 'bank_details'),
          isNull(t.fileBlock.supersededAt),
        ),
      )
  const runOn = async (days: number) =>
    value(await runFileSchedule(kit.db, await admin(new Date(Date.now() + days * day))))
  const fileStatus = (fileId: string, status: 'in_review' | 'update_due' | 'info_requested') =>
    kit.db.update(t.investorFile).set({ status }).where(eq(t.investorFile.id, fileId))
  const refuseFile = async (fileId: string) => {
    await fileStatus(fileId, 'in_review')
    value(
      await rejectFile(kit.db, await kit.compliance(), fileId, {
        reason: 'Compte au nom d’un tiers',
        sharedReason: SHAREABLE_REASONS_DEFAULT[1]?.fr as string,
      }),
    )
  }
  const day = 86_400_000
  // What a test asked of the holder is closed after it, so that the next one's delay is its own.
  afterEach(async () => {
    const files = kit.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(eq(t.investorFile.holderId, CLIENT_HOLDER))
    await kit.db
      .update(t.requirement)
      .set({ status: 'accepted' })
      .where(
        and(inArray(t.requirement.investorFileId, files), eq(t.requirement.status, 'rejected')),
      )
    await kit.db
      .update(t.request)
      .set({ status: 'closed' })
      .where(and(inArray(t.request.investorFileId, files), eq(t.request.status, 'open')))
  })

  it('refuses the orders already signed once the file is refused, and asks nothing for them', async () => {
    const planned = await approvedOrder()
    const waiting = await kit.advisedToSigned({
      shareClassId: VCE3_A,
      amount: 2_500_000,
      answers: DEBIT,
    })
    const collected = await approvedOrder()
    value(await simulate(collected.id, 'debit_collected'))
    const byTransfer = await approvedOrder({ paymentMethod: 'transfer' })
    // An order not signed yet, the debit chosen in its journey: it stays in its journey.
    const unsigned = value(
      await createDraft(kit.db, await kit.adviser(), {
        holderId: CLIENT_HOLDER,
        shareClassId: VCE3_A,
        amount: 2_500_000,
        entryFeeBp: 0,
      }),
    )
    value(await act(kit.db, await kit.adviser(), unsigned.id, 'send_to_client'))
    value(await fill(kit.db, await kit.client(), unsigned.id, { answers: DEBIT }))
    const cancelled = await approvedOrder()
    // Signed, then taken back to the investor: signed still, so refused too.
    const sentBack = await kit.advisedToSigned({
      shareClassId: VCE3_A,
      amount: 2_500_000,
      answers: DEBIT,
    })
    value(
      await act(kit.db, await kit.middle(), sentBack.id, 'take_over', {
        to: 'awaiting_investor',
        reason: 'Montant à revoir',
      }),
    )
    // Approved, then corrected by the middle office: its form is to sign again, its signature
    // set aside, and its transfer still expected.
    const toSignAgain = await approvedOrder({ paymentMethod: 'transfer' })
    value(
      await act(kit.db, await kit.middle(), toSignAgain.id, 'take_over', {
        to: 'under_review',
        reason: 'Montant à revoir',
      }),
    )
    const corrected = value(
      await fill(kit.db, await kit.middle(), toSignAgain.id, {
        amount: 3_000_000,
        reason: 'Montant corrigé sur demande du client',
      }),
    )
    expect([corrected.status, corrected.signedAt]).toEqual(['awaiting_signature', null])
    // The N18 notices the holder had before the refusal, on any subject.
    const n18 = async () =>
      (
        await kit.db
          .select({ id: t.notification.id })
          .from(t.notification)
          .where(
            and(eq(t.notification.code, 'N18'), eq(t.notification.recipientUserId, PEOPLE.client)),
          )
      ).length
    // An order funded already: its money is in, its refusal is not this rule's.
    const funded = await approvedOrder()
    value(await simulate(funded.id, 'debit_collected'))
    value(await simulate(funded.id, 'debit_cleared'))
    const status = async (id: string) => (await orderOf(id)).status
    expect(await status(funded.id)).toBe('funded')
    // What is still asked or held for an order: nothing once it is refused.
    const owed = async (id: string) =>
      (await lines(id))
        .filter((p) => ['expected', 'received', 'matched', 'mismatch'].includes(p.status))
        .map((p) => p.status)
    await withOpenFile(async (fileId) => {
      await newAccount(fileId)
      value(
        await act(kit.db, await kit.middle(), cancelled.id, 'cancel', {
          reason: 'Demande du client',
          sharedReason: 'Annulée à sa demande.',
        }),
      )
      // A statement of the account refused, or waived, asks again: nothing moves.
      const statement = await itemAsked(fileId)
      value(
        await decideRequirement(kit.db, await kit.compliance(), statement, 'reject', 'illegible'),
      )
      const other = await itemAsked(fileId)
      value(await decideRequirement(kit.db, await kit.compliance(), other, 'waive', 'Reçu'))
      expect(await status(planned.id)).toBe('approved')
      const toldBefore = await n18()
      await refuseFile(fileId)
      // Every order signed and not funded is refused with the file's reasons, by any method.
      for (const order of [planned, waiting, collected, byTransfer, sentBack, toSignAgain]) {
        expect(await status(order.id)).toBe('rejected')
        expect(await owed(order.id)).toEqual([])
        expect(
          (await history(order.id, 'subscription.rejected')).map(
            (line) => (line.after as { cause?: string }).cause,
          ),
        ).toEqual(['file_rejected'])
      }
      const refused = await orderOf(planned.id)
      expect([refused.rejectionReasonShared, refused.rejectionReasonInternal]).toEqual([
        SHAREABLE_REASONS_DEFAULT[1]?.fr,
        'Compte au nom d’un tiers',
      ])
      const [line] = await kit.db
        .select({ reason: t.timelineEvent.reason })
        .from(t.timelineEvent)
        .where(
          and(
            eq(t.timelineEvent.subjectId, planned.id),
            eq(t.timelineEvent.action, 'subscription.rejected'),
          ),
        )
      expect(line?.reason).toBe(SHAREABLE_REASONS_DEFAULT[1]?.fr)
      // No transfer is asked in the place of the debit: no change of method, no N18.
      expect(await turnedAs(planned.id)).toEqual(['direct_debit'])
      expect((await noticesOn(planned.id)).includes(`N13:${PEOPLE.client}`)).toBe(true)
      expect(await n18()).toBe(toldBefore)
      // The debit collected is refunded and its mandate ends with the order.
      expect((await lines(collected.id)).some((p) => p.status === 'refunded')).toBe(true)
      expect((await mandatesOf(collected.id)).map(([, endedAs]) => endedAs)).toEqual([
        'order_ended',
      ])
      // Not signed yet, ended already, or funded: left as they are.
      expect(await status(unsigned.id)).toBe('awaiting_investor')
      expect(await status(cancelled.id)).toBe('cancelled')
      expect(await status(funded.id)).toBe('funded')
    })
  })

  it('leaves a funded order to the middle office, who refuses it once the file is refused, and refunds it', async () => {
    const funded = await approvedOrder()
    value(await simulate(funded.id, 'debit_collected'))
    value(await simulate(funded.id, 'debit_cleared'))
    const refuse = async () =>
      act(kit.db, await kit.middle(), funded.id, 'reject', {
        reason: 'Dossier refusé par la conformité',
        sharedReason: 'Votre dossier n’a pas pu être validé.',
      })
    // While the holder's file stands, a funded order has no refusal, nor offers one.
    const offered = async () =>
      (
        await availableActions(kit.db, (await kit.middle()).rights, await orderOf(funded.id))
      ).includes('reject')
    expect(refusal(await refuse())).toMatchObject({ error: 'wrong_status', current: 'funded' })
    expect(await offered()).toBe(false)
    await withOpenFile(async (fileId) => {
      // A former file of the holder refused opens nothing: the current one decides.
      const [file] = await kit.db.select().from(t.investorFile).where(eq(t.investorFile.id, fileId))
      const { id: _, ...rest } = file as typeof t.investorFile.$inferSelect
      const [former] = await kit.db
        .insert(t.investorFile)
        .values({ ...rest, version: rest.version + 200, isCurrent: null, status: 'rejected' })
        .returning({ id: t.investorFile.id })
      try {
        expect(refusal(await refuse())).toMatchObject({ error: 'wrong_status' })
        expect(await offered()).toBe(false)
      } finally {
        await kit.db.delete(t.investorFile).where(eq(t.investorFile.id, former?.id as string))
      }
      await refuseFile(fileId)
      expect(await offered()).toBe(true)
      expect((await orderOf(funded.id)).status).toBe('funded')
      // Compliance holds no such right: the refusal of the order is the middle office's.
      expect(
        refusal(
          await act(kit.db, await kit.compliance(), funded.id, 'reject', {
            reason: 'Dossier refusé',
            sharedReason: 'Votre dossier n’a pas pu être validé.',
          }),
        ),
      ).toMatchObject({ status: 403 })
      const refused = value(await refuse())
      expect([
        refused.status,
        refused.rejectionReasonShared,
        refused.rejectionReasonInternal,
      ]).toEqual([
        'rejected',
        'Votre dossier n’a pas pu être validé.',
        'Dossier refusé par la conformité',
      ])
      // No units: what it received is refunded, and its mandate ends with it.
      expect((await lines(funded.id)).map((p) => p.status)).toEqual(['refunded'])
      expect((await mandatesOf(funded.id)).map(([, endedAs]) => endedAs)).toEqual(['order_ended'])
      expect((await noticesOn(funded.id)).includes(`N13:${PEOPLE.client}`)).toBe(true)
    })
  })

  it('refuses nothing for a former file refused, and turns nothing once the account is reviewed', async () => {
    const order = await approvedOrder()
    await withOpenFile(async (fileId) => {
      await newAccount(fileId)
      // A former file of the holder, refused: the current one still waits for its review.
      const [file] = await kit.db.select().from(t.investorFile).where(eq(t.investorFile.id, fileId))
      const { id: _, ...rest } = file as typeof t.investorFile.$inferSelect
      const [former] = await kit.db
        .insert(t.investorFile)
        .values({ ...rest, version: rest.version + 100, isCurrent: null, status: 'in_review' })
        .returning({ id: t.investorFile.id })
      value(
        await rejectFile(kit.db, await kit.compliance(), former?.id as string, {
          reason: 'Ancien dossier',
          sharedReason: SHAREABLE_REASONS_DEFAULT[0]?.fr as string,
        }),
      )
      expect((await orderOf(order.id)).status).toBe('approved')
      // The account reviewed, the change is no longer waiting: long past the delay, nothing
      // turns, and the order waits for the mandate its holder signs.
      await reviewAccount()
      await confirmedDaysAgo(fileId, 20)
      await runOn(0)
      expect(await turnedAs(order.id)).toEqual(['direct_debit'])
    })
  })

  it('leaves an order whose debit was collected on a mandate signed after an earlier change', async () => {
    const order = await approvedOrder()
    await withOpenFile(async (fileId) => {
      // A first change, reviewed, and a new mandate on it whose debit is collected.
      await newAccount(fileId)
      await reviewAccount()
      value(await byDebit(order.id))
      value(await simulate(order.id, 'debit_collected'))
      // A second change, dropped: the collected debit kept its mandate, the last one.
      await newAccount(fileId, kit.client, THIRD_IBAN)
      await confirmedDaysAgo(fileId, 20)
      await runOn(0)
      expect(await turnedAs(order.id)).toEqual(['direct_debit'])
      expect((await mandatesOf(order.id)).map(([, endedAs]) => endedAs)).toEqual([
        'account_changed',
        null,
      ])
    })
  })

  it('counts the delay from a statement of the account rejected, while the file is in review', async () => {
    const planned = await approvedOrder()
    await withOpenFile(async (fileId) => {
      await newAccount(fileId)
      await confirmedDaysAgo(fileId, 20)
      await fileStatus(fileId, 'in_review')
      // Another item rejected leaves the account waiting for the back office.
      const identity = await itemAsked(fileId, 'identity_document')
      value(
        await decideRequirement(kit.db, await kit.compliance(), identity, 'reject', 'illegible'),
      )
      await runOn(8)
      expect(await turnedAs(planned.id)).toEqual(['direct_debit'])
      // The statement of the account asked again of the holder today: theirs to answer, the
      // delay counts from today. The refusal opens a request (D3 v123), reminded once the delay
      // has passed (N12): the turn waits a full delay more, as for any open request.
      const statement = await itemAsked(fileId)
      value(
        await decideRequirement(kit.db, await kit.compliance(), statement, 'reject', 'illegible'),
      )
      await runOn(8)
      expect(await turnedAs(planned.id)).toEqual(['direct_debit'])
      await runOn(13)
      expect(await turnedAs(planned.id)).toEqual(['direct_debit'])
      await runOn(15)
      expect(await turnedAs(planned.id)).toEqual(['transfer', 'account_dropped'])
    })
  })

  it('counts the delay from the open requests on the file, after their due date', async () => {
    const planned = await approvedOrder()
    await withOpenFile(async (fileId) => {
      await newAccount(fileId)
      await confirmedDaysAgo(fileId, 20)
      await fileStatus(fileId, 'info_requested')
      // Opened today with no date: due once the reminder delay has passed.
      await kit.db.insert(t.request).values({
        investorFileId: fileId,
        subject: 'Relevé d’identité bancaire',
        addresseeUserId: PEOPLE.client,
        addresseeRole: 'investor',
        createdBy: PEOPLE.middle,
      })
      // Due in seven days, reminded then (N12): the turn waits a full delay more.
      await runOn(13)
      expect(await turnedAs(planned.id)).toEqual(['direct_debit'])
      // Another, due in ten days.
      const due = new Date(Date.now() + 10 * day).toISOString().slice(0, 10)
      const [dated] = await kit.db
        .insert(t.request)
        .values({
          investorFileId: fileId,
          subject: 'Justificatif de domicile',
          addresseeUserId: PEOPLE.client,
          addresseeRole: 'investor',
          createdBy: PEOPLE.middle,
          dueOn: due,
        })
        .returning({ id: t.request.id })
      // On its due date it is reminded (N12), and nothing turns with the reminder.
      await runOn(10)
      expect((await noticesOn(dated?.id as string)).includes(`N12:${PEOPLE.client}`)).toBe(true)
      expect(await turnedAs(planned.id)).toEqual(['direct_debit'])
      // The turn comes a full reminder delay after the due date, and not a moment before.
      const bound = Date.parse(`${due}T00:00:00Z`) + 7 * day
      value(await runFileSchedule(kit.db, await admin(new Date(bound - 1))))
      expect(await turnedAs(planned.id)).toEqual(['direct_debit'])
      value(await runFileSchedule(kit.db, await admin(new Date(bound))))
      expect(await turnedAs(planned.id)).toEqual(['transfer', 'account_dropped'])
    })
  })

  it('leaves an approved debit above the threshold in force when its order turns', async () => {
    // 60 000 €, above the threshold: signed by transfer, the debit approved apart, then signed.
    const signed = await kit.advisedToSigned({
      shareClassId: VCE3_A,
      amount: 6_000_000,
      answers: { paymentMethod: 'transfer' },
    })
    value(await kit.check(await kit.middle(), signed.id))
    value(
      await askDebitException(
        kit.db,
        await kit.middle(),
        signed.id,
        'Accord du client par téléphone',
      ),
    )
    value(
      await decideDebitException(kit.db, await kit.compliance(), signed.id, {
        decision: 'approve',
      }),
    )
    value(await byDebit(signed.id))
    const exception = async () =>
      (
        await kit.db
          .select()
          .from(t.debitException)
          .where(eq(t.debitException.subscriptionId, signed.id))
      ).map((e) => [e.decision, e.endedAs, e.total])
    await withOpenFile(async (fileId) => {
      await newAccount(fileId)
      await confirmedDaysAgo(fileId, 20)
      await runOn(0)
      // Its first line is the debit chosen after the signature; the second, the turn.
      expect(await turnedAs(signed.id)).toEqual(['transfer', 'holder_choice', 'account_dropped'])
      // No switch to the transfer ends it: the holder may come back to the debit above the
      // threshold once an account is reviewed.
      expect(await exception()).toEqual([['approved', null, 6_000_000]])
    })
    value(await byDebit(signed.id))
    expect((await orderOf(signed.id)).answers.paymentMethod).toBe('direct_debit')
  })

  it('turns them to the transfer once the holder leaves the change past the reminder delay', async () => {
    const planned = await approvedOrder()
    await withOpenFile(async (fileId) => {
      // Entered by the middle office 20 days ago, the change counts from the holder's
      // confirmation today.
      const entered = await newAccount(fileId, kit.middle)
      await kit.db
        .update(t.fileBlock)
        .set({ createdAt: new Date(Date.now() - 20 * day) })
        .where(eq(t.fileBlock.id, entered.id))
      value(await confirmBlock(kit.db, await kit.client(), entered.id))
      value(await runFileSchedule(kit.db, await admin(new Date(Date.now() + 6 * day))))
      expect(await turnedAs(planned.id)).toEqual(['direct_debit'])
      // Past the delay, but the file waits for the back office: not the holder's to drop.
      await fileStatus(fileId, 'in_review')
      const late = new Date(Date.now() + 8 * day)
      value(await runFileSchedule(kit.db, await admin(late)))
      expect(await turnedAs(planned.id)).toEqual(['direct_debit'])
      // In the holder's hands again: dropped.
      await fileStatus(fileId, 'info_requested')
      value(await runFileSchedule(kit.db, await admin(late)))
      expect(await turnedAs(planned.id)).toEqual(['transfer', 'account_dropped'])
      const expected = (await lines(planned.id)).filter((p) => p.status === 'expected')
      expect(expected.map((p) => [p.method, p.dedicatedIban])).toEqual([
        ['transfer', dedicatedIbanOf(planned.reference)],
      ])
      expect(await noticesOn(expected[0]?.id as string)).toEqual(
        [`N18:${PEOPLE.adviser}`, `N18:${PEOPLE.client}`].sort(),
      )
      // A second run turns nothing twice.
      value(await runFileSchedule(kit.db, await admin(late)))
      expect(await turnedAs(planned.id)).toEqual(['transfer', 'account_dropped'])
    })
  })
})
