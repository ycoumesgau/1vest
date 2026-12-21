import { and, eq, inArray, isNull, lte, or } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { OPEN_TO_HOLDER } from '../files/blocks'
import {
  atomically,
  forbidden,
  gateClosed,
  invalid,
  notFound,
  type Outcome,
  ok,
  Refused,
  wrongStatus,
} from '../outcome'
import { FICTITIOUS_IBAN } from '../seed/people'
import { adviserUsers, clientUsers } from '../subscriptions/people'
import {
  firstClosedGate,
  move,
  personalDocument,
  type Subscription,
} from '../subscriptions/service'
import { delays } from '../work/reminders'
import { tellStaff } from '../work/staff-notices'
import { closeTasks, notify, openTask, record, type Tx, type Writer } from '../write'
import { addBusinessDays, parisDay } from './calendar'
import { debitAllowed, debitClearingDays, debitLimit, endDebitException } from './debit'
import { chosenMethod, expectedOf, refundReference } from './expected'
import {
  debitCollected,
  expectedOn,
  expectRemainder,
  fundsFrom,
  fundsOf,
  paymentsOf,
} from './funds'
import {
  endMandate,
  lockedAccountOf,
  mandateInForce,
  signMandate,
  waitsForNewAccount,
} from './mandate'
import { payerTolerance, samePayer } from './payer'
import {
  ACCEPT_PAYER_TASK,
  DEBIT_REJECTED_TASK,
  MISMATCH_TASK,
  openMismatchTasks,
  openSurplusTask,
  PAYER_REFUSED,
  payerRefused,
  REFUND_SURPLUS_TASK,
  RETURN_TRANSFER_TASK,
} from './tasks'

export { debitCollected } from './funds'
export {
  ACCEPT_PAYER_TASK,
  DEBIT_REJECTED_TASK,
  PAYER_REFUSED,
  payerRefused,
  REFUND_SURPLUS_TASK,
  RETURN_TRANSFER_TASK,
} from './tasks'

export type Payment = typeof t.payment.$inferSelect

/**
 * Foundations 9: "simulate incoming payment" behaves like the connector's webhook, on the
 * payment expected of the order. Exact: the payment is matched, and the order funded once all
 * it holds is what it asks. A wrong amount or another payer: `mismatch`, a task for the middle
 * office and N8 for the investor and the adviser. `amount` sends any amount instead: a first
 * part of the order, the rest of it, or more than it asks.
 *
 * « Simuler un prélèvement » (BO-80) is the same action on a direct debit, which collects
 * exactly what is expected from the mandated account. Collected: the debit is `received` and
 * inside its clearing delay, and the order waits. Cleared: the debit is matched now, as the
 * delay does by itself (`clearDueDebits`), and its line says it was simulated. Rejected: the
 * payer's bank sent it back, and the order turns to the transfer (N18).
 */
export type TransferScenario = 'exact' | 'wrong_amount' | 'other_payer'
export type DebitScenario = 'debit_collected' | 'debit_cleared' | 'debit_rejected'
export type Scenario = TransferScenario | DebitScenario
const TRANSFER_SCENARIOS: readonly string[] = ['exact', 'wrong_amount', 'other_payer']
const DEBIT_SCENARIOS: readonly string[] = ['debit_collected', 'debit_cleared', 'debit_rejected']
export const OTHER_PAYER = 'Société Payeuse Démo SAS'

/** By how much the simulated wrong amount differs from the amount expected, in minor units. */
const WRONG_BY = 10_000

async function subscriptionOf(tx: Tx, subscriptionId: string) {
  const [sub] = await tx
    .select()
    .from(t.subscription)
    .where(eq(t.subscription.id, subscriptionId))
    .for('update')
  if (!sub) throw new Refused(notFound())
  return sub
}

/** The task of an order whose payment is matched while another hard gate is closed. */
export const FUNDING_HELD_TASK = 'funding_held'

/**
 * Funds matched for what the order asks move it to `funded` only when its other hard gates still
 * hold (7.4, rule 4): a file reopened or a possible match found after the approval keeps it
 * `approved`, with its payments matched, a staff-only timeline row and a task for the middle
 * office. The order moves on when compliance passes the file again (`releaseOrders`).
 */
async function fundOrHold(tx: Tx, w: Writer, sub: Subscription, paymentId: string) {
  const gate = await firstClosedGate(tx, sub, 'funded')
  if (!gate) {
    await move(tx, w, sub, 'funded', { action: 'funded' })
    return
  }
  await record(tx, w, {
    subjectType: 'subscription',
    subjectId: sub.id,
    holderId: sub.holderId,
    action: 'subscription.funding_held',
    after: { status: sub.status, gate },
    staffOnly: true,
  })
  await openTask(tx, w, {
    kind: FUNDING_HELD_TASK,
    role: 'middle_office',
    subscriptionId: sub.id,
    paymentId,
  })
}

/**
 * After any change to an order's payment lines, at `approved`: the payment expected follows what
 * is still to be paid, a surplus opens the middle office's task, and the order is funded once
 * every transfer received is matched or sent back and their net is what it asks.
 */
async function settle(
  tx: Tx,
  w: Writer,
  sub: Subscription,
  paymentId: string,
  how: { replaces?: string } = {},
) {
  const next = await expectRemainder(tx, w, sub, how)
  const funds = await fundsOf(tx, sub)
  if (funds.surplus > 0) await openSurplusTask(tx, w, sub.id)
  if (funds.settled) await fundOrHold(tx, w, sub, paymentId)
  return next
}

async function holderName(tx: Tx, holderId: string): Promise<string> {
  const [row] = await tx
    .select({
      first: t.person.firstNames,
      last: t.person.lastName,
      legal: t.organisation.legalName,
    })
    .from(t.holder)
    .leftJoin(t.person, eq(t.person.id, t.holder.personId))
    .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.holder.id, holderId))
  return row?.legal ?? [row?.first, row?.last].filter(Boolean).join(' ')
}

