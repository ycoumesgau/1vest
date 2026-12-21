import { createHash, randomUUID } from 'node:crypto'
import { and, desc, eq, inArray, isNull, like, or, sql } from 'drizzle-orm'
import { authorize, loadRights, type Rights, type Target } from '../access/authorize'
import { agreedClasses } from '../access/firm-classes'
import { ACTION_TARGETS, type Action } from '../access/policy'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { notHeld } from '../documents/held'
import { arrivalOfDay, parisDay, receivedOn } from '../documents/received'
import { PARTNER_SOURCES } from '../documents/service'
import type { Storage } from '../documents/storage'
import {
  ensureFileRequirements,
  ensureOrderRequirements,
  orderRequirementsOpen,
} from '../files/requirements'
import { signingRefusal } from '../files/restricted'
import {
  askedOutside,
  DEMO_PROVIDER,
  type ScreeningProvider,
  screen,
  screeningOwed,
} from '../files/screening'
import { classAt, fundAt } from '../funds/as-of'
import {
  accessFloor,
  amountRefusal,
  anEntityTakes,
  distributionFeeRefusal,
  forRetailOrders,
  type Held,
  onThePlatform,
  refusal,
} from '../funds/eligibility'
import { entitiesOf } from '../funds/entities'
import { amountStateOf } from '../institutional/amount'
import {
  commitmentMissingOf,
  documentsAsked,
  INSTITUTIONAL_DECLARATION_GROUPS,
  INSTITUTIONAL_DECLARATIONS_VERSION,
  kidRequiredOf,
  openingsOf,
} from '../institutional/commitment'
import { COMMITMENT_OPEN } from '../institutional/documents'
import { type InvitationConfig, sendStartLink } from '../invitations/service'
import { parisDayStart } from '../outbox/outside'
import {
  atomically,
  forbidden,
  gateClosed,
  invalid,
  notFound,
  type Outcome,
  ok,
  type Refusal,
  Refused,
  refusable,
  wrongStatus,
} from '../outcome'
import {
  debitAllowed,
  debitLimit,
  endDebitException,
  methodOf,
  openDebitException,
} from '../payments/debit'
import { askedAmount, chosenMethod } from '../payments/expected'
import { debitCollected, expectRemainder, fundsFrom, paymentsOf } from '../payments/funds'
import {
  endMandate,
  lockedAccountOf,
  type Mandate,
  type MandateSigning,
  mandateInForce,
  signMandate,
  waitsForNewAccount,
} from '../payments/mandate'
import { methodSettled, refundPayments } from '../payments/service'
import { DEBIT_EXCEPTION_TASK, openMismatchTasks, openSurplusTask } from '../payments/tasks'
import { signedWith } from '../signing/face-id'
import {
  checkConfirmation,
  consumeConfirmation,
  fileSignedForm,
  readingsDone,
  spendCodes,
} from '../signing/service'
import { testPassed } from '../suitability/service'
import { REASON_MAX } from '../work/tasks'
import {
  ATTACH_EMAILED_TASK,
  closeTasks,
  type NoticeCode,
  notify,
  openTask,
  record,
  type Tx,
  type Writer,
} from '../write'
import { changeOpen } from './change'
import { checksOpen, openLines } from './checks'
import { concentrationAnswered } from './concentration'
import { groupsToConfirm } from './confirmation'
import { EVIDENCE_CATEGORY, keptOfReading } from './evidence-reading'
import { type ExpectedRole, expectedOf } from './expected-people'
import { heldOf, holderKindsOf, journeyKindsOf, minimumFor } from './held'
import { HELD_BY_CASE, heldOnline, holderCaseRefusal, holderCases } from './holder-case'
import {
  cancelRefusal,
  clientCancelUntil,
  type Gate,
  gatesFor,
  OWNER,
  type OwnerRole,
  rank,
  type Status,
  type SubscriptionAction,
  TERMINAL,
  TRANSITIONS,
  type Transition,
} from './machine'
import {
  endPaperRequests,
  PAPER_FILED,
  PAPER_FORM,
  PAPER_MANDATE,
  PAPER_VOIDED,
  type PaperReading,
  type PaperVerdict,
  paperFiledScans,
  paperScan,
  paperWaiting,
  RECORD_PAPER_TASK,
} from './paper'
import { ReadingUnavailable, spendReading } from './paper-reading'
import {
  adviserUsers,
  clientUsers,
  ownerUsers,
  STAFF_OWNERS,
  signatoryAdviser,
  signingRule,
} from './people'

/** What the client no longer does online once a paper form waits (D1 6.94, #243). */
const HELD_BY_PAPER: readonly SubscriptionAction[] = ['sign', 'ask_change', 'cancel']

export type Subscription = typeof t.subscription.$inferSelect

/** The six groups of INV-53, one tick each, never on behalf. */
export const DECLARATION_GROUPS = [
  'risks',
  'documents',
  'fees',
  'tax',
  'source_of_funds',
  'advice',
] as const
export type DeclarationGroup = (typeof DECLARATION_GROUPS)[number]
export const DECLARATIONS_VERSION = '2026-11'

const target = (id: string) => ({ kind: 'subscription' as const, id })

/**
 * Whether the session may take `action` on the subscription: it must read the subscription
 * (404 otherwise), then hold the right on the subscription, or, for a right that applies to the
 * holder or the group (`suitability.attest`, `invitation.send`), on the subscription's holder or
 * group.
 */
async function allowed(db: Database, w: Pick<Writer, 'rights'>, action: Action, id: string) {
  const read = await authorize(db, w.rights, 'subscription.read', target(id))
  if (!read.allowed) return notFound()
  let on: Target = target(id)
  if (!ACTION_TARGETS[action].includes('subscription')) {
    const [sub] = await db
      .select({ holderId: t.subscription.holderId, clientGroupId: t.subscription.clientGroupId })
      .from(t.subscription)
      .where(eq(t.subscription.id, id))
    if (ACTION_TARGETS[action].includes('holder') && sub?.holderId) {
      on = { kind: 'holder', id: sub.holderId }
    } else if (ACTION_TARGETS[action].includes('client_group') && sub?.clientGroupId) {
      on = { kind: 'client_group', id: sub.clientGroupId }
    } else {
      return forbidden()
    }
  }
  const decision = await authorize(db, w.rights, action, on)
  return decision.allowed ? null : forbidden()
}

/**
 * The actions the session may take now on the subscription: its status, its channel, the
 * audience and the right. What the screens show as buttons; the service checks again on write.
 */

/**
 * An institutional order one of the LP's signatories already signed (INV-64, joint signature):
 * the LP team no longer cancels it, though its status waits for the other signatures, since a
 * cancellation would wipe a signature given (the owner's « jusqu'à sa signature », #897).
 */
async function lpSignatureGiven(db: Database | Tx, rights: Rights, sub: Subscription) {
  if (sub.channel !== 'institutional' || rights.audience === 'backoffice') return false
  const rows = await db
    .select({ id: t.signature.id })
    .from(t.signature)
    .where(eq(t.signature.subscriptionId, sub.id))
    .limit(1)
  return rows.length > 0
}

/**
 * Whether an order held by its holder's refused file may be refused (#153, #1009, #1061): a funded
 * one, or one « À signer », once the file is refused, no paper form waiting (a form waiting on a
 * refused file is held by the refusal: D3 v211, and v217 for the online signature). Other statuses
 * are the machine's alone.
 */
async function refusalHeld(db: Database | Tx, sub: Subscription): Promise<boolean> {
  if (sub.status === 'funded') return !(await fileRefused(db, sub.holderId))
  if (sub.status === 'awaiting_signature')
    return !(await fileRefused(db, sub.holderId)) || (await paperWaiting(db, sub)) !== null
  return false
}

/** What a file 1vest refused holds on an order (#981): no screen offers it, `apply` refuses it. */
const REFUSED_FILE_HOLDS: SubscriptionAction[] = [
  'complete',
  // An order sent to the signature after the refusal would have no signature to wait for, nor the
  // line and task the refusal writes (#1061).
  'attest',
  'sign',
  'sign_institutional',
  'record_offline_signature',
  'file_paper_form',
]

export async function availableActions(
  db: Database,
  rights: Rights,
  sub: Subscription,
): Promise<SubscriptionAction[]> {
  const out: SubscriptionAction[] = []
  for (const [action, tr] of Object.entries(TRANSITIONS) as [SubscriptionAction, Transition][]) {
    if (!tr.from.includes(sub.status) || !tr.channels.includes(sub.channel)) continue
    if (!tr.audiences.includes(rights.audience)) continue
    // A cancellation the service would refuse is not offered (#897).
    if (action === 'cancel' && cancelRefusal(sub, rights.audience, new Date())) continue
    if (action === 'cancel' && (await lpSignatureGiven(db, rights, sub))) continue
    // A funded order offers its refusal only once the holder's file is refused (#153), and so
    // does one waiting for a signature that will never come (#1009).
    if (action === 'reject' && (await refusalHeld(db, sub))) continue
    // « À signer » asks only about a paper form waiting (D3 BO-21-papier).
    if (
      action === 'request_info' &&
      sub.status === 'awaiting_signature' &&
      !(await paperWaiting(db, sub))
    )
      continue
    // A paper form waiting (#243): the adviser files no second one, the client has nothing left
    // to do online.
    if (
      (action === 'file_paper_form' ||
        (rights.audience === 'investor' && HELD_BY_PAPER.includes(action))) &&
      (await paperWaiting(db, sub))
    )
      continue
    if ((await allowed(db, { rights }, tr.right, sub.id)) === null) out.push(action)
  }
  // A file 1vest refused: nothing leads the order to a signature (#981).
  if (out.some((a) => REFUSED_FILE_HOLDS.includes(a)) && (await fileRefused(db, sub.holderId)))
    return out.filter((a) => !REFUSED_FILE_HOLDS.includes(a))
  // A holder who may not order online (`holder-case.ts`): the last steps are not offered.
  if (heldOnline(rights.audience, sub) && out.some((a) => HELD_BY_CASE.includes(a as never))) {
    if ((await holderCases(db, sub.holderId, new Date())).length > 0)
      return out.filter((a) => !HELD_BY_CASE.includes(a as never))
  }
  return out
}

/**
 * Whether the session may file a paper form on the order now (#243): what `file_paper_form`
 * checks before anything else, so that a reading is spent on a form that may be filed only.
 */
export async function mayFilePaper(
  db: Database,
  w: Pick<Writer, 'rights'>,
  id: string,
): Promise<Refusal | null> {
  const transition = TRANSITIONS.file_paper_form
  const refusal = await allowed(db, w, transition.right, id)
  if (refusal) return refusal
  if (!transition.audiences.includes(w.rights.audience)) return forbidden()
  const [sub] = await db.select().from(t.subscription).where(eq(t.subscription.id, id))
  if (!sub) return notFound()
  if (!transition.channels.includes(sub.channel) || !transition.from.includes(sub.status)) {
    return wrongStatus(sub.status)
  }
  if (await paperWaiting(db, sub)) return gateClosed('paper_waiting')
  return null
}

/**
 * Whether the adviser may fill the origin of the funds for the client now (D2 PAR-33-remplir,
 * #183): an advised order waiting for its client, whose group « Origine des fonds » the client has
 * not accepted. What the reading of its evidence (#239) checks before anything is read.
 */
export async function mayFillForClient(
  db: Database,
  w: Pick<Writer, 'rights'>,
  id: string,
): Promise<Refusal | null> {
  const refusal = await allowed(db, w, 'subscription.fill', id)
  if (refusal) return refusal
  if (w.rights.audience !== 'partner') return forbidden()
  const [sub] = await db.select().from(t.subscription).where(eq(t.subscription.id, id))
  if (!sub) return notFound()
  if (sub.channel !== 'advised' || sub.status !== 'awaiting_investor') {
    return wrongStatus(sub.status)
  }
  if (sub.declarationsAccepted.some((d) => d.key === 'source_of_funds')) {
    return gateClosed('group_accepted')
  }
  return null
}

/**
 * What `file_paper_form` takes (#243): the scan, the day it arrived, and the mandate or the turn
 * to the transfer. Checked before the reading, so that no reading is spent on a filing refused
 * anyway, and again under the lock.
 */
async function paperFiling(db: Database | Tx, w: Writer, sub: Subscription, input: ActInput) {
  const form = await paperScan(db, sub, input.documentId, PAPER_FORM)
  if (!form) throw new Refused(invalid({ documentId: 'required' }))
  // The day it arrived: a Paris day, from the attestation (the order came to « À signer »)
  // to today.
  const day = receivedOn(input.receivedAt, w.now)
  if (day === null) throw new Refused(invalid({ receivedAt: 'required' }))
  if (day === 'invalid' || day === 'future') throw new Refused(invalid({ receivedAt: day }))
  if (day < parisDay(sub.statusChangedAt)) {
    throw new Refused(invalid({ receivedAt: 'before_attestation' }))
  }
  // 7.4, rule 3: a debit takes the mandate signed on paper with the form; without one, the
  // order turns to the transfer, as the adviser says.
  const debit = methodOf(sub, await debitLimit(db, sub)) === 'direct_debit'
  // A mandate already in force (signed online before a correction) pays the debit: no paper
  // mandate, and no turn to the transfer here, which is the holder's (INV-57).
  if (debit && (await mandateInForce(db, sub.id))) {
    if (input.mandateDocumentId) throw new Refused(invalid({ mandateDocumentId: 'in_force' }))
    if (input.transfer) throw new Refused(invalid({ transfer: 'mandate_in_force' }))
    return { form, mandate: null, day, debit, inForce: true }
  }
  const mandate = input.mandateDocumentId
    ? await paperScan(db, sub, input.mandateDocumentId, PAPER_MANDATE)
    : null
  if (input.mandateDocumentId && !mandate) {
    throw new Refused(invalid({ mandateDocumentId: 'unknown' }))
  }
  if (mandate && !debit) throw new Refused(invalid({ mandateDocumentId: 'not_direct_debit' }))
  if (mandate && input.transfer) throw new Refused(invalid({ transfer: 'with_mandate' }))
  if (debit && !mandate && !input.transfer) {
    throw new Refused(invalid({ mandateDocumentId: 'required' }))
  }
  return { form, mandate, day, debit, inForce: false }
}

async function lock(tx: Tx, id: string): Promise<Subscription> {
  const [row] = await tx
    .select()
    .from(t.subscription)
    .where(eq(t.subscription.id, id))
    .for('update')
  if (!row) throw new Refused(notFound())
  return row
}

// ---------------------------------------------------------------------------------------------
// Gates (7.4, rule 4)

