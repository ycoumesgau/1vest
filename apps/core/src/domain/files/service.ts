import { and, asc, desc, eq, gte, inArray, isNull } from 'drizzle-orm'
import { authorize, COMPLIANCE_ONLY_BLOCKS, type Rights, readsBlock } from '../access/authorize'
import type { Action } from '../access/policy'
import { CONTACT_TASK } from '../assisted/lines'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { ownershipPending } from '../institutional/entity-ownership-view'
import { linksPending, peoplePending } from '../institutional/entity-persons'
import { updateOpen } from '../institutional/entity-update'
import { COMPANY_REVIEW_GATE, firmCompanySent } from '../institutional/firm-company'
import {
  FUNDS_SECTION_KINDS,
  fundsHeldItems,
  fundsOwedOfFile,
  fundsPending,
} from '../institutional/funds-pending'
import { identityPending } from '../institutional/identity-pending'
import {
  companyReport,
  openReports,
  reportForRequest,
  tieRequest,
} from '../institutional/registry-reports'
import { taxPending } from '../institutional/tax-pending'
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
import { parisDay } from '../payments/calendar'
import { METHOD_OPEN, refundPayments } from '../payments/service'
import {
  DECIDE_ORDERS_TASK,
  endPaperRequests,
  PAPER_HELD,
  paperWaiting,
  RECORD_PAPER_TASK,
  SIGNATURE_CLOSED,
} from '../subscriptions/paper'
import { adviserUsers, clientUsers, holderPlace, staffUsers } from '../subscriptions/people'
import { approveIfReady, firstClosedGate, gatePassed, move } from '../subscriptions/service'
import { delays } from '../work/reminders'
import { REASON_MAX } from '../work/tasks'
import {
  ATTACH_EMAILED_TASK,
  closeTasks,
  notify,
  openTask,
  record,
  type Tx,
  type Writer,
} from '../write'
import { categoryOf, categoryOpen } from './category'
import { blockingFields, fileCompleteness } from './completeness'
import { revokeUnfounded } from './early-signatory'
import { nextReview } from './next-review'
import { ownershipOf, ownershipOpen } from './ownership'
import { fileSettings } from './parameters'
import { readingsOf } from './piece-reading'
import { powersOf } from './powers'
import { closeRefusalRequests, isRefusalReason, providerOf, REFUSAL_REQUEST } from './refusal'
import { refusalSettings } from './refusal-texts'
import { consultRegisters, openGaps } from './registers'
import {
  DEFAULT_RULES,
  ENTITY_ITEM_SENT,
  ensureFileRequirements,
  entityItemsOf,
  orderRequirementsOpen,
  rulesInForce,
} from './requirements'
import { beginReview } from './review-start'
import { fileRisk, VIGILANCE, type Vigilance } from './risk'
import {
  askedOutside,
  DEMO_PROVIDER,
  type ScreeningProvider,
  screen,
  screeningOwed,
} from './screening'
import { changeOwed, sentUpdate } from './update'

export { nextReview }

/**
 * The investor file's lifecycle (foundations 6.3): `draft` → `submitted` → `in_review` ⇄
 * `info_requested` → `approved`, or `rejected`. Approval is compliance's alone, never automatic,
 * and needs a second compliance user when vigilance is enhanced (8.1). Its approval is the second
 * hard gate: it moves the holder's checked orders to `approved` (retail) and the institutional
 * order to `compliance_approved`.
 */
export type InvestorFile = typeof t.investorFile.$inferSelect
type FileStatus = (typeof t.investorFileStatus.enumValues)[number]

const target = (id: string) => ({ kind: 'investor_file' as const, id })

async function allowed(db: Database, w: Writer, action: Action, id: string) {
  const decision = await authorize(db, w.rights, action, target(id))
  return decision.allowed ? null : decision.status === 404 ? notFound() : forbidden()
}

export async function lock(tx: Tx, id: string): Promise<InvestorFile> {
  const [row] = await tx
    .select()
    .from(t.investorFile)
    .where(eq(t.investorFile.id, id))
    .for('update')
  if (!row) throw new Refused(notFound())
  return row
}

/** What a review that starts again clears: the approval and the second look of the earlier one. */
export const NO_APPROVAL = {
  approvedBy: null,
  approvedAt: null,
  secondLookBy: null,
  secondLookAt: null,
} as const

async function setStatus(
  tx: Tx,
  w: Writer,
  file: InvestorFile,
  to: FileStatus,
  action: string,
  set: Partial<typeof t.investorFile.$inferInsert> = {},
  reason: string | null = null,
  staffOnly = false,
): Promise<InvestorFile> {
  const [after] = await tx
    .update(t.investorFile)
    .set({ ...set, status: to })
    .where(eq(t.investorFile.id, file.id))
    .returning()
  await record(tx, w, {
    subjectType: 'investor_file',
    subjectId: file.id,
    holderId: file.holderId,
    action: `file.${action}`,
    before: { status: file.status },
    after: { status: to },
    reason,
    staffOnly,
  })
  return after as InvestorFile
}

/**
 * What keeps a person's file from being submitted, as a refusal's fields; null when nothing. A
 * block the session does not read (the PEP block for the middle office, BO-31) is named whole,
 * `incomplete`: which of its fields are owed would tell its answers.
 */
export async function incomplete(tx: Tx, file: InvestorFile, now: Date, rights?: Rights) {
  const [holder] = await tx
    .select({ type: t.holder.type })
    .from(t.holder)
    .where(eq(t.holder.id, file.holderId))
  if (holder?.type !== 'person') return null
  const blocks = await tx
    .select({ kind: t.fileBlock.kind, data: t.fileBlock.data, source: t.fileBlock.source })
    .from(t.fileBlock)
    .where(and(eq(t.fileBlock.investorFileId, file.id), isNull(t.fileBlock.supersededAt)))
  const settings = await fileSettings(tx)
  const completeness = fileCompleteness(blocks, {
    status: file.status,
    now,
    proofMonths: settings.proofMonths,
    idCardExtension: settings.idCardExtension,
    validity: settings.validity,
  })
  // INV-106: what a declared change asks (a proof of address, a self-certification) is owed
  // before the update is sent.
  const owed =
    file.status === 'update_due' || file.status === 'restricted'
      ? await changeOwed(tx, file.id)
      : null
  if (!completeness.blocking) return owed
  const fields = { ...blockingFields(completeness), ...owed }
  if (!rights) return fields
  for (const kind of COMPLIANCE_ONLY_BLOCKS) {
    if (readsBlock(rights, kind)) continue
    for (const key of Object.keys(fields)) {
      if (key.startsWith(`${kind}.`)) {
        delete fields[key]
        fields[kind] = 'incomplete'
      }
    }
  }
  return fields
}

/** The statuses a file is submitted from: a new file, or an update after changes (6.3). */
export const SUBMITTABLE: readonly FileStatus[] = ['draft', 'update_due', 'restricted']

const isPerson = async (tx: Tx, file: InvestorFile) =>
  (await tx.select({ type: t.holder.type }).from(t.holder).where(eq(t.holder.id, file.holderId)))[0]
    ?.type === 'person'

/**
 * Submitted; screening runs at once (8.2). A person's file is submitted by its holder's own act
 * only (INV-48): their code (`confirmation.ts`), or, for the middle office, the signed paper or
 * the e-mail it received from them, recorded with its `source` (foundations 7.4, rule 1).
 * Otherwise the adviser and the middle office send it to the client (PAR-24, rule 4;
 * `sending.ts`). An entity's file is submitted by whoever prepares it (INV-66).
 */