export async function simulateIncoming(
  db: Database,
  w: Writer,
  subscriptionId: string,
  scenario: Scenario,
  amount?: number | null,
  payerName?: string | null,
): Promise<Outcome<Payment>> {
  const decision = await authorize(db, w.rights, 'payment.record', {
    kind: 'subscription',
    id: subscriptionId,
  })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  if (!TRANSFER_SCENARIOS.includes(scenario) && !DEBIT_SCENARIOS.includes(scenario)) {
    return invalid({ scenario: 'unknown' })
  }
  // A debit collects what is expected, no other amount.
  if (DEBIT_SCENARIOS.includes(scenario) && amount != null)
    return invalid({ amount: 'transfer_only' })
  if (amount != null && !(Number.isSafeInteger(amount) && amount > 0)) {
    return invalid({ amount: 'invalid' })
  }
  // The name the middle office types for the payer of a transfer (BO-80 « autre payeur »).
  // The name stands for the payer: a scenario that names its own payer, or none, is not given
  // with it.
  if (payerName != null) {
    if (DEBIT_SCENARIOS.includes(scenario)) return invalid({ payerName: 'transfer_only' })
    if (scenario === 'other_payer') return invalid({ payerName: 'with_other_payer' })
    // A name holds a letter: punctuation alone would never name anyone.
    if (
      typeof payerName !== 'string' ||
      !/\p{L}/u.test(payerName) ||
      payerName.trim().length > 70
    ) {
      return invalid({ payerName: 'invalid' })
    }
  }
  return atomically(db, async (tx) => {
    const sub = await subscriptionOf(tx, subscriptionId)
    if (sub.status !== 'approved') return wrongStatus(sub.status)
    // As the bank's connector would (foundations 9): a transfer arrives on the IBAN dedicated to
    // the order and is attached by it, with no reference; a direct debit is collected for its
    // order. A payment expected before orders had an IBAN gets it first.
    await expectRemainder(tx, w, sub)
    if (DEBIT_SCENARIOS.includes(scenario)) {
      return simulateDebit(tx, w, sub, scenario as DebitScenario)
    }
    const { dedicatedIban } = expectedOf(sub, w.now, null)
    // No transfer is simulated while the order expects a debit: the holder asks for the
    // transfer first (`payByTransfer`), or the bank sends the debit back.
    if (!dedicatedIban) return invalid({ scenario: 'debit_expected' })
    const payment = await expectedOn(tx, dedicatedIban)
    if (!payment || payment.subscriptionId !== sub.id) return wrongStatus(sub.status)
    const holder = await holderName(tx, sub.holderId as string)
    // A wrong amount, when none is given: 100 € short, or 100 € over when 100 € or less is expected.
    const expected = payment.expectedAmount
    const received =
      amount ??
      (scenario !== 'wrong_amount'
        ? expected
        : expected > WRONG_BY
          ? expected - WRONG_BY
          : expected + WRONG_BY)
    const payer = payerName?.trim() || (scenario === 'other_payer' ? OTHER_PAYER : holder)
    // What the transfer is decides, as the connector would: its payer first, then its amount.
    const tolerance = await payerTolerance(tx)
    const mismatch = !samePayer(payer, holder, tolerance)
      ? 'payer'
      : received !== expected
        ? 'amount'
        : null
    // 6.4: `expected` → `received`, then the check of the payer and the amount: `matched`, or
    // `mismatch` for the middle office.
    await tx
      .update(t.payment)
      .set({
        receivedAmount: received,
        payerName: payer,
        payerIban: FICTITIOUS_IBAN,
        receivedAt: w.now,
        status: 'received',
      })
      .where(eq(t.payment.id, payment.id))
    await record(tx, w, {
      subjectType: 'payment',
      subjectId: payment.id,
      holderId: sub.holderId,
      action: 'payment.received',
      before: { status: 'expected' },
      after: { status: 'received', dedicatedIban },
    })
    const [after] = await tx
      .update(t.payment)
      .set({
        status: mismatch ? 'mismatch' : 'matched',
        mismatchReason: mismatch,
        matchedAt: mismatch ? null : w.now,
      })
      .where(eq(t.payment.id, payment.id))
      .returning()
    await record(tx, w, {
      subjectType: 'payment',
      subjectId: payment.id,
      holderId: sub.holderId,
      action: mismatch ? 'payment.mismatch' : 'payment.matched',
      before: { status: 'received' },
      after: {
        status: mismatch ? 'mismatch' : 'matched',
        reason: mismatch,
        expectedAmount: expected,
        receivedAmount: received,
      },
    })
    if (mismatch) {
      await openMismatchTasks(tx, w, after as Payment)
      await notify(tx, w, [...(await clientUsers(tx, sub)), ...(await adviserUsers(tx, sub))], {
        code: 'N8',
        subjectType: 'payment',
        subjectId: payment.id,
        target: `/subscriptions/${sub.id}`,
      })
    }
    // D3 v238 « Suivi des opérations »: the middle office is told, with the transfer's case.
    await tellStaff(tx, w, ['middle_office'], {
      code: 'STAFF_PAYMENT_RECEIVED',
      subjectType: 'payment',
      subjectId: payment.id,
      target: `/subscriptions/${sub.id}`,
      params: {
        case:
          mismatch === 'payer'
            ? 'payer'
            : received < expected
              ? 'short'
              : received > expected
                ? 'over'
                : 'expected',
      },
    })
    await settle(tx, w, sub, payment.id)
    return ok(after as Payment)
  })
}

/**
 * The order's method becomes the transfer (foundations 9): after a debit sent back by the bank,
 * or at the holder's choice while nothing is collected. The method is no part of what the
 * signature of the form covers, so the order stays signed; its line says why it changed. Its
 * mandate is no longer in force: coming back to the debit signs a new one.
 */
async function turnToTransfer(
  tx: Tx,
  w: Writer,
  sub: Subscription,
  cause: 'debit_rejected' | 'holder_choice' | 'account_dropped' | 'account_refused',
  reason: string | null = null,
): Promise<Subscription> {
  const [after] = await tx
    .update(t.subscription)
    .set({ answers: { ...sub.answers, paymentMethod: 'transfer' } })
    .where(eq(t.subscription.id, sub.id))
    .returning()
  await record(tx, w, {
    subjectType: 'subscription',
    subjectId: sub.id,
    holderId: sub.holderId,
    action: 'subscription.payment_method_changed',
    before: { paymentMethod: 'direct_debit' },
    after: { paymentMethod: 'transfer', cause },
    reason,
  })
  // An order waiting for a new account has no mandate in force left to end.
  if (cause === 'debit_rejected' || cause === 'holder_choice') await endMandate(tx, w, sub, cause)
  return after as Subscription
}