export async function gatePassed(tx: Tx, sub: Subscription, gate: Gate): Promise<boolean> {
  switch (gate) {
    case 'signature': {
      if (sub.channel !== 'institutional') {
        // The latest signature covers the order as it stands: a paper form filed by the middle
        // office, or the holder's confirmation of this very order. A correction after it clears
        // `signedAt` and asks for a new one.
        if (!sub.signedAt) return false
        const [row] = await tx
          .select({ method: t.signature.method, fingerprint: t.signature.documentFingerprint })
          .from(t.signature)
          .where(
            and(
              eq(t.signature.subscriptionId, sub.id),
              eq(t.signature.subject, 'subscription_form'),
            ),
          )
          .orderBy(desc(t.signature.signedAt))
          .limit(1)
        return Boolean(
          row && (row.method === 'offline_paper' || row.fingerprint === orderFingerprint(sub)),
        )
      }
      // The entity's signature rule (INV-64, INV-68), as the commitment's count reads it.
      const { needed, counting } = await signingRule(tx, sub)
      const signed = await tx
        .selectDistinct({ userId: t.signature.signatoryUserId })
        .from(t.signature)
        .where(
          and(eq(t.signature.subscriptionId, sub.id), eq(t.signature.subject, 'subscription_form')),
        )
      if (signed.some((s) => s.userId === null)) return true
      const valid = signed.filter((s) => s.userId && counting.includes(s.userId)).length
      // Two jointly stays closed until two of the counted signatories have signed, even when
      // only one holds the role today.
      return valid >= needed
    }
    case 'investor_file': {
      if (!sub.holderId) return false
      const [file] = await tx
        .select()
        .from(t.investorFile)
        .where(and(eq(t.investorFile.holderId, sub.holderId), eq(t.investorFile.isCurrent, 'yes')))
      // Screening is part of this gate (8.1): a possible match still to decide holds it, even on
      // an approved file (the run of a new subscription, 8.2).
      // A screening that could not run holds it too, until one runs (`screen`).
      return (
        fileApproved(file) &&
        !(await hitsPending(tx, (file as InvestorFileRow).id)) &&
        !(await screeningOwed(tx, file as InvestorFileRow))
      )
    }
    case 'matched_funds': {
      // An order is paid by the sum of its payments (foundations 9): every transfer received is
      // matched or sent back, and what they bring, less what was refunded, is what the order
      // asks as it stands, its entry fee included. Less, more, or money still to check does not
      // pass, by any way to `funded` or to its units.
      const rows = await tx.select().from(t.payment).where(eq(t.payment.subscriptionId, sub.id))
      return fundsFrom(sub, rows).settled
    }
  }
}

type InvestorFileRow = typeof t.investorFile.$inferSelect

/** Whether a possible match of the file's screening runs waits for compliance's decision. */
export async function hitsPending(tx: Tx, fileId: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: t.screeningHit.id })
    .from(t.screeningHit)
    .innerJoin(t.screeningRun, eq(t.screeningRun.id, t.screeningHit.runId))
    .where(and(eq(t.screeningRun.investorFileId, fileId), eq(t.screeningHit.decision, 'pending')))
    .limit(1)
  return Boolean(row)
}

/** Approved by compliance, and by a second compliance user when vigilance is enhanced (8.1). */
export const fileApproved = (file: typeof t.investorFile.$inferSelect | undefined) =>
  Boolean(
    file &&
      ['approved', 'update_due'].includes(file.status) &&
      file.approvedBy &&
      (file.vigilanceLevel !== 'enhanced' || file.secondLookBy),
  )

export async function firstClosedGate(tx: Tx, sub: Subscription, to: Status): Promise<Gate | null> {
  for (const gate of gatesFor(sub.channel, to)) {
    if (!(await gatePassed(tx, sub, gate))) return gate
  }
  return null
}

// ---------------------------------------------------------------------------------------------
// Moving a subscription: the one function that changes a status, with its notifications (7.3).

const OWNER_NOTICE: Partial<Record<Status, NoticeCode>> = {
  awaiting_investor: 'N1',
  awaiting_signature: 'N5',
  info_requested: 'N2',
  compliance_approved: 'N14',
}
const PROGRESS_NOTICE: Partial<Record<Status, NoticeCode>> = {
  approved: 'N6',
  funded: 'N7',
  units_issued: 'N9',
  rejected: 'N13',
  cancelled: 'N13',
  signed: 'N14',
  commitment_confirmed: 'N14',
}
/** The notices the adviser also receives (12.1: "investor, adviser"). */
const ADVISER_TOO: readonly NoticeCode[] = ['N6', 'N7', 'N9', 'N13']

const TASK_KIND: Partial<Record<Status, string>> = {
  under_review: 'check_subscription',
  approved: 'await_funds',
  funded: 'centralise',
  initiated: 'invite',
  signed: 'accept_commitment',
}

export async function move(
  tx: Tx,
  w: Writer,
  sub: Subscription,
  to: Status,
  how: {
    action: string
    reason?: string | null
    ownerUserId?: string | null
    /** A takeover's party the order waits on, in place of its status's (BO-21). */
    owner?: OwnerRole
    set?: Partial<typeof t.subscription.$inferInsert>
    staffOnly?: boolean
    /** What the line says beside the status: the method a signature leaves on the order. */
    said?: Record<string, unknown>
  },
): Promise<Subscription> {
  // The requests about a paper form waiting end with it (D3 v112 BO-21-papier-demande-close):
  // the signature recorded, or the order moved otherwise.
  if (to !== sub.status) {
    await endPaperRequests(
      tx,
      w,
      sub,
      how.action === 'signed_offline' ? 'signature_recorded' : 'order_moved',
      to,
    )
  }
  const owner: OwnerRole = how.owner ?? OWNER[to]
  // The middle office checks the order as signed (8.1): an order that goes back before its
  // signature is checked again once signed again.
  const at = rank(sub.channel, to)
  const beforeSignature =
    sub.channel !== 'institutional' && at >= 0 && at < rank(sub.channel, 'under_review')
  const [after] = await tx
    .update(t.subscription)
    .set({
      ...(beforeSignature ? { middleOfficeCheckedAt: null, middleOfficeCheckedBy: null } : {}),
      ...how.set,
      status: to,
      ownerRole: owner,
      ownerUserId: how.ownerUserId ?? null,
      statusChangedAt: w.now,
    })
    .where(eq(t.subscription.id, sub.id))
    .returning()
  if (!after) throw new Refused(notFound())
  await record(tx, w, {
    subjectType: 'subscription',
    subjectId: sub.id,
    holderId: after.holderId,
    action: `subscription.${how.action}`,
    before: { status: sub.status, ownerRole: sub.ownerRole },
    after: { status: to, ownerRole: owner, ...how.said },
    reason: how.reason ?? null,
    staffOnly: how.staffOnly,
  })
  if (to === sub.status && owner === sub.ownerRole && after.ownerUserId === sub.ownerUserId) {
    return after
  }
  // Compliance's decision on a debit above the threshold does not follow the order's owner: its
  // task stays open while the order moves, and an exception still asked ends once it is funded.
  await closeTasks(tx, w, {
    subscriptionId: sub.id,
    keep: [DEBIT_EXCEPTION_TASK, ATTACH_EMAILED_TASK],
  })
  if (to === 'funded' && (await openDebitException(tx, sub.id))?.decision === null) {
    await endDebitException(tx, w, after, 'order_funded')
  }
  const staffRole = STAFF_OWNERS[owner]
  if (staffRole) {
    await openTask(tx, w, {
      kind: TASK_KIND[to] ?? `subscription.${to}`,
      role: staffRole,
      subscriptionId: sub.id,
    })
  }
  // Under review waits on two parties: the middle office (the order) and compliance (the file).
  if (to === 'under_review' && !(await gatePassed(tx, after, 'investor_file'))) {
    const [file] = after.holderId
      ? await tx
          .select({ id: t.investorFile.id })
          .from(t.investorFile)
          .where(
            and(eq(t.investorFile.holderId, after.holderId), eq(t.investorFile.isCurrent, 'yes')),
          )
      : []
    await openTask(tx, w, {
      kind: 'review_file',
      role: 'compliance',
      subscriptionId: sub.id,
      investorFileId: file?.id ?? null,
    })
  }
  // A person named is the one told (a takeover's, an item's addressee); else the party's users.
  const owners = after.ownerUserId ? [after.ownerUserId] : await ownerUsers(tx, after, owner)
  const path = `/subscriptions/${sub.id}`
  const subject = { subjectType: 'subscription', subjectId: sub.id, target: path }
  if (owners.length > 0) {
    // A party named in place of the status's is told an action waits, not the status's notice.
    const code = how.owner ? 'OWNER' : (OWNER_NOTICE[to] ?? 'OWNER')
    await notify(tx, w, owners, { ...subject, code })
  }
  if (to !== sub.status) {
    const progress = PROGRESS_NOTICE[to] ?? 'PROGRESS'
    const investors = (await clientUsers(tx, after)).filter((u) => !owners.includes(u))
    const advisers = ADVISER_TOO.includes(progress)
      ? (await adviserUsers(tx, after)).filter((u) => !owners.includes(u))
      : []
    // N14 sends E5 when an item is assigned, E6 when the order moves forward (12.1).
    await notify(tx, w, [...investors, ...advisers], {
      ...subject,
      code: progress,
      ...(progress === 'N14' ? { email: 'E6' as const } : {}),
    })
  }
  // `signed` waits on the middle office and sales (7.2): the group's sales owner is told too.
  if (to === 'signed' && after.clientGroupId) {
    const [group] = await tx
      .select({ ownerUserId: t.organisation.ownerUserId })
      .from(t.organisation)
      .where(eq(t.organisation.id, after.clientGroupId))
    if (group?.ownerUserId) {
      await notify(tx, w, [group.ownerUserId], { ...subject, code: 'OWNER' })
    }
  }
  if (to === 'approved') await expectPayment(tx, w, after)
  return after
}

/**
 * Foundations 9: at `approved`, the payment expected, with its own reference: what the order
 * asks, less the money it already holds. An order approved again after a step back (7.4, rule
 * 2) keeps the payments it has. One still expected follows the order as approved now; one
 * still to check gets back its tasks, which the step back closed; those matched stay matched.
 * A debit still expected is planned anew, two business days after this approval.
 * An order that now asks more expects the difference; one that asks less holds a surplus, the
 * middle office's to refund.
 */
async function expectPayment(tx: Tx, w: Writer, sub: Subscription): Promise<void> {
  if (!sub.amount) throw new Refused(invalid({ amount: 'required' }))
  const rows = await paymentsOf(tx, sub.id)
  for (const p of rows) {
    if (p.direction === 'incoming' && p.status === 'mismatch') await openMismatchTasks(tx, w, p)
  }
  await expectRemainder(tx, w, sub, { approved: true })
  if (fundsFrom(sub, rows).surplus > 0) await openSurplusTask(tx, w, sub.id)
}

/**
 * Approves an order under review once both gates of 8.1 are passed; nothing otherwise. An order
 * approved again whose money is already matched does not wait for a match that will not come:
 * it moves on to `funded` when what it holds is exactly what it asks now. Holding less, it
 * waits at `approved` for the difference; holding more, for the refund of the surplus. Only an
 * approval does this: an order the middle office takes back to `approved` stays there.
 */
export async function approveIfReady(tx: Tx, w: Writer, sub: Subscription): Promise<Subscription> {
  if (sub.status !== 'under_review' || !sub.middleOfficeCheckedAt) return sub
  if (!(await gatePassed(tx, sub, 'investor_file'))) return sub
  if (!(await gatePassed(tx, sub, 'signature'))) return sub
  // BO-21: the check covers the lines as the middle office saw them. Changed since (an account,
  // an amount), the check is to do again, and the order waits for it.
  const open = await openLines(tx, w.rights, sub, w.now)
  if (open.length > 0) {
    const [reopened] = await tx
      .update(t.subscription)
      .set({ middleOfficeCheckedAt: null, middleOfficeCheckedBy: null })
      .where(eq(t.subscription.id, sub.id))
      .returning()
    await record(tx, w, {
      subjectType: 'subscription',
      subjectId: sub.id,
      holderId: sub.holderId,
      action: 'subscription.check_reopened',
      after: { lines: open, checkedBy: sub.middleOfficeCheckedBy },
      staffOnly: true,
    })
    return reopened as Subscription
  }
  const approved = await move(tx, w, sub, 'approved', { action: 'approved' })
  // The hard gates of `funded`: the two read just above, and the match itself.
  if (await gatePassed(tx, approved, 'matched_funds')) {
    return move(tx, w, approved, 'funded', { action: 'funded' })
  }
  return approved
}

// ---------------------------------------------------------------------------------------------
// Opening and filling

/** Why a class cannot be started for a holder, as `createDraft` refuses it (`shareClassId`). */
export type StartRefusal =
  | 'not_open'
  | 'not_eligible'
  | 'channel_closed'
  | 'adviser_only'
  | 'not_in_agreement'
  | NonNullable<ReturnType<typeof refusal>>

/**
 * Whether the session may start an order on this class for this holder now, the one check
 * `createDraft` applies and `startOptions` reads, so that a screen greys a class `core` would
 * refuse, with its reason, before the click (#897). The holder's file is checked apart.
 */
export async function startCheck(
  tx: Tx | Database,
  rights: Rights,
  now: Date,
  holder: typeof t.holder.$inferSelect,
  cls: typeof t.shareClass.$inferSelect,
): Promise<
  | {
      ok: true
      fund: typeof t.fund.$inferSelect
      channel: 'advised' | 'direct'
      asRead: typeof t.holder.$inferSelect & { regulatedStatus: string | null }
    }
  | { ok: false; refused: StartRefusal }
> {
  const [fund] = await tx.select().from(t.fund).where(eq(t.fund.id, cls.fundId))
  if (!fund?.openForSubscription) return { ok: false, refused: 'not_open' }
  // A draft class of BO-61 is seen in no portal until published.
  if (cls.status !== 'published') return { ok: false, refused: 'not_open' }
  // The class's subscribers as its rules define them (#615, #617): one the platform takes no
  // order on, the holder's kind, a class for professional clients only. Then the journey's
  // offer: an adviser's or a direct order takes a class open to a natural person; a class open
  // to entities only (an FPS's or a RAIF's commitment) is an LP team's, started by BO-23.
  const [org] = holder.organisationId
    ? await tx
        .select({ regulatedStatus: t.organisation.regulatedStatus })
        .from(t.organisation)
        .where(eq(t.organisation.id, holder.organisationId))
    : []
  const asRead = { ...holder, regulatedStatus: org?.regulatedStatus ?? null }
  const refused = refusal(cls, asRead)
  if (refused) return { ok: false, refused }
  if (!forRetailOrders(cls)) return { ok: false, refused: 'not_eligible' }
  const advised = rights.audience === 'partner' || Boolean(holder.adviserFirmId)
  const channel = advised ? ('advised' as const) : ('direct' as const)
  // BO-61 « Canaux ouverts »: a class closed to a channel takes no order through it.
  if (!cls.channels.includes(channel)) return { ok: false, refused: 'channel_closed' }
  // INV-31 (`FondsConseiller`): a fund subscribed through an adviser only is never started
  // from the investor portal, advised client or not, nor as a direct order by the middle
  // office; the adviser prepares it (issue 238).
  if (fund.adviserOnly && (rights.audience === 'investor' || channel === 'direct')) {
    return { ok: false, refused: 'adviser_only' }
  }
  // PAR-40, PAR-41 (D2 v137): an advised order, whoever opens it, is only on a class the
  // distribution agreement of the client's own firm covers that day in Paris; another firm's
  // agreement never counts.
  if (
    advised &&
    !(holder.adviserFirmId && (await agreedClasses(tx, [holder.adviserFirmId], now)).has(cls.id))
  ) {
    return { ok: false, refused: 'not_in_agreement' }
  }
  return { ok: true, fund, channel, asRead }
}

export type DraftInput = {
  holderId: string
  shareClassId: string
  amount?: number | null
  entryFeeBp?: number | null
}

/**
 * A retail draft, opened by the investor (direct), by the adviser, or by the middle office for
 * an order that reached it by e-mail or on paper (7.4, rule 1). Sales does not open one (5.2).
 */