export async function submitFile(
  db: Database,
  w: Writer,
  id: string,
  provider?: ScreeningProvider,
): Promise<Outcome<InvestorFile>> {
  const refusal = await allowed(db, w, 'file.fill', id)
  if (refusal) return refusal
  // The provider is asked outside the transaction (#807).
  return askedOutside(provider ?? DEMO_PROVIDER, (asked) =>
    atomically(db, async (tx) => {
      const file = await lock(tx, id)
      // The holder's own act (INV-48): their code in the portals, or the signed paper or e-mail
      // the middle office records as it reached it (foundations 7.4, rule 1; `source`).
      const outside =
        w.rights.audience === 'backoffice' && (w.source === 'post' || w.source === 'email')
      if (!outside && (await isPerson(tx, file))) {
        return gateClosed('holder_confirmation')
      }
      // An entity's update goes by its cards and its code (INV-71, `entity-update-service.ts`),
      // never by this door, which would send it with no card confirmed.
      if (w.rights.audience === 'investor' && updateOpen(file)) {
        return gateClosed('entity_update')
      }
      // A firm's company sent to its representative is confirmed and signed in its review.
      if (w.rights.audience === 'investor' && (await firmCompanySent(tx, file.holderId))) {
        return gateClosed(COMPANY_REVIEW_GATE)
      }
      // An entity's INV-62 answers still owed hold the file, as they hold a send (#721 28.11).
      if ((await identityPending(tx, file)).owed) return gateClosed('answers_missing')
      // So do INV-64's cards still owing a part (a piece, an answer).
      if (await peoplePending(tx, file, w.now)) return gateClosed('answers_missing')
      // And a beneficial owner added with no link yet ((suite) v34 2). The rest of INV-63's graph
      // (proposals, links to correct, incomplete branches) holds INV-61's sends, not this act.
      if (await linksPending(tx, file, w.now)) return gateClosed('answers_missing')
      // And INV-65's answers owed, or its form not signed as they stand.
      if ((await taxPending(tx, file, w.now)).owed) return gateClosed('answers_missing')
      // And INV-66's answers or account owed for an order being prepared.
      if (await fundsOwedOfFile(tx, file, w.now)) return gateClosed('answers_missing')
      return submitLocked(tx, w, file, asked)
    }),
  )
}

/**
 * The rows a decision on an item may change beside it, locked first and in the order
 * `sendSection` takes them (its order, then the holder's current file), so that the two never
 * wait on each other: the file, for `submitIfSettled`; null for an item with neither.
 */
async function lockAround(tx: Tx, item: typeof t.requirement.$inferSelect) {
  let holderId: string | null = null
  if (item.subscriptionId) {
    const [sub] = await tx
      .select({ holderId: t.subscription.holderId })
      .from(t.subscription)
      .where(eq(t.subscription.id, item.subscriptionId))
      .for('update')
    holderId = sub?.holderId ?? null
  }
  if (!item.investorFileId && !holderId) return null
  const [file] = await tx
    .select()
    .from(t.investorFile)
    .where(
      item.investorFileId
        ? eq(t.investorFile.id, item.investorFileId)
        : and(eq(t.investorFile.holderId, holderId as string), eq(t.investorFile.isCurrent, 'yes')),
    )
    .for('update')
  return file ?? null
}

/**
 * An entity's draft file whose last open item compliance or the middle office settles (accepted
 * or waived), once its order's sections went (`kyb_in_progress`): it goes to review as the send
 * that leaves nothing would have taken it (#721 point 28.11). Still incomplete, it stays a draft,
 * as a send would be refused: the team completes its blocks from the section's page.
 */
async function submitIfSettled(
  tx: Tx,
  w: Writer,
  file: InvestorFile | null,
  provider: ScreeningProvider,
) {
  if (file?.status !== 'draft' || file.isCurrent !== 'yes') return
  const orders = await tx
    .select()
    .from(t.subscription)
    .where(
      and(
        eq(t.subscription.holderId, file.holderId),
        eq(t.subscription.channel, 'institutional'),
        eq(t.subscription.status, 'kyb_in_progress'),
      ),
    )
  for (const sub of orders) {
    const items = await entityItemsOf(tx, sub, file.id)
    if (items.some((r) => !ENTITY_ITEM_SENT.includes(r.status))) continue
    // INV-62's answers owed, or changed since their section went: the next send submits it.
    const answers = await identityPending(tx, file)
    if (answers.owed || answers.unsent) return
    // A card of INV-64 still owing a part: the card's own save and the people's send settle it.
    if (await peoplePending(tx, file, w.now)) return
    const ownership = await ownershipPending(tx, file, w.now)
    if (ownership.owed || ownership.unsent) return
    const tax = await taxPending(tx, file, w.now)
    if (tax.owed || tax.unsent) return
    const funds = await fundsPending(tx, file, sub.id, w.now)
    if (funds.owed || funds.unsent) return
    // Refused while a block is incomplete, before any write: the file stays a draft.
    await submitLocked(tx, w, file, provider)
    return
  }
}

/**
 * The submission itself, on a file locked by the caller, once who may submit it is settled. A
 * firm's company file sent to its representative goes by its review's signature alone (#1247,
 * `signed`), or by the paper or e-mail of the holder the middle office records: every other door
 * to review is closed here, whichever audience calls.
 */
export async function submitLocked(
  tx: Tx,
  w: Writer,
  file: InvestorFile,
  provider?: ScreeningProvider,
  signed?: 'company_review',
): Promise<Outcome<InvestorFile>> {
  // An update after changes goes straight to review (6.3: `update_due` → `in_review`).
  const update = file.status === 'update_due' || file.status === 'restricted'
  if (!SUBMITTABLE.includes(file.status)) return wrongStatus(file.status)
  const outside =
    w.rights.audience === 'backoffice' && (w.source === 'post' || w.source === 'email')
  if (!signed && !outside && (await firmCompanySent(tx, file.holderId))) {
    return gateClosed(COMPANY_REVIEW_GATE)
  }
  // A person's file goes with every block whole and no blocking point (PRD 1.7, `fields.ts`).
  const refused = await incomplete(tx, file, w.now, w.rights)
  if (refused) return invalid(refused)
  // A new review starts with no approval: those of the earlier one do not count for it (8.1).
  const after = await setStatus(
    tx,
    w,
    file,
    update ? 'in_review' : 'submitted',
    update ? 'update_submitted' : 'submitted',
    update ? NO_APPROVAL : {},
  )
  await ensureFileRequirements(tx, w, file.id)
  await screen(tx, w, file, 'file_submitted', provider)
  // An entity's declaration beside the registers (BO-42 « 3. Registres »), at its sending.
  await consultRegisters(tx, w, file)
  await openTask(tx, w, { kind: 'review_file', role: 'compliance', investorFileId: file.id })
  return ok(after)
}

export async function startReview(
  db: Database,
  w: Writer,
  id: string,
): Promise<Outcome<InvestorFile>> {
  const refusal = await allowed(db, w, 'file.decide', id)
  if (refusal) return refusal
  return atomically(db, async (tx) => {
    const file = await lock(tx, id)
    if (file.status !== 'submitted') return wrongStatus(file.status)
    return ok((await beginReview(tx, w, id)) as InvestorFile)
  })
}

/**
 * Compliance approves. With enhanced vigilance the first approval waits for a second compliance
 * user (8.1); the schema refuses the same user twice.
 */