/**
 * A change of account dropped (INV-45, rule 5; the owner, 2026-11-29, following the
 * recommendation of issue 82, section 4): each order of the holder that waits for a mandate on
 * the new account turns to the transfer, as after a debit sent back, and the holder and the
 * adviser are told (N18, no amount); the transfer instructions take the place of the debit.
 * Coming back to the debit signs a new mandate, once an account is reviewed. A file refused
 * refuses its signed orders instead (`rejectFile`): nothing is asked for them.
 *
 * Read under the lock of the holder's current file, taken before the orders as `saveBlock` and
 * `rejectFile` take it: its account must still wait for its review (`pending_validation`), the
 * holder has something to do, the file in their hands (`OPEN_TO_HOLDER`) or a statement of the
 * account rejected and asked again, and their wait has ended (`holderWaitEnds`).
 * Only an order still open to a change of method and paying by debit whose last mandate ended
 * with the change of account (`waitsForNewAccount`), none in force: a debit collected kept its
 * mandate (`accountChanged`), and an order not signed yet has had none, its signature already
 * waiting for a reviewed account.
 */
export async function turnWaitingToTransfer(
  tx: Tx,
  w: Writer,
  holderId: string,
  dropped: { now: Date; remind: number },
): Promise<number> {
  const [file] = await tx
    .select({ id: t.investorFile.id, status: t.investorFile.status })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
    .for('share')
  if (!file) return 0
  const [account] = await tx
    .select({ status: t.fileBlock.status, confirmedAt: t.fileBlock.confirmedByHolderAt })
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, file.id),
        eq(t.fileBlock.kind, 'bank_details'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
  if (account?.status !== 'pending_validation') return 0
  // Entered for the holder and not confirmed: no mandate has ended with it.
  if (!account.confirmedAt) return 0
  const ends = await holderWaitEnds(tx, file, account.confirmedAt, dropped.remind)
  if (!ends || dropped.now < ends) return 0
  const candidates = await tx
    .select({ id: t.subscription.id })
    .from(t.subscription)
    .where(eq(t.subscription.holderId, holderId))
  let turned = 0
  for (const { id } of candidates) {
    const [sub] = await tx
      .select()
      .from(t.subscription)
      .where(eq(t.subscription.id, id))
      .for('update')
    if (!sub || !METHOD_OPEN.includes(sub.status) || chosenMethod(sub) !== 'direct_debit') continue
    if (await mandateInForce(tx, sub.id)) continue
    if (!(await waitsForNewAccount(tx, sub.id))) continue
    const after = await turnToTransfer(tx, w, sub, 'account_dropped')
    const expected = await expectByNewMethod(tx, w, after)
    await notify(tx, w, [...(await clientUsers(tx, sub)), ...(await adviserUsers(tx, sub))], {
      code: 'N18',
      subjectType: expected ? 'payment' : 'subscription',
      subjectId: expected ?? sub.id,
      target: `/subscriptions/${sub.id}`,
    })
    turned += 1
  }
  return turned
}

/**
 * A changed account refused by the middle office (D3 v119 BO-41-compte-refuse; foundations
 * section 9 [D]): each order of the holder that waited for a mandate on it turns to the transfer
 * at once, the holder and the adviser told (N18, no amount); the debit stays possible with a new
 * mandate on a validated account. The holder's current file is locked by the caller.
 */
export async function turnRefusedAccount(
  tx: Tx,
  w: Writer,
  holderId: string,
  sharedReason: string,
): Promise<number> {
  let turned = 0
  for (const { id } of await waitingForAccount(tx, holderId)) {
    // Read again under its lock: the order may have moved since.
    const [sub] = await tx
      .select()
      .from(t.subscription)
      .where(eq(t.subscription.id, id))
      .for('update')
    if (!sub || !(await waits(tx, sub))) continue
    const after = await turnToTransfer(tx, w, sub, 'account_refused', sharedReason)
    const expected = await expectByNewMethod(tx, w, after)
    await notify(tx, w, [...(await clientUsers(tx, sub)), ...(await adviserUsers(tx, sub))], {
      code: 'N18',
      subjectType: expected ? 'payment' : 'subscription',
      subjectId: expected ?? sub.id,
      target: `/subscriptions/${sub.id}`,
    })
    turned += 1
  }
  return turned
}

/** An order open to a change of method, paying by debit, its mandate ended by a change of account. */
async function waits(tx: Tx | Database, sub: Subscription) {
  if (!METHOD_OPEN.includes(sub.status) || chosenMethod(sub) !== 'direct_debit') return false
  if (await mandateInForce(tx, sub.id)) return false
  return waitsForNewAccount(tx, sub.id)
}

/**
 * The holder's orders that wait for a mandate on a reviewed account (BO-41-compte « Son
 * prélèvement »): the ones a refusal of the account turns to the transfer.
 */
export async function waitingForAccount(
  tx: Tx | Database,
  holderId: string,
): Promise<Subscription[]> {
  const subs = await tx.select().from(t.subscription).where(eq(t.subscription.holderId, holderId))
  const waiting: Subscription[] = []
  for (const sub of subs) if (await waits(tx, sub)) waiting.push(sub)
  return waiting
}

/**
 * When the holder's wait on a change of account ends, or null while they have nothing to do: the
 * file is in their hands (`OPEN_TO_HOLDER`), or a statement of the account was rejected and is
 * asked again of them (N3) while the file stays in review. The wait ends the reminder delay after
 * they were last asked: the change confirmed, each statement rejected, and each open request on
 * the file reminded at its due date (`dueOn`, or the delay after it was opened, as
 * `remindOwners` reads it), so that with a run each day the reminder (N12) comes a full delay
 * before the turn.
 */
async function holderWaitEnds(
  tx: Tx,
  file: { id: string; status: string },
  confirmedAt: Date,
  remind: number,
): Promise<Date | null> {
  const delay = remind * 86_400_000
  const statements = await tx
    .select({ decidedAt: t.requirement.decidedAt })
    .from(t.requirement)
    .where(
      and(
        eq(t.requirement.investorFileId, file.id),
        eq(t.requirement.kind, 'bank_statement_header'),
        eq(t.requirement.status, 'rejected'),
      ),
    )
  const withHolder: readonly string[] = OPEN_TO_HOLDER
  if (!withHolder.includes(file.status) && statements.length === 0) return null
  const items = tx
    .select({ id: t.requirement.id })
    .from(t.requirement)
    .where(eq(t.requirement.investorFileId, file.id))
  const requests = await tx
    .select({ dueOn: t.request.dueOn, createdAt: t.request.createdAt })
    .from(t.request)
    .where(
      and(
        eq(t.request.status, 'open'),
        or(eq(t.request.investorFileId, file.id), inArray(t.request.requirementId, items)),
      ),
    )
  let ends = confirmedAt.getTime() + delay
  for (const s of statements) {
    if (s.decidedAt) ends = Math.max(ends, s.decidedAt.getTime() + delay)
  }
  for (const r of requests) {
    const due = r.dueOn ? Date.parse(`${r.dueOn}T00:00:00Z`) : r.createdAt.getTime() + delay
    ends = Math.max(ends, due + delay)
  }
  return new Date(ends)
}