export async function createDraft(
  db: Database,
  w: Writer,
  input: DraftInput,
): Promise<Outcome<Subscription>> {
  const decision = await authorize(db, w.rights, 'subscription.create', {
    kind: 'holder',
    id: input.holderId,
  })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  return atomically(db, async (tx) => {
    const [holder] = await tx.select().from(t.holder).where(eq(t.holder.id, input.holderId))
    const [cls] = await tx
      .select()
      .from(t.shareClass)
      .where(eq(t.shareClass.id, input.shareClassId))
    if (!holder) return notFound()
    if (!cls) return invalid({ shareClassId: 'unknown' })
    // A file restricted after escalation blocks new operations (foundations 6.3, 8.4).
    const [file] = await tx
      .select({ id: t.investorFile.id, status: t.investorFile.status })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, holder.id), eq(t.investorFile.isCurrent, 'yes')))
    if (file?.status === 'restricted') return wrongStatus('file_restricted')
    // A file 1vest refused takes no new order either (#1009): said before the click, refused here.
    if (file?.status === 'rejected') return wrongStatus('file_rejected')
    // What the journey will ask (4.3): only what is missing, for a file not yet approved. A
    // file due for update still passes the gate; its items are asked by the update itself.
    if (file && ['draft', 'info_requested'].includes(file.status)) {
      await ensureFileRequirements(tx, w, file.id)
    }
    const start = await startCheck(tx, w.rights, w.now, holder, cls)
    if (!start.ok) return invalid({ shareClassId: start.refused })
    const { fund, channel, asRead } = start
    // INV-52: the entry fee of an advised order is never the client's to set. A fee of 0 %, as
    // the screens show no fee, is no fee: nothing is written.
    const clientOfAdvised = channel === 'advised' && w.rights.audience === 'investor'
    if (clientOfAdvised && (input.entryFeeBp ?? 0) !== 0)
      return invalid({ entryFeeBp: 'set_by_the_adviser' })
    const fields = checkOrder(
      cls,
      await minimumFor(tx, cls, w.now),
      channel,
      { amount: input.amount, entryFeeBp: input.entryFeeBp },
      accessFloor(fund.investorAccess, holder.mifidCategory),
      await heldOf(tx, holder.id, fund.id, cls.id),
      await journeyKindsOf(tx, holder, asRead.regulatedStatus),
    )
    if (fields) return invalid(fields)
    const id = randomUUID()
    const [row] = await tx
      .insert(t.subscription)
      .values({
        id,
        reference: `SOUS-${id.slice(0, 8).toUpperCase()}`,
        holderId: holder.id,
        fundId: cls.fundId,
        shareClassId: cls.id,
        channel,
        amount: input.amount ?? null,
        currency: cls.currency,
        entryFeeBp:
          channel === 'direct'
            ? cls.entryFeeDirectBp
            : clientOfAdvised
              ? null
              : (input.entryFeeBp ?? null),
        status: 'draft',
        ownerRole: 'initiator',
        initiatorUserId: w.rights.userId,
        adviserFirmId: holder.adviserFirmId,
        adviserUserId: w.rights.audience === 'partner' ? w.rights.userId : holder.referentAdviserId,
        createdAt: w.now,
        statusChangedAt: w.now,
      })
      .returning()
    if (!row) throw new Error('not created')
    await record(tx, w, {
      subjectType: 'subscription',
      subjectId: id,
      holderId: holder.id,
      action: 'subscription.created',
      after: { status: 'draft', channel },
    })
    return ok(row)
  })
}

/**
 * BO-23: sales starts an institutional subscription for a client group, before the vehicle is
 * known; the LP contact is invited next (`invite`). A preparer of the group may start one too,
 * on a class (the owner, 7 December 2026: « Souscrire » of an LP opens the institutional
 * journey): it is born `invited`, its preparer already in, so the journey opens at INV-60, and
 * the group's sales owner is told, or every sales user when the group has none.
 */
export async function createInstitutional(
  db: Database,
  w: Writer,
  input: {
    clientGroupId: string
    fundId: string
    amount?: number | null
    shareClassId?: string | null
  },
): Promise<Outcome<Subscription>> {
  const decision = await authorize(db, w.rights, 'subscription.create', {
    kind: 'client_group',
    id: input.clientGroupId,
  })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  const byLp = w.rights.audience === 'investor'
  if (!byLp && w.rights.audience !== 'backoffice') return forbidden()
  if (byLp && !input.shareClassId) return invalid({ shareClassId: 'required' })
  if (input.amount != null && (!Number.isSafeInteger(input.amount) || input.amount <= 0)) {
    return invalid({ amount: 'invalid' })
  }
  return atomically(db, async (tx) => {
    if (byLp) {
      // A second « Souscrire » of the same member on the same class, before the vehicle is
      // chosen, takes him back to the subscription he opened: no second one, no second notice.
      const [open] = await tx
        .select()
        .from(t.subscription)
        .where(
          and(
            eq(t.subscription.clientGroupId, input.clientGroupId),
            eq(t.subscription.shareClassId, input.shareClassId as string),
            eq(t.subscription.initiatorUserId, w.rights.userId),
            eq(t.subscription.status, 'invited'),
            isNull(t.subscription.holderId),
          ),
        )
        .limit(1)
      if (open) return ok(open)
    }
    const opened = await openInstitutional(tx, w, { ...input, byLp })
    if (opened.ok && byLp) await tellSales(tx, w, opened.value)
    return opened
  })
}

/** The group's sales owner, else every sales user, told of a subscription its LP started. */
async function tellSales(tx: Tx, w: Writer, sub: Subscription): Promise<void> {
  // The owner counts only while their account is active; else every sales user is told.
  const [group] = sub.clientGroupId
    ? await tx
        .select({ ownerUserId: t.appUser.id })
        .from(t.organisation)
        .innerJoin(t.appUser, eq(t.appUser.id, t.organisation.ownerUserId))
        .where(and(eq(t.organisation.id, sub.clientGroupId), isNull(t.appUser.disabledAt)))
    : []
  const sales = group
    ? [group.ownerUserId]
    : (
        await tx
          .select({ userId: t.staffRole.userId })
          .from(t.staffRole)
          .where(and(eq(t.staffRole.role, 'sales'), isNull(t.staffRole.revokedAt)))
      ).map((r) => r.userId)
  await notify(tx, w, sales, {
    subjectType: 'subscription',
    subjectId: sub.id,
    target: `/subscriptions/${sub.id}`,
    code: 'OWNER',
  })
}

/**
 * BO-23's subscription, inside a write: on a client group, at `initiated`. Salesforce's start
 * (#390) opens it in its own transaction, with the opportunity's class and id.
 */
export async function openInstitutional(
  tx: Tx,
  w: Writer,
  input: {
    clientGroupId: string
    fundId: string
    amount?: number | null
    shareClassId?: string | null
    salesforceId?: string | null
    /** Started by a preparer of the group: born `invited`, at INV-60. */
    byLp?: boolean
  },
): Promise<Outcome<Subscription>> {
  const [group] = await tx
    .select({ kind: t.organisation.kind })
    .from(t.organisation)
    .where(eq(t.organisation.id, input.clientGroupId))
  if (group?.kind !== 'client_group') return notFound()
  const [fund] = await tx.select().from(t.fund).where(eq(t.fund.id, input.fundId))
  if (!fund?.openForSubscription) return invalid({ fundId: 'not_open' })
  // INV-31 (`FondsConseiller`): a fund subscribed through an adviser only is never started from
  // the investor portal, an LP's journey included (issue 238).
  if (input.byLp && fund.adviserOnly) return invalid({ fundId: 'adviser_only' })
  // A draft class of BO-61 takes no order until published.
  const classes = await tx
    .select()
    .from(t.shareClass)
    .where(and(eq(t.shareClass.fundId, fund.id), eq(t.shareClass.status, 'published')))
  // #615 (product owner, 2 December 2026): every published class one of the group's entities may
  // take, not a channel of its own. The holder is chosen later (`selectVehicle`), which checks it.
  const entities = await entitiesOf(tx, [input.clientGroupId])
  if (!classes.some((c) => anEntityTakes(c, entities))) {
    return invalid({ fundId: 'not_institutional' })
  }
  if (input.shareClassId) {
    const chosen = classes.find((c) => c.id === input.shareClassId)
    if (chosen && !onThePlatform(chosen)) return invalid({ shareClassId: 'not_on_the_platform' })
    if (!chosen || !anEntityTakes(chosen, entities))
      return invalid({ shareClassId: 'not_eligible' })
  }
  const id = randomUUID()
  const [row] = await tx
    .insert(t.subscription)
    .values({
      id,
      reference: `SOUS-${id.slice(0, 8).toUpperCase()}`,
      clientGroupId: input.clientGroupId,
      fundId: fund.id,
      channel: 'institutional',
      amount: input.amount ?? null,
      shareClassId: input.shareClassId ?? null,
      currency:
        classes.find((c) => c.id === input.shareClassId)?.currency ?? classes[0]?.currency ?? 'EUR',
      salesforceId: input.salesforceId ?? null,
      status: input.byLp ? 'invited' : 'initiated',
      ownerRole: input.byLp ? OWNER.invited : OWNER.initiated,
      initiatorUserId: w.rights.userId,
      createdAt: w.now,
      statusChangedAt: w.now,
    })
    .returning()
  if (!row) throw new Error('not created')
  await record(tx, w, {
    subjectType: 'subscription',
    subjectId: id,
    action: 'subscription.created',
    after: input.byLp
      ? { status: 'invited', channel: 'institutional', startedBy: 'lp' }
      : { status: 'initiated', channel: 'institutional' },
  })
  return ok(row)
}

/** The least an order subscribes from its fund's access and its holder's MiFID category (#615). */
async function floorOf(tx: Tx, sub: { fundId: string; holderId: string | null }) {
  if (!sub.holderId) return 0
  const [row] = await tx
    .select({ access: t.fund.investorAccess, mifid: t.holder.mifidCategory })
    .from(t.fund)
    .innerJoin(t.holder, eq(t.holder.id, sub.holderId))
    .where(eq(t.fund.id, sub.fundId))
  return row ? accessFloor(row.access, row.mifid) : 0
}

/** The order's rules of INV-52: the minimum, and the entry fee within the class's cap. */
function checkOrder(
  /** The class, its minimum in minor units as `minimumFor` reads it (null: unknown, #617). */
  cls: typeof t.shareClass.$inferSelect,
  minimum: number | null,
  channel: 'direct' | 'advised' | 'institutional',
  order: { amount?: number | null; entryFeeBp?: number | null },
  /** The least the fund's access asks of this holder (`accessFloor`, #615). */
  floor: number,
  /** What the holder holds already, for the minimum's basis and the floor (#616). */
  held: Held,
  /** The holder's kinds (`kindsOf`), for a class whose rules waive conditions for one (#654). */
  kinds: readonly string[],
): Record<string, string> | null {
  const fields: Record<string, string> = {}
  if (order.amount != null) {
    if (!Number.isSafeInteger(order.amount) || order.amount <= 0) fields.amount = 'invalid'
    else if (minimum === null) fields.amount = 'minimum_unknown'
    else {
      const short = amountRefusal(
        order.amount,
        { ...cls, minimumAmount: minimum },
        floor,
        held,
        kinds,
      )
      if (short) fields.amount = short
    }
  }
  if (order.entryFeeBp != null) {
    if (channel !== 'advised') fields.entryFeeBp = 'set_by_the_house'
    else if (!Number.isInteger(order.entryFeeBp) || order.entryFeeBp < 0)
      fields.entryFeeBp = 'invalid'
    else if (cls.entryFeeCapBp != null && order.entryFeeBp > cls.entryFeeCapBp)
      fields.entryFeeBp = 'above_cap'
    else {
      // VFC 3 E (#654): « sans distributeur ou via un réseau de distributeurs ne facturant pas de
      // frais de commercialisation ».
      const fee = distributionFeeRefusal(cls, kinds, order.entryFeeBp)
      if (fee) fields.entryFeeBp = fee
    }
  }
  return Object.keys(fields).length > 0 ? fields : null
}

export type FillInput = {
  amount?: number | null
  entryFeeBp?: number | null
  holdingForm?: 'pure_registered' | 'administered_registered'
  /** Answers of the journey (payment method, origin of funds, …); never the declarations. */
  answers?: Record<string, unknown>
  /** Required for a correction after the signature, which asks the holder to sign again. */
  reason?: string | null
  /**
   * #239, D2 PAR-33-remplir: the origin of the evidence the adviser dropped and had read, given
   * at « Enregistrer »: its source and the day it arrived.
   */
  evidence?: Record<string, unknown>
}

const FILLABLE: readonly Status[] = ['draft', 'awaiting_investor', 'awaiting_adviser']

/**
 * The holder's own answers of the journey (INV-52, INV-53): the tax regime, the source of the
 * funds and whether they were solicited. The signatory still gives them at the signature, with
 * the payment method the adviser prepared (INV-52, rule 5; PAR-31, rule 5), when the order
 * waits there (the session's reading of the investor portal's proposal, #137).
 */
export const HOLDER_ANSWERS = [
  'taxRegime',
  'sourceOfFunds',
  'sourceOfFundsDetail',
  'solicited',
] as const
const AT_SIGNATURE: readonly string[] = [...HOLDER_ANSWERS, 'paymentMethod']
/**
 * The group of declarations each answer changes the text of (INV-53): a changed answer makes
 * the group to accept again, since an acceptance holds the text as it was shown.
 */
export const GROUP_OF: Record<(typeof HOLDER_ANSWERS)[number], DeclarationGroup> = {
  taxRegime: 'tax',
  sourceOfFunds: 'source_of_funds',
  sourceOfFundsDetail: 'source_of_funds',
  solicited: 'advice',
}
/** The sources of funds the declarations offer (INV-53, group 5). */
export const SOURCES_OF_FUNDS = [
  'professional_income',
  'savings',
  'inheritance_or_gift',
  'business_sale',
  'property_sale',
  'financial_gains',
  'other',
] as const
const DETAIL_MAX = 2000

/** The holder's answers as they may be written, whoever writes them: the fields refused, or null. */
function holderAnswerFields(answers: Record<string, unknown>): Record<string, string> | null {
  const fields: Record<string, string> = {}
  if ('taxRegime' in answers && answers.taxRegime !== 'yes' && answers.taxRegime !== 'no')
    fields.taxRegime = 'invalid'
  if ('sourceOfFunds' in answers) {
    const v = answers.sourceOfFunds
    const known = (x: unknown) => (SOURCES_OF_FUNDS as readonly unknown[]).includes(x)
    if (!Array.isArray(v) || !v.every(known) || new Set(v).size !== v.length)
      fields.sourceOfFunds = 'invalid'
  }
  if ('sourceOfFundsDetail' in answers) {
    const v = answers.sourceOfFundsDetail
    if (typeof v !== 'string' || v.length > DETAIL_MAX) fields.sourceOfFundsDetail = 'invalid'
  }
  if ('solicited' in answers && typeof answers.solicited !== 'boolean') fields.solicited = 'invalid'
  return Object.keys(fields).length > 0 ? fields : null
}

/** A filling of what the signatory may still answer at the signature, nothing of the order. */
const signatoryAnswersOnly = (input: FillInput) =>
  input.amount === undefined &&
  input.entryFeeBp === undefined &&
  input.holdingForm === undefined &&
  input.answers !== undefined &&
  Object.keys(input.answers).length > 0 &&
  Object.keys(input.answers).every((k) => AT_SIGNATURE.includes(k))

/** The accepted groups whose text a change of the holder's answers makes stale. */
function staleGroups(sub: Subscription, answers: Record<string, unknown>): Set<DeclarationGroup> {
  const before = sub.answers as Record<string, unknown>
  const out = new Set<DeclarationGroup>()
  for (const key of HOLDER_ANSWERS) {
    if (key in answers && JSON.stringify(answers[key]) !== JSON.stringify(before[key] ?? null))
      out.add(GROUP_OF[key])
  }
  return out
}

/**
 * Fills the order. The investor and the adviser fill until the order goes to signature; the
 * middle office fills or corrects any field before approval, with the source (7.4, rule 1).
 * A field entered by someone other than the holder is traced as on behalf.
 */