export async function approveFile(
  db: Database,
  w: Writer,
  id: string,
  /**
   * BO-41 « Niveau de vigilance retenu » and its « Motif » (back-office PRD, BO-41): the level
   * compliance keeps, the reason required when it differs from the grid's. Left out, the level
   * the file holds stands. A second look confirms the level the first approval kept.
   */
  input: { level?: unknown; reason?: unknown } = {},
): Promise<Outcome<InvestorFile>> {
  const refusal = await allowed(db, w, 'file.decide', id)
  if (refusal) return refusal
  return atomically(db, async (tx) => {
    const file = await lock(tx, id)
    if (file.status !== 'in_review') return wrongStatus(file.status)
    // Every point still open before the decision, named at once (#897: the page says why
    // « Valider » stays closed, block by block).
    const points: Record<string, string> = {}
    // BO-42 « 5. Catégorie d'investisseur », an entity's: a declared status still to confirm or
    // set aside, or no class retained (#889, answer 7501103980).
    if (categoryOpen(await categoryOf(tx, file)) > 0) points.category = 'open'
    // Blocks 1 and 2 likewise (#889): a proposal of the graph or a candidate owner not decided.
    if (ownershipOpen(await ownershipOf(tx, file, w.now)) > 0) points.ownership = 'open'
    // Block 4 likewise (#889 point 3): an officer's power neither accepted nor refused.
    const powers = await powersOf(tx, file, w.now)
    if (powers?.signatories.some((p) => p.decision === 'to_decide')) points.powers = 'open'
    const pending = await tx
      .select({ id: t.screeningHit.id })
      .from(t.screeningHit)
      .innerJoin(t.screeningRun, eq(t.screeningRun.id, t.screeningHit.runId))
      .where(and(eq(t.screeningRun.investorFileId, id), eq(t.screeningHit.decision, 'pending')))
    if (pending.length > 0) points.screening = 'hits_pending'
    else if (await screeningOwed(tx, file)) points.screening = 'not_screened'
    // BO-42: every gap between the declaration and the registers is a point closed first.
    // A report of an error of the register is one of block 3's points too (D3 v219, #1078); a
    // report on a link of the graph, block 1's (counted above, D3 v232 2).
    if ((await openGaps(tx, id)).length > 0 || (await openReports(tx, id, 'registers')).length > 0)
      points.register = 'gaps_open'
    const open = await tx
      .select({ id: t.requirement.id })
      .from(t.requirement)
      .where(
        and(
          eq(t.requirement.investorFileId, id),
          inArray(t.requirement.status, [
            'requested',
            'received',
            'in_review',
            'rejected',
            'waiver_requested',
          ]),
        ),
      )
    if (open.length > 0) points.requirements = 'open'
    if (Object.keys(points).length > 0) return invalid(points)
    // Block 4's rule, every power decided: the accepted ones must satisfy it (#1054, point 3).
    if (powers && !powers.ruleMet) return gateClosed('signature_rule_unmet')
    // A first approval stands: this is the second look, which confirms the level it kept.
    const secondLook = file.approvedBy !== null
    const kept = secondLook ? null : await keepLevel(tx, w, file, input)
    if (kept && !kept.ok) return kept
    const held = kept?.ok ? kept.value.file : file
    // Two people at the enhanced level, and to keep a level below an enhanced one (principle 5):
    // the grid's proposal or the level the file held.
    const fourEyes = held.vigilanceLevel === 'enhanced' || (kept?.ok === true && kept.value.lowered)
    if (fourEyes && !held.approvedBy) {
      const [after] = await tx
        .update(t.investorFile)
        .set({ approvedBy: w.rights.userId, approvedAt: w.now })
        .where(eq(t.investorFile.id, id))
        .returning()
      await record(tx, w, {
        subjectType: 'investor_file',
        subjectId: id,
        holderId: file.holderId,
        action: 'file.first_approval',
        staffOnly: true,
      })
      await openTask(tx, w, { kind: 'second_look', role: 'compliance', investorFileId: id })
      return ok(after as InvestorFile)
    }
    if (held.approvedBy === w.rights.userId) return forbidden()
    const set = held.approvedBy
      ? { secondLookBy: w.rights.userId, secondLookAt: w.now }
      : { approvedBy: w.rights.userId, approvedAt: w.now }
    // The next review follows the level kept (foundations 8.4). An update the holder opened to
    // change one block (`open_update`) reviews that block only: the file keeps its review date
    // (PRD 9.7, « nothing else is reset »; #958), unless it is past, or later than the level
    // kept now asks.
    const due = await nextReview(tx, held, w.now)
    const sent = await sentUpdate(tx, held)
    const ahead =
      sent?.edit && !sent.change && held.nextReviewAt
        ? held.nextReviewAt > w.now.toISOString().slice(0, 10) && held.nextReviewAt < due
          ? held.nextReviewAt
          : null
        : null
    const after = await setStatus(tx, w, held, 'approved', 'approved', {
      ...set,
      escalationState: 'none',
      nextReviewAt: ahead ?? due,
    })
    // Approval validates the blocks that waited for it.
    await tx
      .update(t.fileBlock)
      .set({ status: 'up_to_date', validatedBy: w.rights.userId, validatedAt: w.now })
      .where(
        and(
          eq(t.fileBlock.investorFileId, id),
          eq(t.fileBlock.status, 'pending_validation'),
          isNull(t.fileBlock.supersededAt),
        ),
      )
    // Her contact request is not her file's: it waits for the middle office to contact her.
    await closeTasks(tx, w, { investorFileId: id, keep: [CONTACT_TASK, ATTACH_EMAILED_TASK] })
    await afterApproval(tx, w, after)
    return ok(after)
  })
}

/** What ends or begins a review, and the escalation within it (`escalateFile`). */
const REVIEW_MARKS = [
  'file.escalated',
  'file.review_started',
  'file.review_reopened',
  'file.approved',
  'file.rejected',
]

/** The escalation of the review in progress, if compliance escalated it. */
export async function escalation(db: Database | Tx, fileId: string) {
  const [mark] = await db
    .select({
      action: t.timelineEvent.action,
      at: t.timelineEvent.occurredAt,
      by: t.timelineEvent.actorUserId,
    })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'investor_file'),
        eq(t.timelineEvent.subjectId, fileId),
        inArray(t.timelineEvent.action, REVIEW_MARKS),
      ),
    )
    .orderBy(desc(t.timelineEvent.occurredAt), desc(t.timelineEvent.seq))
    .limit(1)
  return mark?.action === 'file.escalated' ? { at: mark.at, by: mark.by } : null
}

/**
 * « Escalader » (back-office PRD, BO-41 « Escalation » [V]): the application records only
 * « Escaladé au responsable conformité », its date and its author; what follows happens outside
 * it. Staff only: the client and the adviser keep reading a file in review, and are told no
 * reason (Code monétaire et financier, L. 561-18). Once per review; the decision stays open.
 */
export async function escalateFile(
  db: Database,
  w: Writer,
  id: string,
): Promise<Outcome<InvestorFile>> {
  const refusal = await allowed(db, w, 'file.decide', id)
  if (refusal) return refusal
  return atomically(db, async (tx) => {
    const file = await lock(tx, id)
    if (file.status !== 'in_review') return wrongStatus(file.status)
    if (await escalation(tx, id)) return wrongStatus('escalated')
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: id,
      holderId: file.holderId,
      action: 'file.escalated',
      staffOnly: true,
    })
    return ok(file)
  })
}

/**
 * The level compliance keeps at the first approval (BO-41): one of the three, its reason
 * required when it differs from the level the grid proposes; recorded with both, staff only.
 * No level sent keeps the file's, under the same rule: a level apart from the grid's always has
 * its reason (back-office PRD, principle 4). An entity's grid is BO-42's (P1): its proposal is
 * the file's level, as the page says it.
 */