/**
 * The scheduled run's part for a change of account dropped: the holders whose current account
 * waits for its review, confirmed before the reminder delay of the work queue
 * (`work_queue.reminder_days`, its `remind`). Each is read again under its lock.
 */
export async function turnDroppedAccounts(tx: Tx, sys: Writer): Promise<number> {
  const { remind } = await delays(tx)
  const before = new Date(sys.now.getTime() - remind * 86_400_000)
  const holders = await tx
    .selectDistinct({ holderId: t.investorFile.holderId })
    .from(t.fileBlock)
    .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
    .where(
      and(
        eq(t.investorFile.isCurrent, 'yes'),
        eq(t.fileBlock.kind, 'bank_details'),
        eq(t.fileBlock.status, 'pending_validation'),
        isNull(t.fileBlock.supersededAt),
        lte(t.fileBlock.confirmedByHolderAt, before),
      ),
    )
  let turned = 0
  for (const { holderId } of holders) {
    turned += await turnWaitingToTransfer(tx, sys, holderId, { now: sys.now, remind })
  }
  return turned
}

/** A collected debit is matched: its delay has passed, or the simulation says so. */
async function clearDebit(
  tx: Tx,
  w: Writer,
  sub: Subscription,
  payment: Payment,
  how: 'delay_passed' | 'simulated',
): Promise<Payment> {
  const [after] = await tx
    .update(t.payment)
    .set({ status: 'matched', matchedAt: w.now })
    .where(eq(t.payment.id, payment.id))
    .returning()
  await record(tx, w, {
    subjectType: 'payment',
    subjectId: payment.id,
    holderId: sub.holderId,
    action: 'payment.matched',
    before: { status: 'received' },
    after: {
      status: 'matched',
      cleared: how,
      expectedAmount: payment.expectedAmount,
      receivedAmount: payment.receivedAmount,
    },
  })
  await settle(tx, w, sub, payment.id)
  return after as Payment
}

async function simulateDebit(
  tx: Tx,
  w: Writer,
  sub: Subscription,
  scenario: DebitScenario,
): Promise<Outcome<Payment>> {
  const debits = (await paymentsOf(tx, sub.id)).filter(
    (p) => p.direction === 'incoming' && p.method === 'direct_debit',
  )
  const planned = debits.find((p) => p.status === 'expected')
  const collected = debits.find((p) => p.status === 'received')
  if (scenario === 'debit_collected') {
    if (!planned) return invalid({ scenario: 'no_debit_expected' })
    // The account of the file changed: nothing is collected before the new mandate is signed.
    if (!planned.mandate) return invalid({ scenario: 'mandate_required' })
    const clearsOn = addBusinessDays(parisDay(w.now), await debitClearingDays(tx))
    const [after] = await tx
      .update(t.payment)
      .set({
        receivedAmount: planned.expectedAmount,
        payerName: await holderName(tx, sub.holderId as string),
        payerIban: FICTITIOUS_IBAN,
        receivedAt: w.now,
        clearsOn,
        status: 'received',
      })
      .where(eq(t.payment.id, planned.id))
      .returning()
    await record(tx, w, {
      subjectType: 'payment',
      subjectId: planned.id,
      holderId: sub.holderId,
      action: 'payment.received',
      before: { status: 'expected' },
      after: { status: 'received', method: 'direct_debit', clearsOn },
    })
    await tellStaff(tx, w, ['middle_office'], {
      code: 'STAFF_PAYMENT_RECEIVED',
      subjectType: 'payment',
      subjectId: planned.id,
      target: `/subscriptions/${sub.id}`,
      params: { case: 'debit' },
    })
    // Nothing is left to pay and nothing is matched yet: the order waits for the delay.
    await settle(tx, w, sub, planned.id)
    return ok(after as Payment)
  }
  if (scenario === 'debit_cleared') {
    if (!collected) return invalid({ scenario: 'no_debit_collected' })
    return ok(await clearDebit(tx, w, sub, collected, 'simulated'))
  }
  // Sent back by the payer's bank, at its date or inside the delay.
  const debit = collected ?? planned
  if (!debit) return invalid({ scenario: 'no_debit_expected' })
  // A debit with no mandate cannot be issued, so no bank can send it back.
  if (!debit.mandate) return invalid({ scenario: 'mandate_required' })
  // A debit not collected comes back at its date, not before (point 2 of #82).
  if (debit === planned && (!planned.plannedOn || planned.plannedOn > parisDay(w.now))) {
    return invalid({ scenario: 'not_due' })
  }
  // A collected debit comes back inside its delay: from its day it counts as received.
  if (debit === collected && (!collected.clearsOn || collected.clearsOn <= parisDay(w.now))) {
    return invalid({ scenario: 'delay_passed' })
  }
  const [after] = await tx
    .update(t.payment)
    .set({ status: 'rejected', rejectedAs: 'debit_rejected' })
    .where(eq(t.payment.id, debit.id))
    .returning()
  await record(tx, w, {
    subjectType: 'payment',
    subjectId: debit.id,
    holderId: sub.holderId,
    action: 'payment.rejected',
    before: { status: debit.status },
    after: { status: 'rejected', rejectedAs: 'debit_rejected' },
  })
  await closeTasks(tx, w, { paymentId: debit.id })
  const turned = await turnToTransfer(tx, w, sub, 'debit_rejected')
  // A debit above the threshold was approved on « on pense que ça va passer »: sent back, the
  // approval ends with it, and another debit asks for a new one.
  await endDebitException(tx, w, turned, 'debit_rejected')
  const next = await settle(tx, w, turned, debit.id, { replaces: debit.id })
  await notify(tx, w, [...(await clientUsers(tx, sub)), ...(await adviserUsers(tx, sub))], {
    code: 'N18',
    subjectType: 'payment',
    subjectId: next?.id ?? debit.id,
    target: `/subscriptions/${sub.id}`,
  })
  await openTask(tx, w, {
    kind: DEBIT_REJECTED_TASK,
    role: 'middle_office',
    subscriptionId: sub.id,
    paymentId: next?.id ?? debit.id,
  })
  return ok(after as Payment)
}