export async function fill(
  db: Database,
  w: Writer,
  id: string,
  input: FillInput,
): Promise<Outcome<Subscription>> {
  const refusal = await allowed(db, w, 'subscription.fill', id)
  if (refusal) return refusal
  // The signatory: the holder's own session, never on behalf (7.4, rule 5). The investor
  // audience never writes on behalf (`api/domain.ts`); the test of it stays as a guard.
  const signatory =
    w.rights.audience === 'investor' &&
    !w.onBehalfOfHolderId &&
    (await allowed(db, w, 'subscription.sign', id)) === null
  // The tax option is the holder's own choice, at every status (INV-52, `order.tax_option`;
  // PAR-31, rule 2): never the adviser's, nor a member who may not sign. The middle office
  // records it from a paper form the holder filled (7.4, rules 1 and 3).
  const notTheHolders =
    w.rights.audience === 'partner' || (w.rights.audience === 'investor' && !signatory)
  if (input.answers && 'taxRegime' in input.answers && notTheHolders)
    return invalid({ taxRegime: 'holder_only' })
  // « À discuter avec le client » is the adviser's flag (PAR-31 step 2), read by the client on
  // INV-52 and never written by her (#1243): a yes or a no, from the partner or the middle office.
  if (input.answers && 'taxToDiscuss' in input.answers) {
    if (w.rights.audience === 'investor') return invalid({ taxToDiscuss: 'adviser_only' })
    if (typeof input.answers.taxToDiscuss !== 'boolean') return invalid({ taxToDiscuss: 'invalid' })
  }
  // At the signature the signatory still answers, as they sign.
  const atSignature = signatory && signatoryAnswersOnly(input)
  return atomically(db, async (tx) => {
    const sub = await lock(tx, id)
    const until = w.rights.audience === 'backoffice' ? rank(sub.channel, 'approved') : -1
    const fillable =
      FILLABLE.includes(sub.status) ||
      (until >= 0 && rank(sub.channel, sub.status) >= 0 && rank(sub.channel, sub.status) < until) ||
      (atSignature && sub.status === 'awaiting_signature')
    if (!fillable) return wrongStatus(sub.status)
    // #243, D1 6.94: the paper form waits for the middle office; the client changes nothing
    // online, so that it records the order the form was read against.
    const waiting = await paperWaiting(tx, sub)
    if (w.rights.audience === 'investor' && waiting) return gateClosed('paper_waiting')
    // A United States person, or an account outside the EEA: no other amount is taken online.
    if (input.amount !== undefined && input.amount !== sub.amount) {
      const held = await holderCaseRefusal(tx, w.rights.audience, sub, w.now)
      if (held) return held
    }
    if (input.answers && 'declarations' in input.answers)
      return invalid({ answers: 'declarations_are_accepted_by_the_holder' })
    const answerFields = input.answers ? holderAnswerFields(input.answers) : null
    if (answerFields) return invalid(answerFields)
    const origin = input.evidence ? await evidenceOrigin(tx, w, sub, input.evidence) : null
    if (origin && 'ok' in origin) return origin
    const evidence = origin
    const asksMethod = input.answers !== undefined && 'paymentMethod' in input.answers
    if (asksMethod && chosenMethod({ answers: input.answers ?? {} }) === null)
      return invalid({ paymentMethod: 'unknown' })
    // INV-52: the client of an advised order reads the entry fee (`order.entry_fee_rate`, « Read
    // only for the investor ») and the amount; a change is the adviser's or the middle office's,
    // asked by « Demander une modification ». An advised client who opens the order alone enters
    // its amount while it is their draft (INV-52, section 4), which only they fill (7.1); once
    // handed to the adviser, it is the adviser's.
    if (sub.channel === 'advised' && w.rights.audience === 'investor') {
      const fields: Record<string, string> = {}
      // No fee set reads as 0 %, as the screens show it: sending that back changes nothing.
      if (input.entryFeeBp !== undefined && (input.entryFeeBp ?? 0) !== (sub.entryFeeBp ?? 0))
        fields.entryFeeBp = 'set_by_the_adviser'
      if (input.amount !== undefined && input.amount !== sub.amount && sub.status !== 'draft')
        fields.amount = 'set_by_the_adviser'
      if (Object.keys(fields).length > 0) return invalid(fields)
    }
    const [current] = sub.shareClassId
      ? await tx.select().from(t.shareClass).where(eq(t.shareClass.id, sub.shareClassId))
      : []
    if (current) {
      // BO-61: a change of the class applies to the orders opened after it; this one is held to
      // what its class offered when it was opened.
      const cls = await classAt(tx, current, sub.createdAt)
      const fields = checkOrder(
        cls,
        await minimumFor(tx, cls, w.now),
        sub.channel,
        input,
        await floorOf(tx, sub),
        await heldOf(tx, sub.holderId, sub.fundId, cls.id, sub.id),
        await holderKindsOf(tx, sub.holderId),
      )
      if (fields) return invalid(fields)
      // BO-61 « Moyens de paiement »: a method the class does not offer is not chosen.
      const asked = asksMethod ? chosenMethod({ answers: input.answers ?? {} }) : null
      if (asked && !cls.paymentMethods.includes(asked))
        return invalid({ paymentMethod: 'not_offered' })
    }
    const set: Partial<typeof t.subscription.$inferInsert> = {}
    if (input.amount !== undefined) set.amount = input.amount
    // The fee the client of an advised order sends back is not written: past the guard it is the
    // order's own, and a fee of 0 % for no fee stays no fee, so the signature still covers the
    // order (7.4, rule 4).
    const sentBack = sub.channel === 'advised' && w.rights.audience === 'investor'
    if (input.entryFeeBp !== undefined && !sentBack) set.entryFeeBp = input.entryFeeBp
    if (input.holdingForm) set.holdingForm = input.holdingForm
    if (input.answers) {
      set.answers = { ...sub.answers, ...input.answers }
      const stale = staleGroups(sub, input.answers)
      // A group the client accepted is theirs (INV-53): the adviser no longer changes its answers
      // for them (#183, PAR-33), which would drop the acceptance unseen.
      if (
        w.rights.audience === 'partner' &&
        sub.declarationsAccepted.some((d) => stale.has(d.key as DeclarationGroup))
      )
        return gateClosed('group_accepted')
      if (sub.declarationsAccepted.some((d) => stale.has(d.key as DeclarationGroup)))
        set.declarationsAccepted = sub.declarationsAccepted.filter(
          (d) => !stale.has(d.key as DeclarationGroup),
        )
    }
    // Foundations 9 (the owner, 2026-11-28): once the form is signed, or a mandate is in force,
    // the method is no longer an answer. It changes by « Régler par virement » and « Régler par
    // prélèvement » only, so that a debit never comes without its mandate signed, nor leaves
    // by someone who may not sign.
    const mandate = await mandateInForce(tx, sub.id)
    const settled = methodSettled(sub, mandate)
    if (
      asksMethod &&
      settled &&
      chosenMethod({ answers: input.answers ?? {} }) !== chosenMethod(sub)
    )
      return invalid({ paymentMethod: 'by_its_action' })
    // Above the threshold, and for an institutional subscription, the transfer is the only
    // method. A debit asked there is refused; a debit chosen before the order's total passed
    // the threshold becomes a transfer with the change that passes it. An order whose method
    // is settled keeps its debit while its total does not change: a later change of the
    // threshold never changes an order already signed.
    const next = { ...sub, ...set } as Subscription
    const keepsDebit =
      settled && chosenMethod(sub) === 'direct_debit' && askedAmount(next) === askedAmount(sub)
    if (
      chosenMethod(next) === 'direct_debit' &&
      !keepsDebit &&
      !debitAllowed(next, await debitLimit(tx, sub))
    ) {
      if (input.answers?.paymentMethod === 'direct_debit')
        return invalid({ paymentMethod: 'transfer_only' })
      // A filling never leaves a debit already collected (#82): the amount stays as it is.
      if (settled && (await debitCollected(tx, sub.id)))
        return invalid({ amount: 'debit_collected' })
      set.answers = { ...next.answers, paymentMethod: 'transfer' }
    }
    // The signature covers what was signed (7.4, rule 4): a correction of the order after it
    // sends the order back to the holder's signature, with the middle office's reason.
    const signed = sub.signedAt !== null && !FILLABLE.includes(sub.status)
    const reason = input.reason?.trim() || null
    if (signed && !reason) return invalid({ reason: 'required' })
    // An order sent back to be filled again (7.4, rule 2) and changed: what was signed, on
    // paper or online, is no longer this order, and the signature is asked again. The method
    // is no part of it.
    // A settled order whose total passes the threshold leaves the debit by this filling: its
    // mandate ends, with the line that says why.
    const leavesDebit =
      settled &&
      chosenMethod(sub) === 'direct_debit' &&
      chosenMethod({ ...sub, ...set } as Subscription) !== 'direct_debit'
    const resign =
      sub.signedAt !== null &&
      !signed &&
      orderFingerprint({ ...sub, ...set } as Subscription) !== orderFingerprint(sub)
    // Nothing changed (the client sent back what the order holds): nothing to write or trace.
    if (Object.keys(set).length === 0 && !evidence) return ok(sub)
    // An origin given alone changes nothing of the order.
    const [after] =
      Object.keys(set).length === 0
        ? [sub]
        : await tx
            .update(t.subscription)
            .set(resign ? { ...set, signedAt: null } : set)
            .where(eq(t.subscription.id, id))
            .returning()
    // #239: what the adviser kept of the reading of the evidence, each answer read or corrected;
    // all kept as read, an accepted proposal (foundations 11.1, point 3).
    const kept =
      w.rights.audience === 'partner' && input.answers
        ? await keptOfReading(tx, sub, input.answers, evidence?.documentId ?? null)
        : null
    // The proposal is accepted only by a filling of the answers read, all as read: anything the
    // adviser typed beside them is theirs, and the line too.
    const onlyRead =
      Object.keys(set).every((k) => k === 'answers') &&
      Object.keys(input.answers ?? {}).every((k) => kept?.fields[k] !== undefined)
    await record(tx, kept?.accepted && onlyRead ? { ...w, source: 'ai_proposal_accepted' } : w, {
      subjectType: 'subscription',
      subjectId: id,
      holderId: sub.holderId,
      action: 'subscription.filled',
      before: pick(sub, Object.keys(set)),
      after: {
        ...pick(after as Subscription, Object.keys(set)),
        ...(kept
          ? { reading: { documentId: kept.documentId, kind: kept.kind, fields: kept.fields } }
          : {}),
        ...(evidence ? { evidence } : {}),
      },
      reason,
    })
    if (evidence) {
      // The evidence dropped in the app now has the origin the adviser gave it (7.4, rule 1).
      await tx
        .update(t.document)
        .set({ source: evidence.source })
        .where(eq(t.document.id, evidence.documentId))
      await record(tx, w, {
        subjectType: 'document',
        subjectId: evidence.documentId,
        holderId: sub.holderId,
        action: 'document.origin_given',
        before: { source: 'in_app' },
        after: { source: evidence.source, receivedAt: evidence.receivedAt },
      })
    }
    if (leavesDebit) {
      await record(tx, w, {
        subjectType: 'subscription',
        subjectId: id,
        holderId: sub.holderId,
        action: 'subscription.payment_method_changed',
        before: { paymentMethod: 'direct_debit' },
        after: { paymentMethod: 'transfer', cause: 'threshold' },
      })
      await endMandate(tx, w, sub, 'threshold')
    }
    // A debit above the threshold names a total: one above it is no longer what was approved.
    const exception = await openDebitException(tx, id)
    if (exception && askedAmount(after as Subscription) > exception.total) {
      await endDebitException(tx, w, after as Subscription, 'total_raised')
    }
    if (resign) {
      await record(tx, w, {
        subjectType: 'subscription',
        subjectId: id,
        holderId: sub.holderId,
        action: 'subscription.signature_invalidated',
        before: { status: sub.status },
        after: { status: sub.status },
      })
    }
    // #243: the middle office corrected the order the paper form was read against; the form is
    // no longer this order, and its task waits on nothing.
    if (waiting && !(await paperWaiting(tx, after as Subscription))) {
      await record(tx, w, {
        subjectType: 'subscription',
        subjectId: id,
        holderId: sub.holderId,
        action: PAPER_VOIDED,
        after: { formDocumentId: waiting.formDocumentId, cause: 'order_changed' },
      })
      await closeTasks(tx, w, { subscriptionId: id, kind: RECORD_PAPER_TASK })
      await endPaperRequests(tx, w, after as Subscription, 'filing_voided')
    }
    if (signed && orderFingerprint(after as Subscription) !== orderFingerprint(sub)) {
      const back = await move(tx, w, after as Subscription, 'awaiting_signature', {
        action: 'signature_invalidated',
        reason,
        set: { signedAt: null, middleOfficeCheckedAt: null, middleOfficeCheckedBy: null },
      })
      return ok(back)
    }
    // A draft is its initiator's alone (7.1): the investor is told of a change made for it
    // once the order is one it reads.
    if (w.rights.audience !== 'investor' && sub.status !== 'draft') {
      await notify(tx, w, await clientUsers(tx, sub), {
        code: 'N16',
        subjectType: 'subscription',
        subjectId: id,
        target: `/subscriptions/${id}`,
      })
    }
    return ok(after as Subscription)
  })
}

const pick = (row: Record<string, unknown>, keys: string[]) =>
  Object.fromEntries(keys.map((k) => [k, row[k] ?? null]))

/**
 * INV-51: the KID of the class opened before the amount, the declarations and the signature.
 * Recorded for whoever takes part in the order: a reader of the holder leaves no trace on it.
 */
export async function openKid(
  db: Database,
  w: Writer,
  id: string,
  version: string,
): Promise<Outcome<Subscription>> {
  const refusal = await allowed(db, w, 'subscription.fill', id)
  if (refusal) return refusal
  if (w.rights.audience !== 'investor') return forbidden()
  return atomically(db, async (tx) => {
    const sub = await lock(tx, id)
    if (TERMINAL.includes(sub.status)) return wrongStatus(sub.status)
    const [after] = await tx
      .update(t.subscription)
      .set({ kidOpenedAt: w.now, kidOpenedVersion: version })
      .where(eq(t.subscription.id, id))
      .returning()
    await record(tx, w, {
      subjectType: 'subscription',
      subjectId: id,
      holderId: sub.holderId,
      action: 'subscription.kid_opened',
      after: { version },
    })
    return ok(after as Subscription)
  })
}

/**
 * INV-53: the holder ticks each group, with the time and the version of the text. Never on
 * behalf (7.4, rule 5): only an investor session with the right to sign.
 */