async function keepLevel(
  tx: Tx,
  w: Writer,
  file: InvestorFile,
  input: { level?: unknown; reason?: unknown },
): Promise<Outcome<{ file: InvestorFile; lowered: boolean }>> {
  const sent = !(input.level === undefined || input.level === null || input.level === '')
  if (sent && !(VIGILANCE as readonly unknown[]).includes(input.level)) {
    return invalid({ level: 'unknown' })
  }
  const reason = typeof input.reason === 'string' ? input.reason.trim() : ''
  if (reason.length > REASON_MAX) return invalid({ reason: 'too_long' })
  const [holder] = await tx
    .select({ personId: t.holder.personId })
    .from(t.holder)
    .where(eq(t.holder.id, file.holderId))
  const held = file.vigilanceLevel as Vigilance | null
  const proposed = holder?.personId ? (await fileRisk(tx, file)).now.proposed : held
  // No level sent: the file's, or the grid's for a file that holds none yet.
  const level = (sent ? input.level : (held ?? proposed)) as Vigilance | null
  if (proposed !== null && level !== proposed && !reason) return invalid({ reason: 'required' })
  const lowered = level !== 'enhanced' && (proposed === 'enhanced' || held === 'enhanced')
  if (level === held) {
    // The level stands: a line only when it is kept apart from the grid's, with its reason.
    if (sent && level !== proposed) await keptLine(tx, w, file, level, proposed, reason)
    return ok({ file, lowered })
  }
  const [after] = await tx
    .update(t.investorFile)
    .set({ vigilanceLevel: level })
    .where(eq(t.investorFile.id, file.id))
    .returning()
  if (sent) await keptLine(tx, w, file, level, proposed, reason)
  return ok({ file: after as InvestorFile, lowered })
}

/** `file.vigilance_kept`: the level kept beside the grid's, and why; compliance's to read. */
function keptLine(
  tx: Tx,
  w: Writer,
  file: InvestorFile,
  level: Vigilance | null,
  proposed: Vigilance | null,
  reason: string,
) {
  return record(tx, w, {
    subjectType: 'investor_file',
    subjectId: file.id,
    holderId: file.holderId,
    action: 'file.vigilance_kept',
    before: { vigilance: file.vigilanceLevel },
    after: { vigilance: level, proposed },
    reason: reason || null,
    staffOnly: true,
  })
}

/** The holder's file in the partner portal (PAR « Dossier » of the client), where `/file` is not. */
export const adviserFile = (holderId: string) => `/clients/${holderId}/dossier`

/**
 * The second gate passed: the holder's orders waiting on it move on; N4 to the adviser and to
 * those of the holder who read the file.
 */
async function afterApproval(tx: Tx, w: Writer, file: InvestorFile) {
  const place = await holderPlace(tx, file.holderId)
  // To those who read the file: a reader of the holder, or a team administrator, does not.
  const team = await clientUsers(tx, place, ['preparer', 'signatory'])
  const notice = (target: string) => ({
    code: 'N4' as const,
    subjectType: 'investor_file',
    subjectId: file.id,
    target,
  })
  await notify(tx, w, team, notice('/file'))
  // The adviser reads the file on the client's page of the partner portal (#920).
  await notify(tx, w, await adviserUsers(tx, place), notice(adviserFile(file.holderId)))
  await releaseOrders(tx, w, file)
}

/**
 * The holder's orders that waited on the file gate move on, once it is passed: an approved order
 * whose payment was matched while the gate was closed reaches `funded` now.
 */
export async function releaseOrders(tx: Tx, w: Writer, file: InvestorFile) {
  const subs = await tx
    .select()
    .from(t.subscription)
    .where(
      and(
        eq(t.subscription.holderId, file.holderId),
        inArray(t.subscription.status, ['under_review', 'kyb_in_progress', 'approved']),
      ),
    )
    .for('update')
  for (const sub of subs) {
    if (sub.status === 'approved') {
      if (!(await firstClosedGate(tx, sub, 'funded'))) {
        await move(tx, w, sub, 'funded', { action: 'funded' })
      }
    } else if (sub.status === 'kyb_in_progress') {
      if (
        (await gatePassed(tx, sub, 'investor_file')) &&
        !(await orderRequirementsOpen(tx, sub.id))
      ) {
        await move(tx, w, sub, 'compliance_approved', { action: 'compliance_approved' })
      }
    } else {
      await approveIfReady(tx, w, sub)
    }
  }
}

/**
 * Compliance asks for an item: a request to the investor or the adviser (N2). On an approved file
 * (its update due or not) the request first reopens its review (owner, 29 November 2026, S-A step 9): the earlier
 * approval no longer counts, the file is approved again from the start once answered (6.3, 8.1),
 * and the orders in progress wait on its gate, as for a periodic review.
 */