/**
 * The scheduled run's part for the payments (6.4): a debit collected whose clearing delay has
 * passed is matched by itself, and its order funded when that settles it. Orders at `approved`
 * only: an order sent back to an earlier step keeps its debit as it is until approved again.
 */
export async function clearDueDebits(tx: Tx, sys: Writer): Promise<number> {
  const today = parisDay(sys.now)
  const due = await tx
    .select({ id: t.payment.id, subscriptionId: t.payment.subscriptionId })
    .from(t.payment)
    .innerJoin(t.subscription, eq(t.subscription.id, t.payment.subscriptionId))
    .where(
      and(
        eq(t.payment.direction, 'incoming'),
        eq(t.payment.method, 'direct_debit'),
        eq(t.payment.status, 'received'),
        lte(t.payment.clearsOn, today),
        eq(t.subscription.status, 'approved'),
      ),
    )
    .orderBy(t.payment.receivedAt, t.payment.reference)
  let cleared = 0
  for (const row of due) {
    // The order first, then its payments: the order every writer locks them in.
    const sub = await subscriptionOf(tx, row.subscriptionId as string)
    const payment = (await paymentsOf(tx, sub.id)).find((p) => p.id === row.id)
    if (sub.status !== 'approved' || payment?.status !== 'received') continue
    await clearDebit(tx, sys, sub, payment, 'delay_passed')
    cleared += 1
  }
  return cleared
}

/** A payment of the order was received: to check, inside its delay, or matched. */
export const RECEIVED: readonly string[] = ['received', 'mismatch', 'matched']

/**
 * The statuses a retail order changes its method at by « Régler par virement » and « Régler par
 * prélèvement »: from the signature of its form until it is funded, sent back to be filled or
 * signed again included.
 */
export const METHOD_OPEN: readonly string[] = [
  'awaiting_investor',
  'awaiting_adviser',
  'awaiting_signature',
  'under_review',
  'info_requested',
  'approved',
]

/**
 * Whether the method of the order is no longer an answer of the journey: its form was signed,
 * or a mandate is in force. From then on the method changes by its two actions only (`fill`
 * refuses it), so that a debit never comes without its mandate signed.
 */
export const methodSettled = (
  sub: Pick<Subscription, 'signedAt'>,
  mandate: { id: string } | null,
): boolean => sub.signedAt !== null || mandate !== null

/**
 * Rewrites the payment expected by the method the order now has, when one is expected, and
 * says which it is.
 */
async function expectByNewMethod(tx: Tx, w: Writer, sub: Subscription): Promise<string | null> {
  // At `approved`, and on an order that stepped back from it and kept its payment expected.
  const planned = (await paymentsOf(tx, sub.id)).some(
    (p) => p.direction === 'incoming' && p.status === 'expected',
  )
  if (sub.status !== 'approved' && !planned) return null
  return (await expectRemainder(tx, w, sub))?.id ?? null
}

/**
 * « Régler par virement » (INV-57; the owner, 2026-11-28: « si c'est par virement, là, t'as rien
 * à signer »): who may sign the order turns it from the direct debit to the transfer while
 * nothing is collected (the mandate is the signatory's to leave, not a preparer's). « Passer au
 * virement » (BO-80; foundations 9): the middle office does it on the holder's behalf, with a
 * reason, and the holder and the adviser are told as after a debit sent back (N18). The
 * mandate ends, and the planned debit is no longer expected: the transfer instructions take
 * its place, under the same reference.
 */
export async function payByTransfer(
  db: Database,
  w: Writer,
  subscriptionId: string,
  reason?: string | null,
): Promise<Outcome<Subscription>> {
  const audience = w.rights.audience
  const said = reason?.trim() || null
  if (audience === 'backoffice' && !said) return invalid({ reason: 'required' })
  // An adviser fills an order and never signs it: the right to sign refuses the partner too.
  const decision = await authorize(
    db,
    w.rights,
    audience === 'backoffice' ? 'payment.record' : 'subscription.sign',
    { kind: 'subscription', id: subscriptionId },
  )
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  return atomically(db, async (tx) => {
    const sub = await subscriptionOf(tx, subscriptionId)
    const mandate = await mandateInForce(tx, sub.id)
    if (!METHOD_OPEN.includes(sub.status) || !methodSettled(sub, mandate)) {
      return wrongStatus(sub.status)
    }
    if (sub.channel === 'institutional' || chosenMethod(sub) !== 'direct_debit') {
      return invalid({ paymentMethod: 'not_direct_debit' })
    }
    if (await debitCollected(tx, sub.id)) return invalid({ paymentMethod: 'debit_collected' })
    const by: Writer = audience === 'backoffice' ? { ...w, onBehalfOfHolderId: sub.holderId } : w
    const turned = await turnToTransfer(
      tx,
      by,
      sub,
      'holder_choice',
      audience === 'backoffice' ? said : null,
    )
    const expected = await expectByNewMethod(tx, by, turned)
    if (audience === 'backoffice') {
      // Its subject is the payment expected, when there is one: the link opens its instructions.
      await notify(tx, w, [...(await clientUsers(tx, sub)), ...(await adviserUsers(tx, sub))], {
        code: 'N18',
        subjectType: expected ? 'payment' : 'subscription',
        subjectId: expected ?? sub.id,
        target: `/subscriptions/${sub.id}`,
      })
    }
    return ok(turned)
  })
}

/**
 * « Régler par prélèvement » (INV-57; the owner, 2026-11-28: « pour un prélèvement, t'es obligé
 * de signer un mandat de prélèvement »): who may sign the order signs a mandate, and only the
 * mandate; the form is not signed again. Never on the holder's behalf: not the middle office,
 * not an adviser. Where the debit is allowed, as the threshold stands that day, and while
 * nothing was received for the order, on the account of the file once the middle office
 * reviewed it: a mandate signed after the form opens no check of its own (foundations 9). It
 * also signs the mandate an order paying by debit waits for after the account of the file
 * changed. A debit expected is planned from that day.
 */