export async function acceptDeclarations(
  db: Database,
  w: Writer,
  id: string,
  groups: readonly string[],
): Promise<Outcome<Subscription>> {
  // An LP preparer completes the commitment too (investor PRD 10.1, principle 3): the right to
  // fill serves on an institutional order only, checked once the order is read.
  const signs = await allowed(db, w, 'subscription.sign', id)
  const fills = signs ? await allowed(db, w, 'subscription.fill', id) : null
  if (signs && fills) return signs
  if (w.rights.audience !== 'investor' || w.onBehalfOfHolderId) return forbidden()
  if (groups.length === 0) return invalid({ groups: 'unknown' })
  return atomically(db, async (tx) => {
    const sub = await lock(tx, id)
    const institutional = sub.channel === 'institutional'
    if (signs && !institutional) return signs
    // An institutional order's are INV-67's six groups, a retail order's INV-53's.
    const known: readonly string[] = institutional
      ? INSTITUTIONAL_DECLARATION_GROUPS
      : DECLARATION_GROUPS
    if (groups.some((g) => !known.includes(g))) return invalid({ groups: 'unknown' })
    // Phase 3 opens once the vehicle is chosen (10.1).
    const open: readonly string[] = institutional
      ? COMMITMENT_OPEN
      : ['awaiting_investor', 'awaiting_signature', 'draft']
    if (!open.includes(sub.status)) return wrongStatus(sub.status)
    // #243, D1 6.94: while a paper form waits, the client has nothing left to do online.
    if (await paperWaiting(tx, sub)) return gateClosed('paper_waiting')
    const held = await holderCaseRefusal(tx, w.rights.audience, sub, w.now)
    if (held) return held
    // INV-68: the first signature freezes what is signed, its declarations as its amount.
    if (institutional) {
      const [signed] = await tx
        .select({ id: t.signature.id })
        .from(t.signature)
        .where(eq(t.signature.subscriptionId, sub.id))
        .limit(1)
      if (signed) return gateClosed('signatures')
    }
    if (groups.includes('documents')) {
      if (!institutional && !sub.kidOpenedAt) return invalid({ documents: 'kid_not_opened' })
      // INV-67: the fund's documents asked are opened before « Documents » is accepted.
      if (institutional) {
        const opened = openingsOf(sub)
        const asked = documentsAsked(await kidRequiredOf(tx, sub.holderId))
        if (asked.some((d) => !opened[d])) return invalid({ documents: 'not_opened' })
      }
    }
    const version = institutional ? INSTITUTIONAL_DECLARATIONS_VERSION : DECLARATIONS_VERSION
    // A retail order keeps one acceptance per group; an institutional one, one per person: one
    // acceptance for the entity completes it (D1 v248), another's never replaces it.
    const kept = sub.declarationsAccepted.filter(
      (d) => !groups.includes(d.key) || (institutional && d.userId !== w.rights.userId),
    )
    const added = groups.map((key) => ({
      key,
      acceptedAt: w.now.toISOString(),
      userId: w.rights.userId,
      version,
    }))
    const [after] = await tx
      .update(t.subscription)
      .set({ declarationsAccepted: [...kept, ...added] })
      .where(eq(t.subscription.id, id))
      .returning()
    await record(tx, w, {
      subjectType: 'subscription',
      subjectId: id,
      holderId: sub.holderId,
      action: 'subscription.declarations_accepted',
      after: { groups: [...groups], version },
    })
    return ok(after as Subscription)
  })
}

/**
 * INV-67 « Montant de l'engagement » (investor PRD: « Pre-filled; a change notifies the sales
 * contact »): the LP team's preparer sets or changes the commitment's amount while the
 * commitment is open and nobody has signed, against the class's rules for the chosen entity, as
 * `selectVehicle` checks it. The group's sales owner is told (the owner, 7 December 2026: an LP
 * who starts a subscription enters its amount here).
 */
export async function setCommitmentAmount(
  db: Database,
  w: Writer,
  id: string,
  amount: unknown,
): Promise<Outcome<Subscription>> {
  const refused = await allowed(db, w, 'subscription.fill', id)
  if (refused) return refused
  if (w.rights.audience !== 'investor' || w.onBehalfOfHolderId) return forbidden()
  if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount <= 0) {
    return invalid({ amount: 'invalid' })
  }
  return atomically(db, async (tx) => {
    const sub = await lock(tx, id)
    if (sub.channel !== 'institutional') return forbidden()
    if (
      !(COMMITMENT_OPEN as readonly string[]).includes(sub.status) ||
      !sub.holderId ||
      !sub.shareClassId
    ) {
      return wrongStatus(sub.status)
    }
    // The first signature freezes what is signed (INV-68).
    const [signed] = await tx
      .select({ id: t.signature.id })
      .from(t.signature)
      .where(eq(t.signature.subscriptionId, id))
      .limit(1)
    if (signed) return gateClosed('signatures')
    // The same amount again is a no-op, but on an amount 1vest pre-filled (BO-23, Salesforce)
    // that the team has not confirmed yet: it records the confirmation (#721 points 25.6, 26).
    const confirming = sub.amount === amount && (await amountStateOf(tx, sub)).unconfirmed
    if (sub.amount === amount && !confirming) return ok(sub)
    const [holder] = await tx.select().from(t.holder).where(eq(t.holder.id, sub.holderId))
    const [cls] = await tx.select().from(t.shareClass).where(eq(t.shareClass.id, sub.shareClassId))
    if (!holder || !cls) return notFound()
    const [org] = holder.organisationId
      ? await tx
          .select({ regulatedStatus: t.organisation.regulatedStatus })
          .from(t.organisation)
          .where(eq(t.organisation.id, holder.organisationId))
      : []
    const [fund] = await tx
      .select({ access: t.fund.investorAccess })
      .from(t.fund)
      .where(eq(t.fund.id, sub.fundId))
    // Confirming 1vest's own amount skips the class's minimum only (it may have moved with
    // the NAV, or be unknown): 1vest set it (#721 point 26, core 8 December 2026).
    const fields = checkOrder(
      cls,
      confirming ? 0 : await minimumFor(tx, cls, w.now),
      'institutional',
      { amount },
      accessFloor(fund?.access ?? null, holder.mifidCategory),
      await heldOf(tx, holder.id, sub.fundId, cls.id, sub.id),
      await journeyKindsOf(tx, holder, org?.regulatedStatus ?? null),
    )
    if (fields) return invalid(fields)
    if (confirming) {
      // Nothing changes: sales is not told (« a change notifies the sales contact »).
      await record(tx, w, {
        subjectType: 'subscription',
        subjectId: id,
        holderId: sub.holderId,
        action: 'subscription.amount_confirmed',
        after: { amount },
      })
      return ok(sub)
    }
    const [after] = await tx
      .update(t.subscription)
      .set({ amount })
      .where(eq(t.subscription.id, id))
      .returning()
    await record(tx, w, {
      subjectType: 'subscription',
      subjectId: id,
      holderId: sub.holderId,
      action: 'subscription.amount_set',
      before: { amount: sub.amount },
      after: { amount },
    })
    await tellSales(tx, w, after as Subscription)
    return ok(after as Subscription)
  })
}

/**
 * INV-67's checkbox unticked (D1 (suite) v11 `EngagementMontant`, #721 point 26.2): the team's
 * confirmation of 1vest's amount is withdrawn (`subscription.amount_unconfirmed`), with the
 * same right and gates as the confirmation; phase 4 waits on it again. Nothing to withdraw is a
 * no-op.
 */
export async function unconfirmCommitmentAmount(
  db: Database,
  w: Writer,
  id: string,
): Promise<Outcome<Subscription>> {
  const refused = await allowed(db, w, 'subscription.fill', id)
  if (refused) return refused
  if (w.rights.audience !== 'investor' || w.onBehalfOfHolderId) return forbidden()
  return atomically(db, async (tx) => {
    const sub = await lock(tx, id)
    if (sub.channel !== 'institutional') return forbidden()
    if (!(COMMITMENT_OPEN as readonly string[]).includes(sub.status) || !sub.holderId) {
      return wrongStatus(sub.status)
    }
    const [signed] = await tx
      .select({ id: t.signature.id })
      .from(t.signature)
      .where(eq(t.signature.subscriptionId, id))
      .limit(1)
    if (signed) return gateClosed('signatures')
    if (!(await amountStateOf(tx, sub)).confirmed) return ok(sub)
    await record(tx, w, {
      subjectType: 'subscription',
      subjectId: id,
      holderId: sub.holderId,
      action: 'subscription.amount_unconfirmed',
      after: { amount: sub.amount },
    })
    return ok(sub)
  })
}

// ---------------------------------------------------------------------------------------------
// Actions

/** The reason a refusal or a cancellation shows the client and her adviser: required, short. */
function sharedReasonOf(given: string | null | undefined): string {
  const shared = given?.trim()
  if (!shared) throw new Refused(invalid({ sharedReason: 'required' }))
  if (shared.length > REASON_MAX) throw new Refused(invalid({ sharedReason: 'too_long' }))
  return shared
}

export type ActInput = {
  reason?: string | null
  /** `attest`: the suitability report, a personal document of the holder. */
  reportDocumentId?: string
  /**
   * `sign`, `sign_institutional`: how the signatory confirms (INV-54): the code received by
   * e-mail, checked with the auth secret, or Face ID's proof from the session's device (a
   * challenge and its answer, #393); and the store the signed form is filed in.
   */
  method?: 'email_code' | 'face_id'
  deviceId?: string | null
  challenge?: unknown
  proof?: unknown
  code?: unknown
  secret?: string
  storage?: Storage | null
  /** Set by `act` once the confirmation is checked: the code to use up inside the write. */
  confirmedCodeId?: string | null
  /** Set by `act` once Face ID's proof is checked: the challenge to use up inside the write. */
  confirmedChallengeId?: string | null
  /** The bucket key of the signed form: a checkpoint's own, never a caller's (the routes omit it). */
  formKey?: string
  /**
   * `record_offline_signature`: the scanned form and the day it arrived; and the scan of the
   * paper mandate uploaded with it, when the order pays by direct debit.
   */
  documentId?: string
  receivedAt?: string
  /** D3 BO-21-papier: the day the holder signed the paper form, a Paris day. */
  signedOn?: string
  mandateDocumentId?: string
  /** `file_paper_form`: no paper mandate, the order turns to the transfer (7.4, rule 3). */
  transfer?: boolean
  /** `file_paper_form`: the automatic reading of the form against the order (#243). */
  paperReading?: PaperReading
  /** Set by `act`: the reading's verdict, taken before the write. */
  paperRead?: PaperVerdict
  /** `request_info`: what is asked, of whom. */
  subject?: string
  addressee?: 'investor' | 'adviser'
  addresseeUserId?: string
  dueOn?: string | null
  message?: string | null
  /** `reject`: the reason that can be shared; `reason` is the internal one. */
  sharedReason?: string | null
  /** `take_over`: the status to return to (or to force, gates permitting) and the new owner. */
  to?: Status
  ownerUserId?: string | null
  /**
   * `take_over`, D3 BO-21-reprise-personne: whom the order now waits on, its status unchanged;
   * `ownerUserId` names the adviser among `expectedOf`'s.
   */
  owner?: ExpectedRole
  /** `select_vehicle`. */
  holderId?: string
  shareClassId?: string
  /**
   * `sign`, `record_offline_signature` and the start of an order on an approved file: the
   * screening of the new subscription (INV-50), the demo's by default. The route passes the
   * platform's (`screeningProvider`); a demo checkpoint passes its own.
   */
  screening?: ScreeningProvider
  /** `invite`: the LP contact who receives the start link (E3), and what the link needs. */
  invitee?: { email: string; name: string; position: string; locale?: 'fr' | 'en' }
  invitation?: InvitationConfig
}

export async function act(
  db: Database,
  w: Writer,
  id: string,
  action: SubscriptionAction,
  input: ActInput = {},
): Promise<Outcome<Subscription>> {
  const transition = TRANSITIONS[action]
  if (!transition) return notFound()
  const refusal = await allowed(db, w, transition.right, id)
  if (refusal) return refusal
  if (!transition.audiences.includes(w.rights.audience)) return forbidden()
  const reason = input.reason?.trim() || null
  if (transition.reason === 'required' && !reason) return invalid({ reason: 'required' })
  // The confirmation is checked before the write, outside it: a wrong code counts an attempt
  // although the signature is refused (INV-54).
  let confirmedCodeId: string | null = null
  let confirmedChallengeId: string | null = null
  if (action === 'sign' || action === 'sign_institutional') {
    const method = input.method ?? 'email_code'
    if (!input.secret) throw new Error('act: a signature needs the secret')
    const confirmed = await checkConfirmation(
      db,
      w,
      id,
      'sign',
      {
        method,
        code: input.code,
        deviceId: input.deviceId ?? null,
        challenge: input.challenge,
        proof: input.proof,
      },
      input.secret,
    )
    if (!confirmed.ok) return confirmed
    confirmedCodeId = confirmed.value.codeId
    confirmedChallengeId = confirmed.value.challengeId ?? null
  }
  // #243: the automatic reading of a paper form runs before the write, outside the register's
  // lock, since an engine takes seconds; the filing takes its verdict on the order it read only.
  let paperRead: PaperVerdict | undefined
  if (action === 'file_paper_form') {
    const may = await mayFilePaper(db, w, id)
    if (may) return may
    const [sub] = await db.select().from(t.subscription).where(eq(t.subscription.id, id))
    if (!sub) return notFound()
    const taken = await refusable(async () => ok(await paperFiling(db, w, sub, input)))
    if (!taken.ok) return taken
    const { form, mandate } = taken.value
    // No form is filed unread (D2 PAR-33): without an engine, nothing is filed.
    if (!input.paperReading) throw new ReadingUnavailable()
    const spent = await spendReading(db, w, sub, { form, mandate })
    if (spent) return spent
    const read = await input.paperReading(db, sub, { form, mandate })
    paperRead = { ...read, fingerprint: orderFingerprint(sub), form, mandate }
  }
  // A screening the act runs asks its provider outside the transaction (#807).
  return askedOutside(input.screening ?? DEMO_PROVIDER, (screening) =>
    atomically(db, async (tx) => {
      const sub = await lock(tx, id)
      if (!transition.channels.includes(sub.channel) || !transition.from.includes(sub.status)) {
        return wrongStatus(sub.status)
      }
      const audience = w.rights.audience
      const forHolder =
        audience !== 'investor' && transition.onBehalf?.includes(audience) ? sub.holderId : null
      const next = await apply(
        tx,
        { ...w, onBehalfOfHolderId: forHolder },
        sub,
        action,
        { ...input, confirmedCodeId, confirmedChallengeId, paperRead, screening },
        reason,
      )
      return ok(next)
    }),
  )
}

/**
 * An action on a subscription the caller locked, in its transaction, once the caller checked who
 * may do it: INV-61's first section sent starts the KYB (`institutional/entity-file.ts`).
 */
export async function actLocked(
  tx: Tx,
  w: Writer,
  sub: Subscription,
  action: SubscriptionAction,
  input: ActInput = {},
): Promise<Subscription> {
  const transition = TRANSITIONS[action]
  if (!transition.channels.includes(sub.channel) || !transition.from.includes(sub.status)) {
    throw new Refused(wrongStatus(sub.status))
  }
  if (!transition.audiences.includes(w.rights.audience)) throw new Refused(forbidden())
  // The action's own right, as `act` asks it, on the place it names (`invitation.send` on the
  // order's group): never inferred from the caller's check.
  const on: Target | null = ACTION_TARGETS[transition.right].includes('subscription')
    ? target(sub.id)
    : ACTION_TARGETS[transition.right].includes('holder') && sub.holderId
      ? { kind: 'holder', id: sub.holderId }
      : ACTION_TARGETS[transition.right].includes('client_group') && sub.clientGroupId
        ? { kind: 'client_group', id: sub.clientGroupId }
        : null
  if (!on || !(await authorize(tx, w.rights, transition.right, on)).allowed) {
    throw new Refused(forbidden())
  }
  return apply(tx, w, sub, action, input, null)
}

/**
 * INV-61: the entity file's items, and the order's, are asked once the entity is chosen and its
 * kind written, so that phase 2 lists them before anything goes to compliance; an approved file
 * asks nothing again. Called where the choice ends (`chooseVehicle`, after `declareKind`), in
 * its transaction.
 */
export async function askEntityItems(tx: Tx, w: Writer, subscriptionId: string) {
  const [sub] = await tx.select().from(t.subscription).where(eq(t.subscription.id, subscriptionId))
  if (!sub?.holderId || sub.channel !== 'institutional') return
  const [file] = await tx
    .select()
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, sub.holderId), eq(t.investorFile.isCurrent, 'yes')))
  if (file && !fileApproved(file)) await ensureFileRequirements(tx, w, file.id)
  await ensureOrderRequirements(tx, w, sub)
}