export async function requestFileInfo(
  db: Database,
  w: Writer,
  id: string,
  input: {
    subject: string
    addressee?: 'investor' | 'adviser'
    addresseeUserId?: string
    message?: string
    /**
     * BO-42 « Demander un élément » from a point of « 3. Registres »: the request is tied to
     * it, which then says that a request waits; the point stays open.
     */
    registerGapId?: string
    /**
     * BO-42 « Demander une pièce » from a report of an error of the register (D3 v219): the
     * request is tied to it; the report and its task stay open.
     */
    registryReportId?: string
    /**
     * BO-24 (#969): the day the answer is expected, a Paris day not past; absent, BO-94's default
     * (`work_queue.request_due_days`, else the reminder delay), which N12 reminds at.
     */
    dueOn?: string
    /**
     * BO-24 (#969): the item of the file asked. A piece kind opens its requirement (or takes the
     * file's own still owed of that kind); an id names an item of the file still owed. Never both.
     */
    requirementKind?: string
    requirementId?: string
  },
): Promise<Outcome<InvestorFile>> {
  const refusal = await allowed(db, w, 'file.decide', id)
  if (refusal) return refusal
  if (!input.subject?.trim()) return invalid({ subject: 'required' })
  if (input.requirementKind && input.requirementId) return invalid({ requirementKind: 'not_both' })
  if (input.dueOn !== undefined) {
    const day = new Date(`${input.dueOn}T00:00:00Z`)
    // A day the calendar has: `Date` rolls 30 February over to March.
    if (
      !ISO_DAY.test(input.dueOn) ||
      Number.isNaN(day.getTime()) ||
      day.toISOString().slice(0, 10) !== input.dueOn
    ) {
      return invalid({ dueOn: 'invalid' })
    }
    if (input.dueOn < parisDay(w.now)) return invalid({ dueOn: 'past' })
    // At most a year ahead, the parameter's own bound (D3 v209 `BO-24-dossier-etats`, state 3).
    if (input.dueOn > addDays(parisDay(w.now), LONGEST_DUE)) return invalid({ dueOn: 'too_far' })
  }
  return atomically(db, async (tx) => {
    let file = await lock(tx, id)
    // A restricted file waits on its update, which reopens it; a draft or submitted one is not
    // yet in compliance's hands.
    // A company file's report its adviser passed on (#1247) is answered while its representative
    // holds the file: its piece is asked of the adviser, and the file is not reopened.
    const company = input.registryReportId
      ? await companyReport(tx, id, input.registryReportId)
      : false
    const reopens = !company && (file.status === 'approved' || file.status === 'update_due')
    if (
      !reopens &&
      !['in_review', 'info_requested'].includes(file.status) &&
      !(company && SUBMITTABLE.includes(file.status))
    ) {
      return wrongStatus(file.status)
    }
    // A report's piece is asked of the team that sent it, which reads the request beside it; a
    // company report's, of the adviser who passed it on (D1 suite v64 4 a).
    if (input.registryReportId && input.addressee === 'adviser' && !company)
      return invalid({ addressee: 'team_only' })
    if (company && input.addressee !== 'adviser') return invalid({ addressee: 'adviser_only' })
    const place = await holderPlace(tx, file.holderId)
    const candidates =
      input.addressee === 'adviser'
        ? await adviserUsers(tx, place)
        : await clientUsers(tx, place, ['preparer', 'signatory'])
    const userId = input.addresseeUserId ?? candidates[0]
    if (!userId || !candidates.includes(userId)) return invalid({ addressee: 'unknown' })
    // The point a request answers: an open one of the file's latest consultation.
    const gap = input.registerGapId
      ? (await openGaps(tx, id)).find((g) => g.id === input.registerGapId)
      : undefined
    if (input.registerGapId && !gap) return invalid({ registerGapId: 'unknown' })
    const report = input.registryReportId
      ? await reportForRequest(tx, id, input.registryReportId)
      : null
    if (input.registryReportId && !report) return invalid({ registryReportId: 'unknown' })
    const item = await itemAsked(tx, w, file, userId, input)
    if ('error' in item) return item.error
    if (reopens) {
      // Staff only, as a review reopened by a match (auth ADR): the holder reads the request.
      file = await setStatus(tx, w, file, 'in_review', 'review_reopened', NO_APPROVAL, null, true)
      await openTask(tx, w, { kind: 'review_file', role: 'compliance', investorFileId: id })
    }
    const dueOn = input.dueOn ?? addDays(parisDay(w.now), await requestDueDays(tx))
    const [request] = await tx
      .insert(t.request)
      .values({
        investorFileId: id,
        requirementId: item.id,
        subject: input.subject.trim(),
        addresseeUserId: userId,
        addresseeRole: input.addressee ?? 'investor',
        createdBy: w.rights.userId,
        dueOn,
        dueByDefault: input.dueOn === undefined,
        createdAt: w.now,
      })
      .returning({ id: t.request.id })
    // The item asked is due when its request is (INV-61 « Avant le … », #721 point 28.2).
    if (item.id) {
      await tx
        .update(t.requirement)
        .set({ dueOn, updatedAt: w.now })
        .where(eq(t.requirement.id, item.id))
    }
    if (gap) {
      await tx
        .update(t.registerGap)
        .set({ requestId: request?.id as string })
        .where(eq(t.registerGap.id, gap.id))
    }
    if (report) await tieRequest(tx, w, file, report, request?.id as string)
    if (input.message?.trim()) {
      await tx.insert(t.requestMessage).values({
        requestId: request?.id as string,
        authorUserId: w.rights.userId,
        body: input.message.trim(),
        createdAt: w.now,
      })
    }
    await notify(tx, w, [userId], {
      code: 'N2',
      subjectType: 'request',
      subjectId: request?.id as string,
      target: input.addressee === 'adviser' ? adviserFile(file.holderId) : '/file',
    })
    // A company file with its representative stays where it is: it leaves for review by its
    // representative's signature alone (`signCompanyFile`), never by a request answered.
    if (company && SUBMITTABLE.includes(file.status)) return ok(file)
    return ok(await setStatus(tx, w, file, 'info_requested', 'info_requested'))
  })
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/

/** The longest a request may wait, in calendar days: BO-94's bound of its default delay. */
const LONGEST_DUE = 365

/**
 * BO-94 « File de travail », « default due date of a request » (PRD 30, BO-94; #969): days after
 * today a file's request is due when BO-24 gives no date. Absent, the reminder delay in force
 * (`work_queue.reminder_days`' `remind`), so that a request is reminded when it was before.
 */
export const REQUEST_DUE_PARAMETER = 'work_queue.request_due_days'

export async function requestDueDays(tx: Tx): Promise<number> {
  const [row] = await tx
    .select({ value: t.parameter.value })
    .from(t.parameter)
    .where(eq(t.parameter.key, REQUEST_DUE_PARAMETER))
  const v = row?.value
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= LONGEST_DUE
    ? v
    : (await delays(tx)).remind
}
/**
 * BO-24 on a file (D3 v209 `BO-24-dossier-etats`, #972): what an empty « Échéance » gives, for
 * its help (« Sans date : dans 7 jours, le 19/11/2026 »): BO-94's delay in force and the day it
 * gives today. The back office's to read, whoever may change the parameter.
 */
export async function requestDueDefault(
  db: Database,
  w: Writer,
): Promise<Outcome<{ days: number; dueOn: string }>> {
  if (w.rights.audience !== 'backoffice' || w.rights.staffRoles.length === 0) return notFound()
  const days = await requestDueDays(db as unknown as Tx)
  return ok({ days, dueOn: addDays(parisDay(w.now), days) })
}

/** The item states a request may still ask: not yet given, or given and turned down. */
const OWED = ['requested', 'rejected', 'expired'] as const

/** `day` plus `n` calendar days, as an ISO day. */
function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/**
 * BO-24's item (#969): the requirement a request of the file asks, or none for a free subject.
 * A kind takes the file's item of that kind still owed, else opens one (`requested`, asked of
 * the request's addressee, rule `manual`, as `addRequirement`), with its line; an id must name
 * an item of this file still owed.
 */
async function itemAsked(
  tx: Tx,
  w: Writer,
  file: InvestorFile,
  userId: string,
  input: {
    subject: string
    addressee?: 'investor' | 'adviser'
    requirementKind?: string
    requirementId?: string
  },
): Promise<{ id: string | null } | { error: ReturnType<typeof invalid> }> {
  if (input.requirementId) {
    const [owed] = await tx
      .select({ id: t.requirement.id, role: t.requirement.addresseeRole })
      .from(t.requirement)
      .where(
        and(
          eq(t.requirement.id, input.requirementId),
          eq(t.requirement.investorFileId, file.id),
          inArray(t.requirement.status, [...OWED]),
        ),
      )
    if (!owed) return { error: invalid({ requirementId: 'unknown_or_decided' }) }
    // The item is asked of the same side as the request: the adviser's, or the holder's.
    if ((owed.role === 'adviser') !== (input.addressee === 'adviser')) {
      return { error: invalid({ requirementId: 'other_addressee' }) }
    }
    return { id: owed.id }
  }
  const kind = input.requirementKind
  if (!kind) return { id: null }
  const known = new Set([...DEFAULT_RULES, ...(await rulesInForce(tx))].map((r) => r.kind))
  if (!known.has(kind)) return { error: invalid({ requirementKind: 'unknown' }) }
  const [holder] = await tx
    .select({ type: t.holder.type })
    .from(t.holder)
    .where(eq(t.holder.id, file.holderId))
  const role =
    input.addressee === 'adviser'
      ? 'adviser'
      : holder?.type === 'legal_entity'
        ? 'lp_preparer'
        : 'investor'
  // The same item already asked of the same person, still `requested`, is the one opened: a
  // second would ask her twice the same piece.
  const [same] = await tx
    .select({ id: t.requirement.id })
    .from(t.requirement)
    .where(
      and(
        eq(t.requirement.investorFileId, file.id),
        eq(t.requirement.kind, kind),
        eq(t.requirement.status, 'requested'),
        eq(t.requirement.addresseeUserId, userId),
        eq(t.requirement.addresseeRole, role),
      ),
    )
    .orderBy(asc(t.requirement.createdAt))
    .limit(1)
  if (same) return { id: same.id }
  const [row] = await tx
    .insert(t.requirement)
    .values({
      investorFileId: file.id,
      kind,
      ruleCode: 'manual',
      addresseeUserId: userId,
      addresseeRole: role,
      createdAt: w.now,
    })
    .returning({ id: t.requirement.id })
  if (!row) throw new Error('requirement not created')
  await record(tx, w, {
    subjectType: 'requirement',
    subjectId: row.id,
    holderId: file.holderId,
    action: 'requirement.added',
    after: { kind, by: 'request' },
    // The reason the holder reads beside the item: the request's subject.
    reason: input.subject.trim(),
  })
  return { id: row.id }
}

export async function rejectFile(
  db: Database,
  w: Writer,
  id: string,
  input: { reason: string; sharedReason: string },
): Promise<Outcome<InvestorFile>> {
  const refusal = await allowed(db, w, 'file.decide', id)
  if (refusal) return refusal
  if (!input.reason?.trim()) return invalid({ reason: 'required' })
  const shared = input.sharedReason?.trim() || null
  return atomically(db, async (tx) => {
    // Two texts for a refusal (back-office PRD, principle 6): the shared one is a reason BO-94
    // lists, in French or in English, never free text (D3 v191 `BO-41-refus-motifs-etats`).
    // With none listed, the refusal waits for one (asked of the owner, D3 v191 state 2).
    if (!shared) return invalid({ sharedReason: 'required' })
    const listed = (await refusalSettings(tx)).shareable
    if (!listed.some((r) => r.fr === shared || r.en === shared)) {
      return invalid({ sharedReason: 'not_listed' })
    }
    const file = await lock(tx, id)
    if (!['in_review', 'info_requested'].includes(file.status)) return wrongStatus(file.status)
    const after = await setStatus(
      tx,
      w,
      file,
      'rejected',
      'rejected',
      { rejectionReasonInternal: input.reason.trim(), rejectionReasonShared: shared },
      shared,
    )
    await closeTasks(tx, w, { investorFileId: id, keep: [CONTACT_TASK, ATTACH_EMAILED_TASK] })
    if (file.isCurrent === 'yes') {
      await rejectSignedOrders(tx, w, file.holderId, { reason: input.reason, sharedReason: shared })
      await holdPaperForms(tx, w, file.holderId)
      // A firm's company refused: an early representative's grant ends with the narrow rule (#1245).
      await revokeUnfounded(tx, w, file.holderId)
    }
    return ok(after)
  })
}

/** An order's statuses once signed and before it is funded: retail, then institutional. */
// Retail only: whether an entity's file refused refuses its institutional orders is asked of the
// owner (#153).
// Read when called: `payments/service` and this module import each other (through the reading
// of a piece), so `METHOD_OPEN` is not yet bound while this module is first evaluated.
const signedUnfunded = (): readonly string[] => METHOD_OPEN
/** The lines a signature writes: one signed online or on paper. */
const SIGNATURES = ['subscription.signed', 'subscription.signed_offline']

/**
 * Whether an order was ever signed: its signature stands (`signedAt`), or it was set aside by a
 * change after the signature (the form to sign again), its line still in the timeline.
 */
async function signedOnce(tx: Tx, sub: { id: string; signedAt: Date | null }) {
  if (sub.signedAt) return true
  const [line] = await tx
    .select({ id: t.timelineEvent.id })
    .from(t.timelineEvent)
    .where(and(eq(t.timelineEvent.subjectId, sub.id), inArray(t.timelineEvent.action, SIGNATURES)))
    .limit(1)
  return Boolean(line)
}

/**
 * The holder's current file refused: each order signed once and not yet funded is refused too,
 * with the file's reasons, and nothing is asked for it (investor PRD, edge cases; the product
 * owner, 2026-11-29: « l'ordre passe à « refusé » et aucun virement n'est demandé »). As at any
 * refusal, a payment expected is cancelled, one received is refunded, and the mandate and a
 * debit above the threshold end (`refundPayments`). The file is locked first, then each order.
 * An order never signed is left in its journey: it cannot pass the gate of its file. An
 * institutional order is left as it is.
 */
async function rejectSignedOrders(
  tx: Tx,
  w: Writer,
  holderId: string,
  reasons: { reason: string; sharedReason: string },
) {
  // The orders after the file, in the order of their ids.
  const orders = await tx
    .select({ id: t.subscription.id })
    .from(t.subscription)
    .where(eq(t.subscription.holderId, holderId))
    .orderBy(asc(t.subscription.id))
  for (const { id } of orders) {
    const [sub] = await tx
      .select()
      .from(t.subscription)
      .where(eq(t.subscription.id, id))
      .for('update')
    if (!sub || !signedUnfunded().includes(sub.status) || !(await signedOnce(tx, sub))) continue
    const rejected = await move(tx, w, sub, 'rejected', {
      action: 'rejected',
      reason: reasons.sharedReason,
      set: {
        rejectionReasonInternal: reasons.reason.trim(),
        rejectionReasonShared: reasons.sharedReason,
      },
      said: { cause: 'file_rejected' },
    })
    await refundPayments(tx, w, rejected)
  }
}

/**
 * The holder's current file refused: a paper form still waiting on one of their orders is never
 * recorded (D3 v211 `BO-21-papier-dossier-refuse`, #1009). Its line says so, its task « Enregistrer
 * une signature papier » closes, and the middle office's « Décider des ordres ouverts » opens on
 * the order, which keeps its status: refusing it is the usual decision. With no form waiting, its
 * online signature closes (D3 v217, #1061): its own line, the same task.
 */
async function holdPaperForms(tx: Tx, w: Writer, holderId: string) {
  const orders = await tx
    .select()
    .from(t.subscription)
    .where(
      and(eq(t.subscription.holderId, holderId), eq(t.subscription.status, 'awaiting_signature')),
    )
    .orderBy(asc(t.subscription.id))
  for (const sub of orders) {
    const waiting = await paperWaiting(tx, sub)
    if (!waiting) {
      // Once: a form held, or a signature closed, by an earlier refusal of this round stays so.
      const [ended] = await tx
        .select({ id: t.timelineEvent.id })
        .from(t.timelineEvent)
        .where(
          and(
            eq(t.timelineEvent.subjectType, 'subscription'),
            eq(t.timelineEvent.subjectId, sub.id),
            inArray(t.timelineEvent.action, [PAPER_HELD, SIGNATURE_CLOSED]),
            gte(t.timelineEvent.occurredAt, sub.statusChangedAt),
          ),
        )
        .limit(1)
      if (ended) continue
      await record(tx, w, {
        subjectType: 'subscription',
        subjectId: sub.id,
        holderId,
        action: SIGNATURE_CLOSED,
        after: { cause: 'file_rejected' },
      })
      await openTask(tx, w, {
        kind: DECIDE_ORDERS_TASK,
        role: 'middle_office',
        subscriptionId: sub.id,
      })
      continue
    }
    await record(tx, w, {
      subjectType: 'subscription',
      subjectId: sub.id,
      holderId,
      action: PAPER_HELD,
      after: {
        formDocumentId: waiting.formDocumentId,
        mandateDocumentId: waiting.mandateDocumentId,
        cause: 'file_rejected',
      },
    })
    await closeTasks(tx, w, { subscriptionId: sub.id, kind: RECORD_PAPER_TASK })
    // A question on the scans waits for nothing more: the form will never be recorded.
    await endPaperRequests(tx, w, sub, 'file_rejected')
    await openTask(tx, w, {
      kind: DECIDE_ORDERS_TASK,
      role: 'middle_office',
      subscriptionId: sub.id,
    })
  }
}

/** When the last open request of a file is answered, it returns to review. */
export async function resumeFileAfterRequests(tx: Tx, w: Writer, fileId: string): Promise<void> {
  const file = await lock(tx, fileId)
  if (file.status !== 'info_requested') return
  const open = await tx
    .select({ id: t.request.id })
    .from(t.request)
    .where(and(eq(t.request.investorFileId, fileId), eq(t.request.status, 'open')))
  if (open.length > 0) return
  await setStatus(tx, w, file, 'in_review', 'info_received')
  await notify(tx, w, await staffUsers(tx, 'compliance'), {
    code: 'OWNER',
    subjectType: 'investor_file',
    subjectId: fileId,
    target: `/files/${fileId}`,
  })
}

/**
 * Compliance clears or confirms a possible match, always with a reason (8.2). A confirmed hit
 * raises the file to enhanced vigilance, so its approval needs a second look (8.1).
 */
export async function decideHit(
  db: Database,
  w: Writer,
  hitId: string,
  decision: 'cleared' | 'confirmed',
  reason: string,
): Promise<Outcome<typeof t.screeningHit.$inferSelect>> {
  const [hit] = await db
    .select({ fileId: t.screeningRun.investorFileId })
    .from(t.screeningHit)
    .innerJoin(t.screeningRun, eq(t.screeningRun.id, t.screeningHit.runId))
    .where(eq(t.screeningHit.id, hitId))
  if (!hit?.fileId) return notFound()
  const refusal = await allowed(db, w, 'screening.decide', hit.fileId)
  if (refusal) return refusal
  if (!reason?.trim()) return invalid({ reason: 'required' })
  const fileId = hit.fileId
  return atomically(db, async (tx) => {
    const file = await lock(tx, fileId)
    const [after] = await tx
      .update(t.screeningHit)
      .set({ decision, reason: reason.trim(), decidedBy: w.rights.userId, decidedAt: w.now })
      .where(and(eq(t.screeningHit.id, hitId), eq(t.screeningHit.decision, 'pending')))
      .returning()
    if (!after) return wrongStatus('decided')
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: fileId,
      holderId: file.holderId,
      action: `screening.${decision}`,
      after: { hitId },
      reason: reason.trim(),
      staffOnly: true,
    })
    if (decision === 'confirmed' && file.vigilanceLevel !== 'enhanced') {
      await tx
        .update(t.investorFile)
        .set({ vigilanceLevel: 'enhanced' })
        .where(eq(t.investorFile.id, fileId))
      await record(tx, w, {
        subjectType: 'investor_file',
        subjectId: fileId,
        holderId: file.holderId,
        action: 'file.vigilance_raised',
        before: { vigilance: file.vigilanceLevel },
        after: { vigilance: 'enhanced' },
        staffOnly: true,
      })
    }
    const pending = await tx
      .select({ id: t.screeningHit.id })
      .from(t.screeningHit)
      .innerJoin(t.screeningRun, eq(t.screeningRun.id, t.screeningHit.runId))
      .where(and(eq(t.screeningRun.investorFileId, fileId), eq(t.screeningHit.decision, 'pending')))
    if (pending.length === 0) {
      await closeTasks(tx, w, { investorFileId: fileId, kind: 'screening_hit' })
    }
    if (file.status === 'approved' && decision === 'confirmed') {
      // A confirmed match on an approved file reopens its review (foundations 8.4).
      // Staff only: the holder is not told of a match (no tipping-off).
      // The earlier approval no longer counts: two compliance users approve again (8.1).
      await setStatus(tx, w, file, 'in_review', 'review_reopened', NO_APPROVAL, reason.trim(), true)
      await openTask(tx, w, { kind: 'review_file', role: 'compliance', investorFileId: fileId })
    } else if (file.status === 'approved' && pending.length === 0) {
      // The run of a new subscription is decided: the orders waiting on it move on, retail
      // and institutional alike.
      await releaseOrders(tx, w, file)
    }
    return ok(after)
  })
}