export async function payByDebit(
  db: Database,
  w: Writer,
  subscriptionId: string,
  how: {
    method: 'email_code' | 'face_id'
    deviceId: string | null
    /** The code received for the mandate (`signature-code` with `purpose: 'mandate'`). */
    code?: unknown
    /** Face ID's answer to a challenge asked for the mandate (#393). */
    challenge?: unknown
    proof?: unknown
    secret?: string
  },
): Promise<Outcome<Subscription>> {
  const decision = await authorize(db, w.rights, 'subscription.sign', {
    kind: 'subscription',
    id: subscriptionId,
  })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  if (w.rights.audience !== 'investor' || w.onBehalfOfHolderId) return forbidden()
  if (!how.secret) throw new Error('payByDebit: needs the secret')
  const { checkConfirmation, consumeConfirmation } = await import('../signing/service')
  const confirmed = await checkConfirmation(db, w, subscriptionId, 'mandate', how, how.secret)
  if (!confirmed.ok) return confirmed
  return atomically(db, async (tx) => {
    const sub = await subscriptionOf(tx, subscriptionId)
    // Before its signature the method is an answer of the journey, and the mandate is signed
    // with the form.
    if (!METHOD_OPEN.includes(sub.status) || sub.signedAt === null) return wrongStatus(sub.status)
    if (await mandateInForce(tx, sub.id)) {
      return invalid({ paymentMethod: 'already_direct_debit' })
    }
    if (!debitAllowed(sub, await debitLimit(tx, sub))) {
      return invalid({ paymentMethod: 'transfer_only' })
    }
    const received = (await paymentsOf(tx, sub.id)).some(
      (p) => p.direction === 'incoming' && RECEIVED.includes(p.status),
    )
    if (received) return invalid({ paymentMethod: 'payment_received' })
    const account = await lockedAccountOf(tx, sub.holderId as string)
    if (!account) return invalid({ paymentMethod: 'no_bank_account' })
    if (!account.reviewed) return invalid({ paymentMethod: 'account_in_review' })
    await consumeConfirmation(tx, confirmed.value, w.now)
    const mandate = await signMandate(tx, w, sub, { method: how.method, deviceId: how.deviceId })
    if (!mandate) return invalid({ paymentMethod: 'no_bank_account' })
    let turned = sub
    if (chosenMethod(sub) !== 'direct_debit') {
      const [after] = await tx
        .update(t.subscription)
        .set({ answers: { ...sub.answers, paymentMethod: 'direct_debit' } })
        .where(eq(t.subscription.id, sub.id))
        .returning()
      turned = after as Subscription
      await record(tx, w, {
        subjectType: 'subscription',
        subjectId: sub.id,
        holderId: sub.holderId,
        action: 'subscription.payment_method_changed',
        before: { paymentMethod: 'transfer' },
        after: {
          paymentMethod: 'direct_debit',
          cause: 'holder_choice',
          mandate: mandate.reference,
        },
      })
    }
    await expectByNewMethod(tx, w, turned)
    // The transfer the middle office was to ask for after a debit sent back is no longer asked.
    await closeTasks(tx, w, { subscriptionId: sub.id, kind: DEBIT_REJECTED_TASK })
    return ok(turned)
  })
}

/** The right a manual match asks: another payer is compliance's to accept (BO-80). */
const matchRight = (mismatchReason: string | null) =>
  mismatchReason === 'payer' ? ('payment.accept_payer' as const) : ('payment.record' as const)

/**
 * A payment in `mismatch` matched after it was checked, with a reason: the transfer is kept for
 * the order, for the amount it brought. A wrong amount is the middle office's: kept, what is
 * still to be paid is expected of the investor, and what is beyond the order is a surplus to
 * refund (`refundSurplus`); or the middle office sends it back (`rejectPayment`). Another payer
 * (BO-80) is never the middle office's alone: compliance accepts the payer, with a reason and a
 * personal document of the holder as evidence (uploaded by the holder or by the middle office).
 * Compliance accepts a payer, never an amount: a transfer of another amount than is expected of
 * it now, the order as it stands and its other lines counted, stays to check on its amount, for
 * the middle office, which keeps it or sends it back whole.
 */
export async function matchManually(
  db: Database,
  w: Writer,
  paymentId: string,
  reason: string,
  evidenceDocumentId?: string | null,
): Promise<Outcome<Payment>> {
  if (!reason?.trim()) return invalid({ reason: 'required' })
  const [found] = await db
    .select({ subscriptionId: t.payment.subscriptionId, mismatchReason: t.payment.mismatchReason })
    .from(t.payment)
    .where(eq(t.payment.id, paymentId))
  if (!found?.subscriptionId) return notFound()
  const order = { kind: 'subscription' as const, id: found.subscriptionId }
  const asked = matchRight(found.mismatchReason)
  const decision = await authorize(db, w.rights, asked, order)
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  return atomically(db, async (tx) => {
    const sub = await subscriptionOf(tx, found.subscriptionId as string)
    const [payment] = await tx
      .select()
      .from(t.payment)
      .where(eq(t.payment.id, paymentId))
      .for('update')
    if (payment?.status !== 'mismatch' || sub.status !== 'approved') {
      return wrongStatus(payment?.status ?? sub.status)
    }
    // The right is the one the payment asks as it is locked: its reason is written when the
    // money arrives, which may be after the read above.
    const otherPayer = payment.mismatchReason === 'payer'
    if (matchRight(payment.mismatchReason) !== asked) {
      const again = await authorize(tx, w.rights, matchRight(payment.mismatchReason), order)
      if (!again.allowed) return forbidden()
    }
    if (otherPayer) {
      // Refused, the payer is not accepted after: the middle office sends the transfer back.
      if (await payerRefused(tx, paymentId)) return wrongStatus('payer_refused')
      if (!evidenceDocumentId) return invalid({ documentId: 'required' })
      // The evidence is a personal document of the holder, not deleted (for example the
      // declaration of another entity of the group as payer, INV-66).
      if (!(await personalDocument(tx, sub, evidenceDocumentId))) {
        return invalid({ documentId: 'unknown' })
      }
    }
    const line = {
      subjectType: 'payment',
      subjectId: paymentId,
      holderId: sub.holderId,
      before: { status: 'mismatch', reason: payment.mismatchReason },
      reason: reason.trim(),
    } as const
    // What is expected of this transfer now: what the order asks as it stands, less what its
    // other lines hold. The amount it was expected for when it arrived may be another, since the
    // order can change while it waits.
    const funds = await fundsOf(tx, sub)
    const received = payment.receivedAmount ?? 0
    const expectedNow = Math.max(
      funds.asked - funds.net - funds.clearing - (funds.toCheck - received),
      0,
    )
    if (otherPayer && received !== expectedNow) {
      // The payer is accepted; the amount is not compliance's to accept.
      const [toCheck] = await tx
        .update(t.payment)
        .set({ mismatchReason: 'amount' })
        .where(eq(t.payment.id, paymentId))
        .returning()
      await record(tx, w, {
        ...line,
        action: 'payment.payer_accepted',
        after: {
          status: 'mismatch',
          reason: 'amount',
          expectedAmount: expectedNow,
          receivedAmount: received,
          evidenceDocumentId: evidenceDocumentId as string,
        },
      })
      await closeTasks(tx, w, { paymentId, kind: ACCEPT_PAYER_TASK })
      // The amount is now the middle office's to check: its task opens with the payer accepted.
      await openTask(tx, w, {
        kind: MISMATCH_TASK,
        role: 'middle_office',
        subscriptionId: sub.id,
        paymentId,
      })
      return ok(toCheck as Payment)
    }
    const [after] = await tx
      .update(t.payment)
      .set({ status: 'matched', matchedAt: w.now, matchedBy: w.rights.userId })
      .where(eq(t.payment.id, paymentId))
      .returning()
    await record(tx, w, {
      ...line,
      action: otherPayer ? 'payment.payer_accepted' : 'payment.matched_by_hand',
      after: {
        status: 'matched',
        expectedAmount: payment.expectedAmount,
        receivedAmount: payment.receivedAmount,
        ...(otherPayer ? { evidenceDocumentId: evidenceDocumentId as string } : {}),
      },
    })
    await closeTasks(tx, w, { paymentId })
    await settle(tx, w, sub, paymentId)
    return ok(after as Payment)
  })
}