/**
 * `select_vehicle` inside the caller's transaction (#721 point 27): INV-60 « Une autre société »
 * creates the entity in the group and chooses it in one transaction. The checks of `act`, in its
 * order: the right on the order, the audience, its channel and status, then `apply`'s guards.
 */
export async function selectVehicleWithin(
  tx: Tx,
  w: Writer,
  id: string,
  input: Pick<ActInput, 'holderId' | 'shareClassId'>,
): Promise<Subscription> {
  const transition = TRANSITIONS.select_vehicle
  const refusal = await allowed(tx as unknown as Database, w, transition.right, id)
  if (refusal) throw new Refused(refusal)
  if (!transition.audiences.includes(w.rights.audience)) throw new Refused(forbidden())
  const sub = await lock(tx, id)
  if (!transition.channels.includes(sub.channel) || !transition.from.includes(sub.status)) {
    throw new Refused(wrongStatus(sub.status))
  }
  return apply(tx, w, sub, 'select_vehicle', input, null)
}

async function apply(
  tx: Tx,
  w: Writer,
  sub: Subscription,
  action: SubscriptionAction,
  input: ActInput,
  reason: string | null,
): Promise<Subscription> {
  const go = async (to: Status, extra: Parameters<typeof move>[4] = { action }) => {
    const gate = await firstClosedGate(tx, sub, to)
    if (gate) throw new Refused(gateClosed(gate))
    return move(tx, w, sub, to, { reason, ...extra, action: extra.action ?? action })
  }
  // D1 6.94 (#243): once the adviser filed the form signed on paper, the client has nothing left
  // to sign, change or cancel online; the middle office records the signature.
  if (
    w.rights.audience === 'investor' &&
    HELD_BY_PAPER.includes(action) &&
    (await paperWaiting(tx, sub))
  ) {
    throw new Refused(gateClosed('paper_waiting'))
  }
  if ((HELD_BY_CASE as readonly string[]).includes(action)) {
    const held = await holderCaseRefusal(tx, w.rights.audience, sub, w.now)
    if (held) throw new Refused(held)
  }
  // A restricted file suspends the signature of an order prepared before (8.4), and a refused
  // one takes none (#981), by any door: the code, Face ID, an LP team's, or a paper signature
  // the middle office records.
  if (
    action === 'sign' ||
    action === 'sign_institutional' ||
    action === 'record_offline_signature'
  ) {
    const fileHeld = await signingRefusal(tx, sub.holderId)
    if (fileHeld) throw new Refused(fileHeld)
  }
  // Nor does a refused one lead an order towards a signature: its completion, or a paper form
  // the middle office could never record (#981, D1 suite v18 `DossierRefuseAppels`).
  if (REFUSED_FILE_HOLDS.includes(action) && (await fileRefused(tx, sub.holderId)))
    throw new Refused(wrongStatus('file_rejected'))
  switch (action) {
    case 'send_to_client': {
      const sent = await go('awaiting_investor')
      // A company's order sent by an adviser who does not follow its signatory: the one who does
      // is told too (D2 v215 `PAR-22-societe-cas` 16), by the notice a prepared order gives (N1).
      const also = await signatoryAdviser(tx, sent, w.now)
      if (also)
        await notify(tx, w, [also], {
          code: 'N1',
          subjectType: 'subscription',
          subjectId: sub.id,
          target: `/subscriptions/${sub.id}`,
        })
      return sent
    }
    case 'complete': {
      if (!sub.amount) throw new Refused(invalid({ amount: 'required' }))
      // Direct channel: the appropriateness test is part of `awaiting_investor` (6.1, 8.3).
      if (sub.channel === 'direct') {
        const test = await testPassed(tx, sub.id, w.now)
        if (test) throw new Refused(invalid({ appropriateness: test }))
      }
      return go(sub.channel === 'advised' ? 'awaiting_adviser' : 'awaiting_signature')
    }
    case 'attest': {
      // INV-52: the change the client asked is answered first, by a change or by sending back.
      if (sub.status === 'awaiting_adviser' && (await changeOpen(tx, sub.id)))
        throw new Refused(gateClosed('change_asked'))
      if (!sub.amount) throw new Refused(invalid({ amount: 'required' }))
      const report = await personalDocument(tx, sub, input.reportDocumentId)
      if (!report) throw new Refused(invalid({ reportDocumentId: 'required' }))
      await tx.insert(t.suitability).values({
        holderId: sub.holderId as string,
        type: 'adviser_attestation',
        reportDocumentId: report,
        result: 'attested',
        doneBy: w.rights.userId,
        doneAt: w.now,
        subscriptionId: sub.id,
      })
      return go('awaiting_signature')
    }
    case 'send_back':
      return go('awaiting_investor')
    case 'ask_change':
      // The client's message, written as given in the history (as a task's reason).
      if ((reason as string).length > REASON_MAX) throw new Refused(invalid({ reason: 'too_long' }))
      // The order goes back to be changed: a code asked to sign it signs nothing any more.
      await spendCodes(tx, w.now, sub.id, 'sign')
      return go('awaiting_adviser')
    case 'send_for_confirmation': {
      // D2 PAR-33 states 9 and 10: what the adviser filled for the client, to confirm (INV-53).
      const groups = await groupsToConfirm(tx, sub)
      if (groups.length === 0) throw new Refused(gateClosed('nothing_to_confirm'))
      await record(tx, w, {
        subjectType: 'subscription',
        subjectId: sub.id,
        holderId: sub.holderId,
        action: 'subscription.sent_for_confirmation',
        after: { groups },
      })
      await notify(tx, w, await clientUsers(tx, sub), {
        code: 'N1',
        subjectType: 'subscription',
        subjectId: sub.id,
        target: `/subscriptions/${sub.id}/declarations`,
      })
      return sub
    }
    case 'file_paper_form': {
      // D2 PAR-33 « Déposer un bulletin signé sur papier » (#243): one form waiting at a time.
      if (await paperWaiting(tx, sub)) throw new Refused(gateClosed('paper_waiting'))
      const { form, mandate, day, debit, inForce } = await paperFiling(tx, w, sub, input)
      // Read before the lock: on these scans and the order as it stands, or not at all. An
      // order changed since is one the form was not compared with; no reading, no filing.
      const read = input.paperRead
      const same =
        read?.form === form &&
        read.mandate === mandate &&
        read.fingerprint === orderFingerprint(sub)
      if (!same) throw new Refused(invalid({ documentId: 'differs' }))
      if (!read.conform) throw new Refused(invalid({ documentId: 'differs', ...read.fields }))
      // A form is not signed after it came back: BO-21 would refuse the day read (`after_receipt`).
      const signedOn = read.kept?.form.signedOn
      if (signedOn && signedOn > day) {
        throw new Refused(invalid({ receivedAt: 'before_signature' }))
      }
      // 7.4, rule 3: signed on paper without a mandate, the order pays by transfer; D3 v109
      // BO-21-papier-sans-mandat: it turns when the signature is recorded, not at the filing,
      // so that a filing voided leaves the order as the holder chose it.
      const toTransfer = debit && !mandate && !inForce
      // Foundations 11.1, point 3: the day the reading proposed, kept by the adviser, is an
      // accepted proposal.
      const accepted = input.paperRead?.receivedOn === day
      await record(tx, accepted ? { ...w, source: 'ai_proposal_accepted' } : w, {
        subjectType: 'subscription',
        subjectId: sub.id,
        holderId: sub.holderId,
        action: PAPER_FILED,
        after: {
          formDocumentId: form,
          mandateDocumentId: mandate,
          receivedAt: day,
          // The order the form was read against: changed since, nothing waits (`paperWaiting`).
          fingerprint: read.fingerprint,
          // What was read, and where, for the middle office (D3 BO-21-papier).
          reading: read.kept ?? null,
          paymentMethod: toTransfer ? 'transfer' : methodOf(sub, await debitLimit(tx, sub)),
        },
      })
      await openTask(tx, w, {
        kind: RECORD_PAPER_TASK,
        role: 'middle_office',
        subscriptionId: sub.id,
      })
      // N16: a step done by someone else; the client is told, never what (12).
      await notify(tx, w, await clientUsers(tx, sub), {
        code: 'N16',
        subjectType: 'subscription',
        subjectId: sub.id,
        target: `/subscriptions/${sub.id}`,
      })
      return sub
    }
    case 'sign': {
      if (w.onBehalfOfHolderId) throw new Refused(forbidden())
      const missing = DECLARATION_GROUPS.filter(
        (g) => !sub.declarationsAccepted.some((d) => d.key === g),
      )
      if (missing.length > 0) throw new Refused(invalid({ declarations: missing.join(',') }))
      if (!sub.kidOpenedAt) throw new Refused(invalid({ kid: 'not_opened' }))
      // INV-52, rule 7: over the threshold, the holder accepts the alert to go on.
      if (!(await concentrationAnswered(tx, sub)))
        throw new Refused(invalid({ concentration: 'not_accepted' }))
      // Each document read to its end, in its version now (foundations 10; issue 68).
      if (!(await readingsDone(tx, sub, w.rights.userId, w.now))) {
        throw new Refused(gateClosed('documents_read'))
      }
      await consumeConfirmation(
        tx,
        { codeId: input.confirmedCodeId ?? null, challengeId: input.confirmedChallengeId },
        w.now,
      )
      const answers = await answersAtSignature(tx, sub)
      const signing = { method: input.method ?? 'email_code', deviceId: input.deviceId ?? null }
      await sign(tx, w, sub, signing.method, signing.deviceId)
      const mandate = await mandateAtSignature(tx, w, sub, answers, signing)
      // A new screening at each subscription, with no action from the investor (INV-50).
      const [file] = await tx
        .select()
        .from(t.investorFile)
        .where(
          and(
            eq(t.investorFile.holderId, sub.holderId as string),
            eq(t.investorFile.isCurrent, 'yes'),
          ),
        )
      if (file) {
        await screen(tx, w, file, 'subscription', input.screening, { subscriptionId: sub.id })
      }
      await ensureOrderRequirements(tx, w, sub)
      await fileSignedForm(tx, w, sub, input.storage, input.formKey)
      return move(tx, w, sub, 'under_review', {
        action: 'signed',
        set: { signedAt: w.now, withdrawalEndsAt: await withdrawalEnd(tx, sub, w.now), answers },
        // How the holder signed (#494): the method, and Face ID's platform.
        said: {
          ...methodSigned(answers, mandate),
          ...(await signedWith(tx, signing.method, signing.deviceId)),
        },
      })
    }
    case 'record_offline_signature': {
      // #66: an LP's paper signature opens with the online ones, the commitment complete.
      if (sub.channel === 'institutional' && (await commitmentMissingOf(tx, sub)).length > 0) {
        throw new Refused(gateClosed('commitment'))
      }
      const scan = await personalDocument(tx, sub, input.documentId)
      if (!scan) throw new Refused(invalid({ documentId: 'required' }))
      // The adviser's filing waiting, if any, read in the register's lock (D3 BO-21-papier).
      const filed = await paperWaiting(tx, sub)
      // An instant, or a Paris day (the day the adviser's form arrived, #243).
      const day = /^\d{4}-\d{2}-\d{2}$/.test(input.receivedAt ?? '')
      const receivedAt = day
        ? (arrivalOfDay(input.receivedAt as string, sub.createdAt, w.now) ?? new Date(Number.NaN))
        : input.receivedAt
          ? new Date(input.receivedAt)
          : w.now
      if (Number.isNaN(receivedAt.getTime())) {
        throw new Refused(invalid({ receivedAt: day ? 'out_of_range' : 'invalid' }))
      }
      // A form cannot arrive before the order existed, nor after today: the date opens the
      // withdrawal period of an ELTIF (6.1).
      if (receivedAt < sub.createdAt || receivedAt > w.now) {
        throw new Refused(invalid({ receivedAt: 'out_of_range' }))
      }
      // D3 BO-21-papier: the day the holder signed, read on the form and confirmed by the middle
      // office, dates the signature; from the attestation (the day the order came to « À
      // signer », else its opening) to the day the form arrived. The order's own signature day
      // stays the day of receipt, which opens an ELTIF's withdrawal period (6.1).
      // Foundations 11.1, point 3: the day the adviser's filing read on this scan, if any; the
      // line says whether the middle office kept it (`read`), changed it (`corrected`) or gave a
      // day where none was read (`entered`). The action does more than accept it (the day of
      // receipt, the mandate, the screening), so its source stays the post's, as a filling that
      // changes anything beside the answers read stays the adviser's.
      let formSignedAt = receivedAt
      let signedOnSaid: { signedOn: { day: string; as: 'read' | 'corrected' | 'entered' } } | null =
        null
      if (input.signedOn !== undefined) {
        const signedOn = input.signedOn
        const attested = sub.status === 'awaiting_signature' ? sub.statusChangedAt : sub.createdAt
        const from = parisDay(attested)
        const valid = receivedOn(signedOn, w.now)
        if (valid !== signedOn)
          throw new Refused(invalid({ signedOn: valid === 'future' ? 'future' : 'invalid' }))
        if (signedOn < from) throw new Refused(invalid({ signedOn: 'before_attestation' }))
        if (signedOn > parisDay(receivedAt))
          throw new Refused(invalid({ signedOn: 'after_receipt' }))
        // Midday of that day, kept between the attestation and the form's arrival.
        const midday = new Date(`${signedOn}T12:00:00.000Z`).getTime()
        formSignedAt = new Date(
          Math.min(Math.max(midday, attested.getTime()), receivedAt.getTime()),
        )
        const readOn =
          filed?.formDocumentId === scan ? (filed.reading?.form.signedOn ?? null) : null
        signedOnSaid = {
          signedOn: {
            day: signedOn,
            as: readOn === null ? 'entered' : readOn === signedOn ? 'read' : 'corrected',
          },
        }
      }
      // 7.4, rule 3: a paper order pays by direct debit with a mandate signed on paper,
      // uploaded with the form; with none it pays by transfer.
      const paper = input.mandateDocumentId
        ? await personalDocument(tx, sub, input.mandateDocumentId)
        : null
      if (input.mandateDocumentId && !paper) {
        throw new Refused(invalid({ mandateDocumentId: 'unknown' }))
      }
      // A form the adviser filed is recorded only while it waits, from its own scans; a filing
      // voided does not come back, so a scan it named is refused. A scan no filing named (a
      // form received by post) is the middle office's own.
      if (filed) {
        if (scan !== filed.formDocumentId) throw new Refused(invalid({ documentId: 'not_waiting' }))
        if ((paper ?? null) !== filed.mandateDocumentId)
          throw new Refused(invalid({ mandateDocumentId: 'not_waiting' }))
      } else {
        const named = await paperFiledScans(tx, sub.id)
        if (named.has(scan)) throw new Refused(invalid({ documentId: 'not_waiting' }))
        if (paper && named.has(paper))
          throw new Refused(invalid({ mandateDocumentId: 'not_waiting' }))
      }
      // Each is a scan of its own, which no other signature names: a form or a mandate of
      // this order or another, after a correction too. The scans are held, so that two
      // recordings cannot both take one.
      if (paper === scan) throw new Refused(invalid({ mandateDocumentId: 'form_scan' }))
      await tx
        .select({ id: t.document.id })
        .from(t.document)
        .where(inArray(t.document.id, paper ? [scan, paper] : [scan]))
        .orderBy(t.document.id)
        .for('update')
      if (await scanNamed(tx, scan)) throw new Refused(invalid({ documentId: 'already_used' }))
      if (paper && (await scanNamed(tx, paper))) {
        throw new Refused(invalid({ mandateDocumentId: 'already_used' }))
      }
      const [holder] = await tx
        .select({ personId: t.holder.personId })
        .from(t.holder)
        .where(eq(t.holder.id, sub.holderId as string))
      await tx.insert(t.signature).values({
        subscriptionId: sub.id,
        subject: 'subscription_form',
        signatoryPersonId: holder?.personId ?? null,
        method: 'offline_paper',
        documentFingerprint: `document:${scan}`,
        recordedBy: w.rights.userId,
        signedAt: formSignedAt,
      })
      const offline = { ...w, source: 'post' as const }
      if (sub.channel === 'institutional') {
        return move(tx, offline, sub, 'signed', {
          action: 'signed_offline',
          reason,
          set: { signedAt: receivedAt },
          ...(signedOnSaid ? { said: signedOnSaid } : {}),
        })
      }
      // Refused before the screening, which asks the provider (#807).
      // A mandate already in force (signed online before the form came back on paper) is kept.
      const inForce = await mandateInForce(tx, sub.id)
      const answers =
        paper || inForce
          ? await answersAtSignature(tx, sub)
          : { ...sub.answers, paymentMethod: 'transfer' }
      const turned =
        !paper && !inForce && methodOf(sub, await debitLimit(tx, sub)) === 'direct_debit'
      if (paper && answers.paymentMethod !== 'direct_debit') {
        throw new Refused(invalid({ mandateDocumentId: 'not_direct_debit' }))
      }
      // The mandate's own refusals (`account_in_review`, `no_bank_account`), as `sign` does.
      const mandate = await mandateAtSignature(tx, offline, sub, answers, {
        method: 'offline_paper',
        signedAt: receivedAt,
        documentId: paper ?? scan,
      })
      // The same as an online signature: screening, the order's items, the ELTIF's two weeks
      // from the date the form was signed (6.1).
      const [file] = await tx
        .select()
        .from(t.investorFile)
        .where(
          and(
            eq(t.investorFile.holderId, sub.holderId as string),
            eq(t.investorFile.isCurrent, 'yes'),
          ),
        )
      if (file) {
        await screen(tx, offline, file, 'subscription', input.screening, {
          subscriptionId: sub.id,
        })
      }
      await ensureOrderRequirements(tx, offline, sub)
      const signed = await move(tx, offline, sub, 'under_review', {
        action: 'signed_offline',
        reason,
        set: {
          signedAt: receivedAt,
          withdrawalEndsAt: await withdrawalEnd(tx, sub, receivedAt),
          answers,
        },
        said: { ...methodSigned(answers, mandate), ...signedOnSaid },
      })
      // D3 v109: « Signée hors ligne », then « Paiement passé au virement : bulletin sans mandat ».
      if (turned) {
        await record(tx, offline, {
          subjectType: 'subscription',
          subjectId: sub.id,
          holderId: sub.holderId,
          action: 'subscription.payment_method_changed',
          before: { paymentMethod: 'direct_debit' },
          after: { paymentMethod: 'transfer', cause: 'paper_without_mandate' },
        })
      }
      return signed
    }
    case 'check': {
      // INV-53: the evidence of the origin of the funds does not stop the signature, but the
      // order is not checked without it.
      if (await orderRequirementsOpen(tx, sub.id))
        throw new Refused(invalid({ requirements: 'open' }))
      // BO-21: no line blocks, and every line to look at is seen.
      if (await checksOpen(tx, w.rights, sub, w.now)) throw new Refused(gateClosed('checks'))
      const checked = await move(tx, w, sub, 'under_review', {
        action: 'checked',
        set: { middleOfficeCheckedAt: w.now, middleOfficeCheckedBy: w.rights.userId },
      })
      return approveIfReady(tx, w, checked)
    }
    case 'request_info':
      return requestInfo(tx, w, sub, input)
    case 'reject': {
      const shared = sharedReasonOf(input.sharedReason)
      // A funded order is refused only once the holder's current file is: the refusal of the
      // file leaves it to the middle office, who refuses it and refunds what it received (#153).
      if (await refusalHeld(tx, sub)) {
        throw new Refused(wrongStatus(sub.status))
      }
      const rejected = await move(tx, w, sub, 'rejected', {
        action: 'rejected',
        reason: shared,
        set: { rejectionReasonInternal: reason, rejectionReasonShared: shared },
      })
      await refundPayments(tx, w, rejected)
      return rejected
    }
    case 'cancel': {
      const client = w.rights.audience !== 'backoffice'
      // D3 BO-21-annuler: the middle office gives two reasons, as for a refusal: the internal
      // one stays on the order for staff, the shared one is the line's and is read in the
      // client's and the adviser's spaces. A client or an adviser gives one, theirs to share.
      const shared = client ? reason : sharedReasonOf(input.sharedReason)
      const withdrawing = sub.withdrawalEndsAt !== null && sub.withdrawalEndsAt > w.now
      // The rule `availableActions` reads too (#897): funded, or past the signature for a client.
      const refused = cancelRefusal(sub, w.rights.audience, w.now)
      if (refused === 'wrong_status') throw new Refused(wrongStatus(sub.status))
      if (refused === 'forbidden') throw new Refused(forbidden())
      if (await lpSignatureGiven(tx, w.rights, sub)) throw new Refused(forbidden())
      // The reason is capped as `ask_change`'s (#202, D1 v176 `SuiviAnnulerLong`), whoever gives it.
      if ((reason ?? '').length > REASON_MAX) throw new Refused(invalid({ reason: 'too_long' }))
      const cancelled = await move(tx, w, sub, 'cancelled', {
        action:
          withdrawing &&
          rank(sub.channel, sub.status) > rank(sub.channel, clientCancelUntil(sub.channel))
            ? 'withdrawn'
            : 'cancelled',
        ...(client
          ? { set: { rejectionReasonShared: reason } }
          : {
              reason: shared,
              set: { rejectionReasonInternal: reason, rejectionReasonShared: shared },
            }),
      })
      // A payment already received is refunded (ELTIF Regulation, article 30(7)).
      await refundPayments(tx, w, cancelled)
      return cancelled
    }
    case 'take_over':
      return takeOver(tx, w, sub, input, reason as string)
    case 'invite': {
      // BO-23: « Envoyer l'invitation » sends the start link (E3) to the contact named, whom
      // `inst.contact` requires; `invited` means the link was sent (foundations 6.2).
      if (!input.invitee) throw new Refused(invalid({ invitee: 'required' }))
      if (!input.invitation) throw new Refused(invalid({ invitee: 'unavailable' }))
      const sent = await sendStartLink(tx, w, input.invitation, sub, {
        ...input.invitee,
        message: input.message ?? null,
      })
      if (!sent.ok) throw new Refused(sent)
      return go('invited')
    }
    case 'select_vehicle':
      return selectVehicle(tx, w, sub, input)
    case 'start_kyb': {
      const started = await go('kyb_in_progress')
      // An approved, current file is not reviewed again (foundations 6.3): a new screening runs,
      // and with no possible match the second gate is already passed.
      const [file] = await tx
        .select()
        .from(t.investorFile)
        .where(
          and(
            eq(t.investorFile.holderId, started.holderId as string),
            eq(t.investorFile.isCurrent, 'yes'),
          ),
        )
      if (!file) return started
      if (!fileApproved(file)) await ensureFileRequirements(tx, w, file.id)
      // The items of the rules that name this fund (PRD 10.2) hold the order as the file does.
      await ensureOrderRequirements(tx, w, started)
      const hits = await screen(tx, w, file, 'subscription', input.screening, {
        subscriptionId: started.id,
      })
      if (
        hits > 0 ||
        !fileApproved(file) ||
        (await screeningOwed(tx, file)) ||
        (await orderRequirementsOpen(tx, started.id))
      )
        return started
      return move(tx, w, started, 'compliance_approved', { action: 'compliance_approved' })
    }
    case 'sign_institutional': {
      if (w.onBehalfOfHolderId) throw new Refused(forbidden())
      // #66, investor PRD 10.1: the signatures open once the commitment (INV-67) is complete.
      if ((await commitmentMissingOf(tx, sub)).length > 0) {
        throw new Refused(gateClosed('commitment'))
      }
      if (!(await readingsDone(tx, sub, w.rights.userId, w.now))) {
        throw new Refused(gateClosed('documents_read'))
      }
      await consumeConfirmation(
        tx,
        { codeId: input.confirmedCodeId ?? null, challengeId: input.confirmedChallengeId },
        w.now,
      )
      await sign(tx, w, sub, input.method ?? 'email_code', input.deviceId ?? null)
      if (!(await gatePassed(tx, sub, 'signature'))) {
        await record(tx, w, {
          subjectType: 'subscription',
          subjectId: sub.id,
          holderId: sub.holderId,
          action: 'subscription.signature_added',
        })
        return sub
      }
      await fileSignedForm(tx, w, sub, input.storage, input.formKey)
      return move(tx, w, sub, 'signed', {
        action: 'signed',
        set: { signedAt: w.now },
        // How the last signatory signed (#494), as on a retail order's line.
        said: await signedWith(tx, input.method ?? 'email_code', input.deviceId ?? null),
      })
    }
    case 'confirm_commitment': {
      if (!sub.amount || !sub.holderId) throw new Refused(invalid({ amount: 'required' }))
      // BO-22 (#721 point 29): no line blocks, and every line to look at is seen.
      if (await checksOpen(tx, w.rights, sub, w.now)) throw new Refused(gateClosed('checks'))
      await tx.insert(t.commitment).values({
        holderId: sub.holderId,
        fundId: sub.fundId,
        committedAmount: sub.amount,
        currency: sub.currency,
        subscriptionId: sub.id,
        createdAt: w.now,
      })
      return go('commitment_confirmed', { action: 'commitment_confirmed' })
    }
  }
}