// ---------------------------------------------------------------------------------------------
// Requirements (6.3): each item has its own status; waived by compliance only, with a reason.

type RequirementDecision = 'accept' | 'reject' | 'waive'

/** What a refusal adds to its reason (D3 v123): the message to the provider, a note of staff. */
export type RefusalInput = { message?: string | null; comment?: string | null }

const NOTE_MAX = 2000

/**
 * Accepts, refuses or waives an item. A refusal (D3 v123) gives one of the panel's eight reasons
 * (`reason`), the message to whoever provided the piece and an internal comment; it opens a
 * request to that person, with the message, besides the notification. A `reason` that is not one
 * of the eight is refused (400, `reason: 'unknown'`, #322).
 */
export async function decideRequirement(
  db: Database,
  w: Writer,
  requirementId: string,
  decision: RequirementDecision,
  reason?: string,
  refusal: RefusalInput = {},
  /** Asked when the decision submits an entity's file (`submitIfSettled`), outside the transaction. */
  screening: ScreeningProvider = DEMO_PROVIDER,
): Promise<Outcome<typeof t.requirement.$inferSelect>> {
  const [req] = await db.select().from(t.requirement).where(eq(t.requirement.id, requirementId))
  if (!req) return notFound()
  const on = req.investorFileId
    ? target(req.investorFileId)
    : { kind: 'subscription' as const, id: req.subscriptionId as string }
  // A waiver the team asked is compliance's either way (#721 point 28.3): refusing it is part
  // of deciding the waiver, on an order's item too.
  const right: Action =
    decision === 'waive' || req.status === 'waiver_requested'
      ? 'requirement.waive'
      : req.investorFileId
        ? 'file.decide'
        : 'subscription.check'
  const decisionAllowed = await authorize(db, w.rights, right, on)
  if (!decisionAllowed.allowed) return decisionAllowed.status === 404 ? notFound() : forbidden()
  // INV-66's section « à revoir » (its declared payer no longer stands): its review is withdrawn
  // until the section is sent again (v46 2, core's point).
  if (req.investorFileId && (FUNDS_SECTION_KINDS as readonly string[]).includes(req.kind)) {
    const [file] = await db
      .select()
      .from(t.investorFile)
      .where(eq(t.investorFile.id, req.investorFileId))
    if (file && (await fundsHeldItems(db, file, w.now)).has(req.id))
      return wrongStatus('section_to_review')
  }
  if (decision !== 'accept' && !reason?.trim()) return invalid({ reason: 'required' })
  // A waiver's reason stays in the file: 2 000 characters at most (D3 v210 state 3).
  if (decision === 'waive' && (reason?.trim().length ?? 0) > NOTE_MAX)
    return invalid({ reason: 'too_long' })
  // A refusal names one of the panel's codes; another is refused, never read as « Autre » (#322).
  if (decision === 'reject' && !isRefusalReason(reason)) return invalid({ reason: 'unknown' })
  const code = decision === 'reject' && isRefusalReason(reason) ? reason : null
  // The panel prefills the message of seven reasons, which the screens can say by their code;
  // « Autre » has no prefill: its message is required (D3 v123).
  const message = decision !== 'reject' ? null : refusal.message?.trim() || null
  const comment = decision === 'reject' ? refusal.comment?.trim() || null : null
  if (decision === 'reject') {
    const fields: Record<string, string> = {}
    if (code === 'other' && !message) fields.message = 'required'
    else if (message && message.length > NOTE_MAX) fields.message = 'too_long'
    if (comment && comment.length > NOTE_MAX) fields.comment = 'too_long'
    if (Object.keys(fields).length > 0) return invalid(fields)
  }
  return askedOutside(screening, (asked) =>
    atomically(db, async (tx) => {
      const around = await lockAround(tx, req)
      const [locked] = await tx
        .select()
        .from(t.requirement)
        .where(eq(t.requirement.id, requirementId))
        .for('update')
      if (!locked || ['accepted', 'waived'].includes(locked.status)) {
        return wrongStatus(locked?.status ?? 'missing')
      }
      // The right was chosen from the status read before the lock: changed since, decide again.
      if (locked.status !== req.status) return wrongStatus(locked.status)
      // INV-61 « Non applicable » (#721 point 28.3): compliance waives the item, or refuses the
      // waiver, which asks the item again with its message; there is no piece to accept.
      if (locked.status === 'waiver_requested') {
        if (decision === 'accept') return wrongStatus(locked.status)
        if (decision === 'reject') return refuseWaiver(tx, w, locked, message)
      }
      if (decision === 'accept' && !locked.documentId && locked.status !== 'received') {
        return wrongStatus(locked.status)
      }
      const status =
        decision === 'accept' ? 'accepted' : decision === 'reject' ? 'rejected' : 'waived'
      const holderId = await holderOfItem(tx, locked)
      const provider =
        decision === 'reject' && holderId ? await providerOf(tx, locked, holderId) : null
      const [after] = await tx
        .update(t.requirement)
        .set({
          status,
          // The message is the provider's to read: on the item, the holder's side reads it only
          // when it is theirs; an adviser's is in the request alone (« au nom de … »).
          rejectionReason: provider?.role === 'adviser' ? null : message,
          rejectionCode: code,
          rejectionComment: comment,
          waivedReason: decision === 'waive' ? (reason as string).trim() : null,
          decidedBy: w.rights.userId,
          decidedAt: w.now,
        })
        .where(eq(t.requirement.id, requirementId))
        .returning()
      // Foundations 11.1, rule 3: the reading's proposal for this piece, confirmed as it was.
      const reading = (await readingsOf(tx as unknown as Database, [locked], w.now)).get(locked.id)
      const confirmed =
        reading?.state === 'proposed' &&
        reading.decision === decision &&
        (decision === 'accept' || reading.reason === code)
      await record(tx, confirmed ? { ...w, source: 'ai_proposal_accepted' } : w, {
        subjectType: 'requirement',
        subjectId: requirementId,
        action: `requirement.${status}`,
        before: { status: locked.status },
        after: code ? { status, code } : { status },
        reason:
          decision === 'reject'
            ? provider?.role === 'adviser'
              ? null
              : message
            : (reason?.trim() ?? null),
      })
      // The internal comment of a refusal is kept, for the back office only.
      if (comment) {
        await record(tx, w, {
          subjectType: 'requirement',
          subjectId: requirementId,
          holderId,
          action: 'requirement.rejection_noted',
          after: { code, comment },
          staffOnly: true,
        })
      }
      if (decision === 'reject' && holderId) {
        await askAgain(tx, w, locked, holderId, provider, message)
      } else if (decision !== 'reject') {
        await closeRefusalRequests(tx, w, locked, { how: status as 'accepted' | 'waived' })
      }
      if (locked.status === 'waiver_requested') await closeWaiverTask(tx, w, locked)
      if (decision !== 'reject') await submitIfSettled(tx, w, around, asked)
      // The last item of an institutional order in KYB, its file approved: the order goes on.
      if (decision !== 'reject' && locked.subscriptionId) {
        const [sub] = await tx
          .select()
          .from(t.subscription)
          .where(eq(t.subscription.id, locked.subscriptionId))
          .for('update')
        if (
          sub?.status === 'kyb_in_progress' &&
          (await gatePassed(tx, sub, 'investor_file')) &&
          !(await orderRequirementsOpen(tx, sub.id))
        ) {
          await move(tx, w, sub, 'compliance_approved', { action: 'compliance_approved' })
        }
      }
      return ok(after as typeof t.requirement.$inferSelect)
    }),
  )
}