/**
 * The middle office sends back a payment it cannot accept (another payer, a wrong amount): it is
 * `rejected`, the whole transfer returned, and what is then still to be paid is expected, under
 * its own reference (6.4, 9).
 */
export async function rejectPayment(
  db: Database,
  w: Writer,
  paymentId: string,
  reason: string,
): Promise<Outcome<Payment>> {
  if (!reason?.trim()) return invalid({ reason: 'required' })
  const [found] = await db
    .select({ subscriptionId: t.payment.subscriptionId })
    .from(t.payment)
    .where(eq(t.payment.id, paymentId))
  if (!found?.subscriptionId) return notFound()
  const decision = await authorize(db, w.rights, 'payment.record', {
    kind: 'subscription',
    id: found.subscriptionId,
  })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  return atomically(db, async (tx) => {
    const sub = await subscriptionOf(tx, found.subscriptionId as string)
    const [payment] = await tx
      .select()
      .from(t.payment)
      .where(eq(t.payment.id, paymentId))
      .for('update')
    if (
      !payment ||
      !['received', 'mismatch'].includes(payment.status) ||
      sub.status !== 'approved'
    ) {
      return wrongStatus(payment?.status ?? sub.status)
    }
    // A debit comes back by the payer's bank only (`simulateIncoming`, `debit_rejected`).
    if (payment.method === 'direct_debit') return invalid({ payment: 'direct_debit' })
    // Another payer is compliance's first: the transfer goes back once it refused the payer
    // (BO-80, PRD 30; #897, D3 v205), never while compliance may still accept it.
    if (
      payment.status === 'mismatch' &&
      payment.mismatchReason === 'payer' &&
      !(await payerRefused(tx, paymentId))
    ) {
      return gateClosed('payer_to_check')
    }
    const [after] = await tx
      .update(t.payment)
      .set({ status: 'rejected', rejectedAs: 'sent_back' })
      .where(eq(t.payment.id, paymentId))
      .returning()
    await record(tx, w, {
      subjectType: 'payment',
      subjectId: paymentId,
      holderId: sub.holderId,
      action: 'payment.rejected',
      before: { status: payment.status },
      after: { status: 'rejected', rejectedAs: 'sent_back' },
      reason: reason.trim(),
    })
    await closeTasks(tx, w, { paymentId })
    const next = await settle(tx, w, sub, paymentId, { replaces: paymentId })
    await notify(tx, w, [...(await clientUsers(tx, sub)), ...(await adviserUsers(tx, sub))], {
      code: 'N8',
      subjectType: 'payment',
      subjectId: next?.id ?? paymentId,
      target: `/subscriptions/${sub.id}`,
    })
    return ok(after as Payment)
  })
}

/**
 * Compliance refuses the payer of a transfer from another payer, with a reason read by 1vest
 * only (BO-80, D3 v205 `BO-80-payeur-etats` 4): the transfer stays to check, and the middle
 * office is given « Renvoyer un virement », the sending back being its to do and not
 * compliance's (PRD 30).
 */
export async function refusePayer(
  db: Database,
  w: Writer,
  paymentId: string,
  reason: string,
): Promise<Outcome<Payment>> {
  if (!reason?.trim()) return invalid({ reason: 'required' })
  const [found] = await db
    .select({ subscriptionId: t.payment.subscriptionId })
    .from(t.payment)
    .where(eq(t.payment.id, paymentId))
  if (!found?.subscriptionId) return notFound()
  const decision = await authorize(db, w.rights, 'payment.accept_payer', {
    kind: 'subscription',
    id: found.subscriptionId,
  })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  return atomically(db, async (tx) => {
    const sub = await subscriptionOf(tx, found.subscriptionId as string)
    const [payment] = await tx
      .select()
      .from(t.payment)
      .where(eq(t.payment.id, paymentId))
      .for('update')
    if (
      payment?.status !== 'mismatch' ||
      payment.mismatchReason !== 'payer' ||
      sub.status !== 'approved'
    ) {
      return wrongStatus(payment?.status ?? sub.status)
    }
    if (await payerRefused(tx, paymentId)) return wrongStatus('payer_refused')
    await record(tx, w, {
      subjectType: 'payment',
      subjectId: paymentId,
      holderId: sub.holderId,
      action: PAYER_REFUSED,
      before: { status: 'mismatch', reason: 'payer' },
      after: { status: 'mismatch', reason: 'payer' },
      reason: reason.trim(),
      staffOnly: true,
    })
    await closeTasks(tx, w, { paymentId, kind: ACCEPT_PAYER_TASK })
    await openTask(tx, w, {
      kind: RETURN_TRANSFER_TASK,
      role: 'middle_office',
      subscriptionId: sub.id,
      paymentId,
    })
    return ok(payment)
  })
}