/** Whether the holder's current file was refused by compliance. */
async function fileRefused(tx: Tx | Database, holderId: string | null): Promise<boolean> {
  if (!holderId) return false
  const [file] = await tx
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(
      and(
        eq(t.investorFile.holderId, holderId),
        eq(t.investorFile.isCurrent, 'yes'),
        eq(t.investorFile.status, 'rejected'),
      ),
    )
    .limit(1)
  return Boolean(file)
}

/**
 * An ELTIF may be withdrawn for its period after the signature (foundations 6.1), and only while
 * its subscription period runs, when the fund's calendar gives an end: VFC 3's rules, article
 * 9.1, take a request sent « pendant la Période de Souscription » and « dans les deux (2)
 * semaines après la date de leur souscription » (#619). The period ends at midnight in Paris
 * after its last day. VYC's never ends: its 14 days alone.
 */
async function withdrawalEnd(tx: Tx, sub: Subscription, signedAt: Date): Promise<Date | null> {
  const [current] = await tx.select().from(t.fund).where(eq(t.fund.id, sub.fundId))
  // BO-61: the regime and its period as they stood when the order was opened.
  const fund = current ? await fundAt(tx, current, sub.createdAt) : null
  if (!fund?.isEltif || !fund.withdrawalPeriodDays) return null
  const byDays = new Date(signedAt.getTime() + fund.withdrawalPeriodDays * 86_400_000)
  const last = fund.dealingCalendar?.subscriptionEnd
  if (typeof last !== 'string') return byDays
  const next = new Date(`${last}T12:00:00.000Z`)
  next.setUTCDate(next.getUTCDate() + 1)
  const periodEnd = parisDayStart(next)
  return periodEnd < byDays ? periodEnd : byDays
}

/**
 * What a signature covers: the order as it stood when signed. The method to pay is no part of
 * it (foundations 9): an order turns from the direct debit to the transfer after its signature,
 * when the bank sends the debit back or at the holder's choice, and stays signed. A debit after
 * the signature is signed as a mandate of its own (`payByDebit`), never by the form again.
 */
export const orderFingerprint = (sub: Subscription) => {
  const { paymentMethod: _method, ...answers } = sub.answers
  return createHash('sha256')
    .update(
      JSON.stringify({
        id: sub.id,
        holderId: sub.holderId,
        shareClassId: sub.shareClassId,
        amount: sub.amount,
        entryFeeBp: sub.entryFeeBp,
        holdingForm: sub.holdingForm,
        answers,
        declarations: sub.declarationsAccepted,
      }),
    )
    .digest('hex')
}

/** Whether a signature names this scan, as a form's or as a mandate's. */
async function scanNamed(tx: Tx, documentId: string): Promise<boolean> {
  const [named] = await tx
    .select({ id: t.signature.id })
    .from(t.signature)
    .where(
      or(
        eq(t.signature.documentFingerprint, `document:${documentId}`),
        like(t.signature.documentFingerprint, `document:${documentId}:%`),
      ),
    )
    .limit(1)
  return named !== undefined
}

/** A personal document of the subscription's holder, not deleted nor held for an entry. */
export async function personalDocument(
  tx: Tx,
  sub: Subscription,
  documentId?: string,
): Promise<string | null> {
  if (!documentId || !sub.holderId || !/^[0-9a-f-]{36}$/i.test(documentId)) return null
  const [doc] = await tx
    .select({ id: t.document.id })
    .from(t.document)
    .where(
      and(
        eq(t.document.id, documentId),
        eq(t.document.holderId, sub.holderId),
        eq(t.document.class, 'personal'),
        isNull(t.document.deletedAt),
        notHeld(),
      ),
    )
  return doc?.id ?? null
}

/**
 * What the line of a signature says of the method: with a debit, the mandate in force, signed
 * in this act or kept from an earlier one.
 */
const methodSigned = (answers: Subscription['answers'], mandate: Mandate | null) =>
  mandate
    ? { paymentMethod: 'direct_debit', mandate: mandate.reference }
    : { paymentMethod: answers.paymentMethod }

/**
 * The answers of a retail order as its signature leaves them: the method to pay is written on
 * the order, the holder's choice or, with none, the direct debit where it is allowed
 * (foundations 9). A debit chosen where the transfer is the only method is refused, for the
 * holder to choose again; an order whose mandate is in force keeps its debit, since a later
 * change of the threshold never changes a mandate already signed.
 */
async function answersAtSignature(tx: Tx, sub: Subscription): Promise<Subscription['answers']> {
  if (chosenMethod(sub) === 'direct_debit' && (await mandateInForce(tx, sub.id))) {
    return sub.answers
  }
  const threshold = await debitLimit(tx, sub)
  if (chosenMethod(sub) === 'direct_debit' && !debitAllowed(sub, threshold)) {
    throw new Refused(invalid({ paymentMethod: 'transfer_only' }))
  }
  return { ...sub.answers, paymentMethod: methodOf(sub, threshold) }
}

/**
 * The mandate of an order signed with a direct debit (the owner, 2026-11-28): signed in the
 * same act as the form, as a signature of its own. A form signed again does not sign the
 * mandate again while one is in force. With no account in the holder's file there is nothing
 * to mandate, and the signature is refused.
 */
async function mandateAtSignature(
  tx: Tx,
  w: Writer,
  sub: Subscription,
  answers: Subscription['answers'],
  how: MandateSigning,
): Promise<Mandate | null> {
  if (answers.paymentMethod !== 'direct_debit') return null
  const inForce = await mandateInForce(tx, sub.id)
  if (inForce) return inForce
  // After a change of account the new mandate waits for the review of the new account; a first
  // mandate is signed while the file itself may still be in review.
  const account = sub.holderId ? await lockedAccountOf(tx, sub.holderId) : null
  if (account && !account.reviewed && (await waitsForNewAccount(tx, sub.id))) {
    throw new Refused(invalid({ paymentMethod: 'account_in_review' }))
  }
  const mandate = await signMandate(tx, w, sub, how)
  if (!mandate) throw new Refused(invalid({ paymentMethod: 'no_bank_account' }))
  return mandate
}