/** INV-61 « Non applicable » (#721 point 28.3): the team's ask, and compliance's task for it. */
export const WAIVER_REQUESTED = 'requirement.waiver_requested'
export const WAIVER_TASK = 'decide_waiver_request'

/**
 * Compliance refuses a waiver the team asked (#721 point 28.3): the item is asked again
 * (`requested`), and its message goes to whoever asked the waiver by the item's request, as a
 * refused piece's does (D3 v123). The task ends once no other waiver of the file waits.
 */
async function refuseWaiver(
  tx: Tx,
  w: Writer,
  locked: typeof t.requirement.$inferSelect,
  message: string | null,
): Promise<Outcome<typeof t.requirement.$inferSelect>> {
  if (!message) return invalid({ message: 'required' })
  const holderId = await holderOfItem(tx, locked)
  const [after] = await tx
    .update(t.requirement)
    // Asked again: no piece on it (an expired one stays a document, no longer the item's).
    .set({ status: 'requested', waiverRequestReason: null, documentId: null, updatedAt: w.now })
    .where(eq(t.requirement.id, locked.id))
    .returning()
  await record(tx, w, {
    subjectType: 'requirement',
    subjectId: locked.id,
    holderId,
    action: 'requirement.waiver_refused',
    before: { status: locked.status },
    after: { status: 'requested' },
    reason: message,
  })
  const [asked] = await tx
    .select({ by: t.timelineEvent.actorUserId })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'requirement'),
        eq(t.timelineEvent.subjectId, locked.id),
        eq(t.timelineEvent.action, WAIVER_REQUESTED),
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  if (holderId) {
    const provider = asked?.by
      ? {
          userId: asked.by,
          role: locked.addresseeRole === 'lp_preparer' ? 'lp_preparer' : 'investor',
        }
      : await providerOf(tx, locked, holderId)
    await askAgain(tx, w, locked, holderId, provider, message)
  }
  await closeWaiverTask(tx, w, locked)
  return ok(after as typeof t.requirement.$inferSelect)
}