/** The transfers matched of an order, the last matched first. */
function lastMatchedFirst(rows: readonly Payment[]): Payment[] {
  return rows
    .filter((p) => p.direction === 'incoming' && p.status === 'matched')
    .sort((a, b) => (b.matchedAt?.getTime() ?? 0) - (a.matchedAt?.getTime() ?? 0))
}

/**
 * What the refund lines of an order took off each of its transfers: a refund line is taken from
 * one transfer, named on its history line (`payment.surplus_refunded`, `after.of`).
 */
async function refundedFrom(tx: Tx, rows: readonly Payment[]): Promise<Map<string, number>> {
  const refunds = rows.filter((p) => p.direction === 'outgoing' && p.status === 'refunded')
  const taken = new Map<string, number>()
  if (refunds.length === 0) return taken
  const lines = await tx
    .select({ refundId: t.timelineEvent.subjectId, after: t.timelineEvent.after })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.action, 'payment.surplus_refunded'),
        inArray(
          t.timelineEvent.subjectId,
          refunds.map((refund) => refund.id),
        ),
      ),
    )
  for (const refund of refunds) {
    const of = lines.find((line) => line.refundId === refund.id)?.after?.of
    if (typeof of === 'string') taken.set(of, (taken.get(of) ?? 0) + refund.expectedAmount)
  }
  return taken
}

/** What a transfer still holds: what it brought, less what refund lines took off it. */
const heldOf = (payment: Payment, taken: Map<string, number>) =>
  (payment.receivedAmount ?? 0) - (taken.get(payment.id) ?? 0)

/**
 * The middle office refunds what an order holds beyond what it asks (a transfer of more than was
 * expected and kept, or an order reduced after it was paid), with a reason: a refund line for
 * the surplus, taken from the last transfer matched and sent to its payer. A transfer gives back
 * no more than it still holds: a larger surplus takes another refund, from the transfer matched
 * before. A surplus is on matched money, so the refund does not wait for a transfer still to
 * check. Simulated, as the incoming transfers are. The order is funded once what it holds is
 * what it asks.
 */
export async function refundSurplus(
  db: Database,
  w: Writer,
  subscriptionId: string,
  reason: string,
): Promise<Outcome<Payment>> {
  if (!reason?.trim()) return invalid({ reason: 'required' })
  const decision = await authorize(db, w.rights, 'payment.record', {
    kind: 'subscription',
    id: subscriptionId,
  })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  return atomically(db, async (tx) => {
    const sub = await subscriptionOf(tx, subscriptionId)
    if (sub.status !== 'approved') return wrongStatus(sub.status)
    const rows = await paymentsOf(tx, sub.id)
    const { surplus } = fundsFrom(sub, rows)
    if (surplus === 0) return invalid({ surplus: 'none' })
    // A surplus is matched money beyond what is asked: a transfer matched still holds some.
    const taken = await refundedFrom(tx, rows)
    const source = lastMatchedFirst(rows).find((p) => heldOf(p, taken) > 0) as Payment
    const amount = Math.min(surplus, heldOf(source, taken))
    const [refund] = await tx
      .insert(t.payment)
      .values({
        subscriptionId: sub.id,
        direction: 'outgoing',
        expectedAmount: amount,
        method: 'transfer',
        currency: sub.currency,
        reference: refundReference(
          sub.reference,
          rows.filter((p) => p.direction === 'outgoing').length,
        ),
        payerName: source.payerName,
        payerIban: source.payerIban,
        status: 'refunded',
        matchedAt: w.now,
        matchedBy: w.rights.userId,
        createdAt: w.now,
      })
      .returning()
    await record(tx, w, {
      subjectType: 'payment',
      subjectId: refund?.id as string,
      holderId: sub.holderId,
      action: 'payment.surplus_refunded',
      after: {
        subscriptionId: sub.id,
        status: 'refunded',
        amount,
        of: source.id,
      },
      reason: reason.trim(),
    })
    await closeTasks(tx, w, { subscriptionId: sub.id, kind: REFUND_SURPLUS_TASK })
    await settle(tx, w, sub, refund?.id as string)
    return ok(refund as Payment)
  })
}

/**
 * Money received for an order that ends without units (an ELTIF withdrawal, a cancellation or a
 * rejection after payment) is refunded (foundations 6.1, 6.4), in the caller's transaction:
 * each transfer the order holds becomes `refunded`, and its line says the amount returned: what
 * it brought, less what the refund lines taken from it already sent back. A payment still
 * expected is no longer: it is `cancelled`.
 */
export async function refundPayments(tx: Tx, w: Writer, sub: typeof t.subscription.$inferSelect) {
  const all = await paymentsOf(tx, sub.id)
  const rows = all.filter((p) => p.direction === 'incoming')
  const held = rows.filter((p) => ['received', 'matched', 'mismatch'].includes(p.status))
  const taken = await refundedFrom(tx, all)
  for (const payment of held) {
    await tx.update(t.payment).set({ status: 'refunded' }).where(eq(t.payment.id, payment.id))
    await record(tx, w, {
      subjectType: 'payment',
      subjectId: payment.id,
      holderId: sub.holderId,
      action: 'payment.refunded',
      before: { status: payment.status },
      after: { status: 'refunded', amount: heldOf(payment, taken) },
    })
    await closeTasks(tx, w, { paymentId: payment.id })
  }
  for (const payment of rows.filter((p) => p.status === 'expected')) {
    await tx.update(t.payment).set({ status: 'cancelled' }).where(eq(t.payment.id, payment.id))
    await record(tx, w, {
      subjectType: 'payment',
      subjectId: payment.id,
      holderId: sub.holderId,
      action: 'payment.cancelled',
      before: { status: 'expected', expectedAmount: payment.expectedAmount },
      after: { status: 'cancelled' },
    })
  }
  // Nothing more is debited for an order that ended: its mandate is no longer in force.
  await endMandate(tx, w, sub, 'order_ended')
  // Nor is a debit above the threshold, asked or approved, still open for it.
  await endDebitException(tx, w, sub, 'order_ended')
  return held.length
}