async function sign(
  tx: Tx,
  w: Writer,
  sub: Subscription,
  method: 'email_code' | 'face_id',
  deviceId: string | null,
) {
  // A signer signs an order once; a correction after the signature asks for it again. A retail
  // order whose signature was cleared is signed again, even changed back to what it was.
  const already = await tx
    .select({ id: t.signature.id })
    .from(t.signature)
    .where(
      and(
        eq(t.signature.subscriptionId, sub.id),
        eq(t.signature.signatoryUserId, w.rights.userId),
        eq(t.signature.documentFingerprint, orderFingerprint(sub)),
      ),
    )
  const inForce = sub.channel === 'institutional' || sub.signedAt !== null
  if (inForce && already.length > 0) throw new Refused(wrongStatus(sub.status))
  const fingerprint = orderFingerprint(sub)
  await tx.insert(t.signature).values({
    subscriptionId: sub.id,
    subject: 'subscription_form',
    signatoryUserId: w.rights.userId,
    method,
    deviceId,
    documentFingerprint: fingerprint,
    signedAt: w.now,
  })
}

async function requestInfo(
  tx: Tx,
  w: Writer,
  sub: Subscription,
  input: ActInput,
): Promise<Subscription> {
  // D3 BO-21-papier: while a paper form waits, the middle office asks its adviser about a scan
  // (« Si un scan ne convient pas, ouvrez une demande à… »); the order stays « À signer ».
  const aboutPaper = sub.status === 'awaiting_signature'
  if (aboutPaper && !(await paperWaiting(tx, sub))) throw new Refused(wrongStatus(sub.status))
  const subject = input.subject?.trim()
  if (!subject) throw new Refused(invalid({ subject: 'required' }))
  const addressee = input.addressee ?? (aboutPaper ? 'adviser' : 'investor')
  if (aboutPaper && addressee !== 'adviser') {
    throw new Refused(invalid({ addressee: 'adviser_only' }))
  }
  const candidates =
    addressee === 'adviser'
      ? await adviserUsers(tx, sub)
      : await clientUsers(tx, sub, ['preparer', 'signatory'])
  const userId = input.addresseeUserId ?? candidates[0]
  if (!userId || !candidates.includes(userId)) throw new Refused(invalid({ addressee: 'unknown' }))
  const [request] = await tx
    .insert(t.request)
    .values({
      subscriptionId: sub.id,
      subject,
      addresseeUserId: userId,
      addresseeRole: addressee,
      createdBy: w.rights.userId,
      dueOn: input.dueOn ?? null,
      createdAt: w.now,
    })
    .returning({ id: t.request.id })
  if (input.message?.trim()) {
    await tx.insert(t.requestMessage).values({
      requestId: request?.id as string,
      authorUserId: w.rights.userId,
      body: input.message.trim(),
      createdAt: w.now,
    })
  }
  await record(tx, w, {
    subjectType: 'request',
    subjectId: request?.id as string,
    holderId: sub.holderId,
    action: 'request.opened',
    after: { subscriptionId: sub.id, addressee },
  })
  if (sub.channel === 'institutional' || aboutPaper) {
    await notify(tx, w, [userId], {
      code: 'N2',
      subjectType: 'request',
      subjectId: request?.id as string,
      target: `/subscriptions/${sub.id}`,
    })
    return sub
  }
  return move(tx, w, sub, 'info_requested', { action: 'info_requested', ownerUserId: userId })
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * #239, D2 PAR-33-remplir: the origin of an evidence given at « Enregistrer ». The evidence is
 * filed `in_app` when dropped, so that it can be read before the adviser says where it came
 * from; only its uploader gives it an origin, once.
 */
async function evidenceOrigin(
  tx: Tx,
  w: Writer,
  sub: Subscription,
  given: Record<string, unknown>,
): Promise<
  { documentId: string; source: string; receivedAt: string } | ReturnType<typeof invalid>
> {
  const id = typeof given.documentId === 'string' ? given.documentId : ''
  const [doc] =
    w.rights.audience === 'partner' && sub.holderId && UUID.test(id)
      ? await tx
          .select({ source: t.document.source, createdAt: t.document.createdAt })
          .from(t.document)
          .where(
            and(
              eq(t.document.id, id),
              eq(t.document.subscriptionId, sub.id),
              eq(t.document.holderId, sub.holderId),
              eq(t.document.category, EVIDENCE_CATEGORY),
              eq(t.document.uploadedBy, w.rights.userId),
              isNull(t.document.deletedAt),
            ),
          )
          .for('update')
      : []
  if (!doc) return invalid({ 'evidence.documentId': 'unknown' })
  if (doc.source !== 'in_app') return invalid({ 'evidence.documentId': 'already_given' })
  const source = typeof given.source === 'string' ? given.source : ''
  if (!(PARTNER_SOURCES as readonly string[]).includes(source))
    return invalid({ 'evidence.source': 'invalid' })
  // The day it arrived: not after the day it was dropped in the app.
  const day = receivedOn(
    typeof given.receivedAt === 'string' ? given.receivedAt : null,
    doc.createdAt,
  )
  if (day === null) return invalid({ 'evidence.receivedAt': 'required' })
  if (day === 'invalid' || day === 'future') return invalid({ 'evidence.receivedAt': day })
  return { documentId: id, source, receivedAt: day }
}

/** When the last open request of a subscription is answered, it returns under review. */
export async function resumeAfterRequests(
  tx: Tx,
  w: Writer,
  subscriptionId: string,
): Promise<void> {
  const sub = await lock(tx, subscriptionId)
  if (sub.status !== 'info_requested') return
  const open = await tx
    .select({ id: t.request.id, addresseeUserId: t.request.addresseeUserId })
    .from(t.request)
    .where(and(eq(t.request.subscriptionId, subscriptionId), eq(t.request.status, 'open')))
  if (open.length === 0) {
    await move(tx, w, sub, 'under_review', { action: 'info_received' })
  } else if (open[0]?.addresseeUserId !== sub.ownerUserId) {
    await move(tx, w, sub, 'info_requested', {
      action: 'info_requested',
      ownerUserId: open[0]?.addresseeUserId ?? null,
    })
  }
}

/**
 * 7.4, rule 2: the middle office sends a subscription back, changes its owner, or forces a step
 * forward. A step forward never passes a closed gate, and never one done only by the holder.
 */
async function takeOver(
  tx: Tx,
  w: Writer,
  sub: Subscription,
  input: ActInput,
  reason: string,
): Promise<Subscription> {
  const to = input.to ?? sub.status
  if (input.owner !== undefined) return expectOther(tx, w, sub, input, reason)
  const at = rank(sub.channel, to)
  if (at < 0 || TERMINAL.includes(to)) throw new Refused(invalid({ to: 'not_on_the_path' }))
  // An order already sent goes back no further than the first step after the draft: a draft
  // is its initiator's alone (7.1), and the middle office would lose the order it sent back.
  if (to === 'draft' && sub.status !== 'draft') {
    throw new Refused(invalid({ to: 'not_on_the_path' }))
  }
  // « Complément demandé » is opened by a request, with its subject and addressee: a take-over
  // there would leave the order waiting on a request that does not exist. A direct order has no
  // adviser to wait on (D3 v111 `BO-21-reprise`, #323).
  if (
    (to === 'info_requested' && sub.status !== 'info_requested') ||
    (to === 'awaiting_adviser' && sub.channel === 'direct')
  ) {
    throw new Refused(invalid({ to: 'not_on_the_path' }))
  }
  if (input.ownerUserId) {
    const [owner] = await tx
      .select({ id: t.appUser.id, audience: t.appUser.audience })
      .from(t.appUser)
      .where(and(eq(t.appUser.id, input.ownerUserId), isNull(t.appUser.disabledAt)))
    if (!owner) throw new Refused(invalid({ ownerUserId: 'unknown' }))
    // The new owner must reach the order with its own rights: a takeover never hands a
    // subscription to someone of another tenant or firm (foundations 5.1).
    const ownerRights = await loadRights(tx, {
      sessionId: 'takeover',
      userId: owner.id,
      audience: owner.audience,
    })
    const reach = await authorize(tx, ownerRights, 'subscription.read', target(sub.id))
    if (!reach.allowed) throw new Refused(invalid({ ownerUserId: 'cannot_reach_it' }))
  }
  if (at > rank(sub.channel, sub.status)) {
    const gate = await firstClosedGate(tx, sub, to)
    if (gate) throw new Refused(gateClosed(gate))
    // Approved, funded: never without the middle office's check of the order as it stands.
    const approved = rank(sub.channel, 'approved')
    if (approved >= 0 && at >= approved && !sub.middleOfficeCheckedAt)
      throw new Refused(gateClosed('order_check'))
    // BO-21: nor over a line that blocks or a line to look at not seen since (a step back from
    // `approved` keeps the check; the lines may have changed under it).
    if (
      approved >= 0 &&
      at >= approved &&
      sub.channel !== 'institutional' &&
      (await checksOpen(tx, w.rights, sub, w.now))
    )
      throw new Refused(gateClosed('checks'))
  }
  return move(tx, w, sub, to, {
    action: 'taken_over',
    reason,
    ownerUserId: input.ownerUserId ?? null,
  })
}

/**
 * D3 BO-21-reprise-personne: the order waits on another party, its status unchanged. The party
 * is one `expectedOf` lists; the adviser by its account, the team and the client as a whole.
 * The one named is told an action waits (`move`), never the reason.
 */
async function expectOther(
  tx: Tx,
  w: Writer,
  sub: Subscription,
  input: ActInput,
  reason: string,
): Promise<Subscription> {
  if (input.to !== undefined && input.to !== sub.status) {
    throw new Refused(invalid({ owner: 'status_unchanged' }))
  }
  // A form signed on paper waits on the middle office's recording (its task stays its own).
  if (await paperWaiting(tx, sub)) throw new Refused(gateClosed('paper_waiting'))
  const people = await expectedOf(tx, sub)
  const userId = input.ownerUserId ?? null
  const chosen = people.find((p) => p.role === input.owner && p.userId === userId)
  if (!chosen) throw new Refused(invalid({ owner: 'not_expected' }))
  return move(tx, w, sub, sub.status, {
    action: 'taken_over',
    reason,
    ownerUserId: userId,
    owner: chosen.role,
    // The line names the adviser handed the order, as the order does.
    ...(userId ? { said: { ownerUserId: userId } } : {}),
  })
}

/** 6.2: the vehicle is one entity of the invited group, in a class of the fund. */
async function selectVehicle(
  tx: Tx,
  w: Writer,
  sub: Subscription,
  input: ActInput,
): Promise<Subscription> {
  if (!input.holderId || !input.shareClassId)
    throw new Refused(invalid({ holderId: 'required', shareClassId: 'required' }))
  const [holder] = await tx
    .select()
    .from(t.holder)
    .where(
      and(
        eq(t.holder.id, input.holderId),
        eq(t.holder.clientGroupId, sub.clientGroupId ?? sql`NULL`),
      ),
    )
  if (!holder) throw new Refused(invalid({ holderId: 'not_in_the_group' }))
  // Only an entity the reader reaches (`holder.read`), as INV-60 lists them: a preparer of one
  // order reaches none, and learns nothing of the group's entities or their files (#721 point 10).
  const reach = await authorize(tx, w.rights, 'holder.read', { kind: 'holder', id: holder.id })
  if (!reach.allowed) throw new Refused(invalid({ holderId: 'not_in_the_group' }))
  // The entity being chosen, once it is of the order's group (#721 point 10 a): a restricted file
  // blocks new operations (foundations 6.3, 8.4; D1 v271 « Restreinte »), and a file compliance
  // refused is never chosen (D1 v276 « Dossier refusé »), by any door, inside the transaction.
  // Writes run one after the other under the register's lock (`atomically`): a decision on the
  // file comes wholly before the choice, or after it.
  const [current] = await tx
    .select({ status: t.investorFile.status })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holder.id), eq(t.investorFile.isCurrent, 'yes')))
  if (current?.status === 'restricted') throw new Refused(wrongStatus('file_restricted'))
  if (current?.status === 'rejected') throw new Refused(wrongStatus('file_rejected'))
  const [cls] = await tx
    .select()
    .from(t.shareClass)
    .where(and(eq(t.shareClass.id, input.shareClassId), eq(t.shareClass.fundId, sub.fundId)))
  if (cls?.status !== 'published') throw new Refused(invalid({ shareClassId: 'not_eligible' }))
  // The entity against the class's rules (#615, #617): a class the platform takes no order on,
  // its kind, a class for professional clients only.
  const [org] = holder.organisationId
    ? await tx
        .select({ regulatedStatus: t.organisation.regulatedStatus })
        .from(t.organisation)
        .where(eq(t.organisation.id, holder.organisationId))
    : []
  const entity = { ...holder, regulatedStatus: org?.regulatedStatus ?? null }
  const refused = refusal(cls, entity)
  if (refused) throw new Refused(invalid({ shareClassId: refused }))
  // The amount against the chosen class and entity: its minimum on its basis, the fund's floor
  // for a non-professional (#615, #616), as `fill` checks it once the entity is known.
  const [fund] = await tx
    .select({ access: t.fund.investorAccess })
    .from(t.fund)
    .where(eq(t.fund.id, sub.fundId))
  const fields = checkOrder(
    cls,
    await minimumFor(tx, cls, w.now),
    'institutional',
    { amount: sub.amount },
    accessFloor(fund?.access ?? null, holder.mifidCategory),
    await heldOf(tx, holder.id, sub.fundId, cls.id, sub.id),
    await journeyKindsOf(tx, holder, entity.regulatedStatus),
  )
  if (fields) throw new Refused(invalid(fields))
  return move(tx, w, sub, 'vehicle_selected', {
    action: 'vehicle_selected',
    set: { holderId: holder.id, shareClassId: cls.id },
  })
}

/** Deletes a draft: only its initiator, only a draft (7.1). */
export async function deleteDraft(
  db: Database,
  w: Writer,
  id: string,
): Promise<Outcome<{ id: string }>> {
  const refusal = await allowed(db, w, 'subscription.read', id)
  if (refusal) return refusal
  return atomically(db, async (tx) => {
    const sub = await lock(tx, id)
    if (sub.initiatorUserId !== w.rights.userId) return forbidden()
    if (sub.status !== 'draft') return wrongStatus(sub.status)
    // Every attempt of the test is kept (INV-46): detached, counted for the holder still.
    await tx
      .update(t.suitability)
      .set({ subscriptionId: null })
      .where(eq(t.suitability.subscriptionId, id))
    await tx.delete(t.requirement).where(eq(t.requirement.subscriptionId, id))
    // A document added to the draft stays the holder's; it no longer names the order.
    await tx
      .update(t.document)
      .set({ subscriptionId: null })
      .where(eq(t.document.subscriptionId, id))
    await tx.delete(t.task).where(eq(t.task.subscriptionId, id))
    // A request the adviser wrote about the draft stays, answered or not; it no longer names it.
    await tx
      .update(t.contactRequest)
      .set({ subscriptionId: null })
      .where(eq(t.contactRequest.subscriptionId, id))
    // A debit above the threshold asked on the draft goes with it.
    await tx.delete(t.debitException).where(eq(t.debitException.subscriptionId, id))
    await tx.delete(t.subscription).where(eq(t.subscription.id, id))
    await record(tx, w, {
      subjectType: 'subscription',
      subjectId: id,
      holderId: sub.holderId,
      action: 'subscription.deleted',
      before: { status: 'draft' },
    })
    return ok({ id })
  })
}