/** Compliance's task for the team's waivers, once none of the file or order waits any more. */
async function closeWaiverTask(tx: Tx, w: Writer, item: typeof t.requirement.$inferSelect) {
  const [other] = await tx
    .select({ id: t.requirement.id })
    .from(t.requirement)
    .where(
      and(
        item.investorFileId
          ? eq(t.requirement.investorFileId, item.investorFileId)
          : eq(t.requirement.subscriptionId, item.subscriptionId as string),
        eq(t.requirement.status, 'waiver_requested'),
      ),
    )
    .limit(1)
  if (other) return
  await closeTasks(tx, w, {
    kind: WAIVER_TASK,
    ...(item.investorFileId
      ? { investorFileId: item.investorFileId }
      : { subscriptionId: item.subscriptionId as string }),
  })
}

/** The holder an item is about: its file's, or its order's. */
async function holderOfItem(tx: Tx, item: typeof t.requirement.$inferSelect) {
  const [row] = item.investorFileId
    ? await tx
        .select({ id: t.investorFile.holderId })
        .from(t.investorFile)
        .where(eq(t.investorFile.id, item.investorFileId))
    : await tx
        .select({ id: t.subscription.holderId })
        .from(t.subscription)
        .where(eq(t.subscription.id, item.subscriptionId as string))
  return row?.id ?? null
}

/**
 * D3 v123: a refused piece is asked again of whoever provided it, by a request that carries the
 * message (N3). A piece refused again while that request is open adds to it: one thread a piece.
 * Without a provider (nobody of the team left), the item's addressee is told, as before.
 */
async function askAgain(
  tx: Tx,
  w: Writer,
  item: typeof t.requirement.$inferSelect,
  holderId: string,
  provider: { userId: string; role: string } | null,
  message: string | null,
): Promise<void> {
  const notice = (userId: string, role: string) =>
    notify(tx, w, [userId], {
      code: 'N3',
      subjectType: 'requirement',
      subjectId: item.id,
      target:
        role === 'adviser'
          ? `/clients/${holderId}`
          : item.investorFileId
            ? '/file'
            : `/subscriptions/${item.subscriptionId}`,
    })
  if (!provider) {
    if (item.addresseeUserId) await notice(item.addresseeUserId, item.addresseeRole ?? 'investor')
    return
  }
  const [open] = await tx
    .select({ id: t.request.id })
    .from(t.request)
    .where(
      and(
        eq(t.request.requirementId, item.id),
        eq(t.request.templateKey, REFUSAL_REQUEST),
        eq(t.request.addresseeUserId, provider.userId),
        eq(t.request.status, 'open'),
      ),
    )
    .for('update')
  const requestId =
    open?.id ??
    (
      await tx
        .insert(t.request)
        .values({
          investorFileId: item.investorFileId,
          subscriptionId: item.subscriptionId,
          requirementId: item.id,
          templateKey: REFUSAL_REQUEST,
          subject: item.kind,
          addresseeUserId: provider.userId,
          addresseeRole: provider.role,
          createdBy: w.rights.userId,
          createdAt: w.now,
        })
        .returning({ id: t.request.id })
    )[0]?.id
  if (!requestId) return
  if (message) {
    await tx.insert(t.requestMessage).values({
      requestId,
      authorUserId: w.rights.userId,
      body: message,
      createdAt: w.now,
    })
  }
  if (!open) {
    await record(tx, w, {
      subjectType: 'request',
      subjectId: requestId,
      holderId,
      action: 'request.opened',
      after: {
        requirementId: item.id,
        ...(item.subscriptionId ? { subscriptionId: item.subscriptionId } : {}),
        addressee: provider.role,
      },
    })
  }
  await notice(provider.userId, provider.role)
}
