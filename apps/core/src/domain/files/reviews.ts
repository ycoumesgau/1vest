import {
  and,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lte,
  max,
  not,
  or,
  type SQL,
} from 'drizzle-orm'
import { authorize } from '../access/authorize'
import { purgeExpiredConversations } from '../assistant/conversations'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { reportOpen } from '../institutional/company-review'
import {
  atomically,
  forbidden,
  gateClosed,
  invalid,
  notFound,
  type Outcome,
  ok,
  wrongStatus,
} from '../outcome'
import { accountChanged } from '../payments/account'
import { accountOf } from '../payments/mandate'
import { clearDueDebits, turnDroppedAccounts } from '../payments/service'
import { queueDueSpotChecks } from '../remuneration/spot-checks'
import { adviserUsers, clientUsers, holderPlace } from '../subscriptions/people'
import { tellLateTasks } from '../work/late-tasks'
import { remindOwners } from '../work/reminders'
import { closeTasks, notify, openTask, record, type Tx, type Writer } from '../write'
import { awaitsCode } from './awaits-code'
import { ACCOUNT_TASK } from './blocks'
import { unchangedAtReview } from './cancel-update'
import { recheckRegistry } from './registry-recheck'
import { nextReminderAt, signatoryOf } from './remind'
import type { ScreeningProvider } from './screening'
import { RESCREEN_DEFAULT, RESCREEN_PARAMETER, scheduledScreening } from './screening-monitor'
import { type InvestorFile, NO_APPROVAL, nextReview } from './service'
import { holderInPerson, openUpdate } from './update'

/**
 * Keeping the file up to date (foundations 6.3, 8.4): `approved` → `update_due` when the review
 * date is reached; then back to `approved` on a "nothing has changed" confirmation at low or
 * standard risk, or to `in_review`. When nobody answers: a reminder to the investor, then the
 * adviser, then a restriction of new operations proposed to compliance, who decides it
 * (`restricted`) or not, with a reason (BO-45: "the restriction is never automatic"), then a
 * compliance review. The final
 * decision is always a compliance user's. Blocks age to `due_soon` and `overdue`; an expired
 * accepted item becomes `expired` and is asked again at the next contact, without blocking at
 * standard risk. Screening also runs on a schedule (8.2).
 */
export const ESCALATION_PARAMETER = 'compliance.escalation_days'
export const ESCALATION_DEFAULT = { remind: 15, adviser: 30, restrict: 60, review: 90 }
/** The compliance task of a proposed restriction (BO-45). */
export const RESTRICTION_TASK = 'decide_restriction'
export { RESCREEN_DEFAULT, RESCREEN_PARAMETER }

/** Investor PRD, parameters: an identity document is flagged three months before it expires. */
const DUE_SOON_DAYS = 90

const day = (d: Date) => d.toISOString().slice(0, 10)
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000)
const daysBetween = (from: string, to: string) =>
  Math.floor((Date.parse(to) - Date.parse(from)) / 86_400_000)

async function parameter<T>(tx: Tx, key: string, fallback: T): Promise<T> {
  const [row] = await tx
    .select({ value: t.parameter.value })
    .from(t.parameter)
    .where(eq(t.parameter.key, key))
  return (row?.value as T | undefined) ?? fallback
}

async function setFile(
  tx: Tx,
  w: Writer,
  file: InvestorFile,
  set: Partial<typeof t.investorFile.$inferInsert>,
  action: string,
  staffOnly = false,
  reason: string | null = null,
  extra: Record<string, unknown> = {},
) {
  const [after] = await tx
    .update(t.investorFile)
    .set(set)
    .where(eq(t.investorFile.id, file.id))
    .returning()
  await record(tx, w, {
    subjectType: 'investor_file',
    subjectId: file.id,
    holderId: file.holderId,
    action: `file.${action}`,
    before: { status: file.status, escalation: file.escalationState },
    after: { status: after?.status, escalation: after?.escalationState, ...extra },
    staffOnly,
    reason,
  })
  return after as InvestorFile
}

const holderTeam = async (tx: Tx, holderId: string) =>
  clientUsers(tx, await holderPlace(tx, holderId), ['preparer', 'signatory'])

export type ScheduleReport = {
  updatesDue: number
  escalated: number
  blocksAged: number
  requirementsExpired: number
  screened: number
  reminded: number
  ownersEscalated: number
  debitsCleared: number
  /** Claire's conversations past their retention, deleted (#454). */
  conversationsPurged: number
  /** Checks « Contrôler par sondage » whose date came: their task opened. */
  spotChecksDue: number
  /** Register extracts saved while the register did not answer, compared since (#1312). */
  registryRechecked?: number
}

/**
 * The daily run: review dates, escalation, ageing of blocks and items, scheduled screening, the
 * reminders of owners who do not act, the debits whose clearing delay has passed. Run
 * by the platform's schedule, or by an administrator from the back office in the demo. Written
 * with the source `system`, the administrator as actor.
 */
export async function runFileSchedule(
  db: Database,
  w: Writer,
  provider?: ScreeningProvider,
): Promise<Outcome<ScheduleReport>> {
  const decision = await authorize(db, w.rights, 'schedule.run', { kind: 'house' })
  if (!decision.allowed) return notFound()
  const sys: Writer = { ...w, source: 'system', onBehalfOfHolderId: null }
  const today = day(w.now)
  let every = RESCREEN_DEFAULT
  const done = await atomically(db, async (tx) => {
    const report: ScheduleReport = {
      updatesDue: 0,
      escalated: 0,
      blocksAged: 0,
      requirementsExpired: 0,
      screened: 0,
      reminded: 0,
      ownersEscalated: 0,
      debitsCleared: 0,
      conversationsPurged: 0,
      spotChecksDue: 0,
    }
    // 1. Review date reached: the file needs an update (N11, E8).
    const due = await tx
      .select()
      .from(t.investorFile)
      .where(
        and(
          eq(t.investorFile.isCurrent, 'yes'),
          eq(t.investorFile.status, 'approved'),
          lte(t.investorFile.nextReviewAt, today),
        ),
      )
      .for('update')
    for (const file of due) {
      // Its items are asked by the update itself (`submitFile`), not here: a "nothing has
      // changed" confirmation stays possible (8.4, rule 1).
      await setFile(tx, sys, file, { status: 'update_due', escalationState: 'none' }, 'update_due')
      // An account awaiting the middle office is reviewed with the update now (compliance).
      await closeTasks(tx, sys, { investorFileId: file.id, kind: ACCOUNT_TASK })
      await notify(tx, sys, await holderTeam(tx, file.holderId), {
        code: 'N11',
        subjectType: 'investor_file',
        subjectId: file.id,
        target: '/file/update',
      })
      report.updatesDue++
    }
    // 2. Nobody answers: reminder, adviser, restriction, compliance review (8.4).
    const steps = await parameter(tx, ESCALATION_PARAMETER, ESCALATION_DEFAULT)
    const waiting = await tx
      .select()
      .from(t.investorFile)
      .where(
        and(
          eq(t.investorFile.isCurrent, 'yes'),
          inArray(t.investorFile.status, ['update_due', 'restricted']),
        ),
      )
      .for('update')
    for (let file of waiting) {
      if (!file.nextReviewAt) continue
      // A company file's report open with its adviser holds its reminder and the adviser's step
      // (D2 v212 1, #1247), which resume once the adviser sends it back; the restriction proposed
      // and compliance's review (8.4) are not held.
      const held = await reportOpen(tx, file.id)
      const late = daysBetween(file.nextReviewAt, today)
      const team = await holderTeam(tx, file.holderId)
      const notice = (code: 'N11' | 'N12') => ({
        code,
        subjectType: 'investor_file',
        subjectId: file.id,
        target: '/file/update',
      })
      if (!held && file.escalationState === 'none' && late >= steps.remind) {
        // At most one reminder in 48 hours per person (PAR-26), whoever sent the last one: a
        // campaign's or an adviser's since puts this step off to a later run. Kept with whom it
        // went to, so the next ones count it, of this file or another the person signs for.
        const to = await signatoryOf(tx, file.holderId, w.now)
        if (!(await nextReminderAt(tx, file.id, to?.personId ?? null, w.now))) {
          file = await setFile(
            tx,
            sys,
            file,
            { escalationState: 'investor_reminded' },
            'reminded',
            false,
            null,
            to ? { to: to.personId, toName: to.name } : {},
          )
          await notify(tx, sys, team, notice('N12'))
          report.escalated++
        }
      }
      if (!held && file.escalationState === 'investor_reminded' && late >= steps.adviser) {
        file = await setFile(tx, sys, file, { escalationState: 'adviser_notified' }, 'adviser_told')
        await notify(tx, sys, await adviserUsers(tx, await holderPlace(tx, file.holderId)), {
          ...notice('N11'),
          target: `/clients/${file.holderId}`,
        })
        report.escalated++
      }
      // The restriction is proposed, never applied: compliance decides it (BO-45, 8.4).
      if (file.escalationState === 'adviser_notified' && late >= steps.restrict) {
        const [proposed] = await tx
          .select({ id: t.task.id })
          .from(t.task)
          .where(and(eq(t.task.investorFileId, file.id), eq(t.task.kind, RESTRICTION_TASK)))
          .limit(1)
        if (!proposed) {
          await record(tx, sys, {
            subjectType: 'investor_file',
            subjectId: file.id,
            holderId: file.holderId,
            action: 'file.restriction_proposed',
            staffOnly: true,
          })
          await openTask(tx, sys, {
            kind: RESTRICTION_TASK,
            role: 'compliance',
            investorFileId: file.id,
          })
          report.escalated++
        }
      }
      if (
        ['adviser_notified', 'operations_restricted'].includes(file.escalationState) &&
        late >= steps.review
      ) {
        file = await setFile(
          tx,
          sys,
          file,
          { escalationState: 'compliance_review' },
          'compliance_review',
          true,
        )
        await openTask(tx, sys, {
          kind: 'review_file',
          role: 'compliance',
          investorFileId: file.id,
        })
        report.escalated++
      }
    }
    // 3. Blocks age by their own validity (6.3); an identity about to expire is told (N11), and
    // one expired opens the update (8.4).
    const aged = await ageBlocks(tx, sys)
    report.blocksAged = aged.blocksAged
    report.updatesDue += aged.updatesDue
    // 4. An accepted item past its date is asked again at the next contact.
    const expired = await tx
      .update(t.requirement)
      .set({ status: 'expired' })
      .where(and(eq(t.requirement.status, 'accepted'), lte(t.requirement.expiresOn, today)))
      .returning({ id: t.requirement.id, kind: t.requirement.kind })
    for (const r of expired) {
      await record(tx, sys, {
        subjectType: 'requirement',
        subjectId: r.id,
        action: 'requirement.expired',
        after: { kind: r.kind },
      })
    }
    report.requirementsExpired = expired.length
    // 5. Screening on a schedule (8.2; BO-44 « Criblage programmé »): its period is read here,
    // the pass runs once this transaction is over (below), so that no lock is held while the
    // provider is asked.
    every = await parameter(tx, RESCREEN_PARAMETER, RESCREEN_DEFAULT)
    // 6. Subscriptions and requests whose owner does not act (7.4, rule 7).
    const reminders = await remindOwners(tx, sys)
    report.reminded = reminders.reminded
    report.ownersEscalated = reminders.escalated
    // 6 b. A staff member's task past its due date, told once (D3 v238 « Relances et retards »).
    await tellLateTasks(tx, sys)
    // 7. A change of account dropped: its orders waiting for a mandate turn to the transfer.
    // Before the debits, so that each holder's file is locked before its orders, as elsewhere.
    await turnDroppedAccounts(tx, sys)
    // 8. Direct debits whose clearing delay has passed count as received (foundations 6.4, 9).
    report.debitsCleared = await clearDueDebits(tx, sys)
    // 9. Claire's conversations past their retention (#454).
    report.conversationsPurged = await purgeExpiredConversations(tx, sys)
    // 10. « Contrôler par sondage » whose date came with a request still waiting: the task
    // « Clore un contrôle par sondage » (BO-51, D3 v200 state 6).
    report.spotChecksDue = await queueDueSpotChecks(tx, sys)
    return ok(report)
  })
  if (!done.ok) return done
  // 5, after the rest: each file in its own transaction, the provider asked outside any.
  const pass = await scheduledScreening(db, sys, every, provider)
  // 11. Register extracts saved while the register did not answer (D2 v216 `PAR-26-kbis` 3).
  const registryRechecked = await recheckRegistry(db, sys)
  return ok({ ...done.value, screened: pass.screened, registryRechecked })
}

/**
 * The night's step 3 (6.3, 8.4): the blocks of current files age by their own validity, to
 * `due_soon` within 90 days of their end and `overdue` past it; an identity document about to end
 * is told (N11), and one ended opens the update of an approved file (foundations 8.4 [D],
 * « Triggers that open an update: … ID expiry »; D3 v172 `BO-45-etats`, « Mise à jour ouverte :
 * pièce d'identité expirée »). It is asked, and blocks nothing at standard risk; the review date
 * is kept, the escalation still counts from it.
 *
 * In the caller's transaction, written as the schedule writes (source `system`): the nightly run
 * for every file, and, with `fileId`, a file prepared with an identity document already ended
 * (PRD 50, step G3, journey J10), which ages as the night would age it. No right is checked here:
 * the caller holds `schedule.run`, and its writer's user is the lines' actor, as the night's
 * administrator or scheduler is; a journey's preparation passes such a writer, never a visitor's.
 */
export async function ageBlocks(
  tx: Tx,
  w: Writer,
  { fileId }: { fileId?: string } = {},
): Promise<{ blocksAged: number; updatesDue: number }> {
  const sys: Writer = { ...w, source: 'system', onBehalfOfHolderId: null }
  const today = day(w.now)
  const soon = day(addDays(w.now, DUE_SOON_DAYS))
  const aged = { blocksAged: 0, updatesDue: 0 }
  const blocks = await tx
    .select({ block: t.fileBlock, file: t.investorFile })
    .from(t.fileBlock)
    .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
    .where(
      and(
        eq(t.investorFile.isCurrent, 'yes'),
        fileId ? eq(t.investorFile.id, fileId) : undefined,
        isNull(t.fileBlock.supersededAt),
        inArray(t.fileBlock.status, ['up_to_date', 'due_soon']),
        lte(t.fileBlock.validUntil, soon),
      ),
    )
  for (const { block, file } of blocks) {
    const status = (block.validUntil as string) < today ? 'overdue' : 'due_soon'
    if (status === block.status) continue
    // Each block ages once: a night and a journey's preparation on the same file at the same
    // moment, the second waits for the first and finds it aged.
    const moved = await tx
      .update(t.fileBlock)
      .set({ status })
      .where(and(eq(t.fileBlock.id, block.id), eq(t.fileBlock.status, block.status)))
      .returning({ id: t.fileBlock.id })
    if (moved.length === 0) continue
    await record(tx, sys, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId: file.holderId,
      action: 'file.block_aged',
      after: { kind: block.kind, status },
    })
    if (block.kind === 'identity' && status === 'overdue' && file.status === 'approved') {
      await setFile(
        tx,
        sys,
        file,
        { status: 'update_due', escalationState: 'none' },
        'update_due',
        false,
        null,
        { block: block.kind, validUntil: block.validUntil },
      )
      await closeTasks(tx, sys, { investorFileId: file.id, kind: ACCOUNT_TASK })
      aged.updatesDue++
    }
    if (block.kind === 'identity') {
      await notify(tx, sys, await holderTeam(tx, file.holderId), {
        code: 'N11',
        subjectType: 'investor_file',
        subjectId: file.id,
        target: '/file/update',
      })
    }
    aged.blocksAged++
  }
  return aged
}

/**
 * « Mettre à jour » and « Remplacer la pièce » (D1 v219 `Dossier`, `Accueil`; v228
 * `MiseAJourRevue`): the holder in person opens the update of her approved file herself to give a
 * new identity document, whatever its end, as the night opens it once the piece has ended
 * (`ageBlocks`; 8.4, « Triggers that open an update: … ID expiry »). The update asks the new piece
 * and a confirmation of the rest; the review date, its answer date and the escalation are kept, so
 * nothing is blocked earlier. Its line names the piece and its end (`piece`, `validUntil`), never
 * `block`, which says a block that has ended. An update already open is answered as it is; in the
 * investor portal only, never on behalf.
 */
export async function renewIdentity(
  db: Database,
  w: Writer,
  fileId: string,
): Promise<Outcome<InvestorFile>> {
  return holderOpensUpdate(db, w, fileId, async (tx, file) => {
    const [identity] = await tx
      .select({ validUntil: t.fileBlock.validUntil })
      .from(t.fileBlock)
      .where(
        and(
          eq(t.fileBlock.investorFileId, file.id),
          eq(t.fileBlock.kind, 'identity'),
          isNull(t.fileBlock.supersededAt),
        ),
      )
    return { piece: 'identity', validUntil: identity?.validUntil ?? null }
  })
}

/**
 * The blocks the holder changes from INV-101 by opening her update (#920 lot 5, owner, 8 December
 * 2026; PRD 9.7): those INV-106 edits in place (D1 v228 `MiseAJour`, `u-situation`; #954, D1
 * suite v12 `MiseAJourFiscalite`, the tax block with the PEP status, `u-tax`).
 */
export const EDITABLE_IN_UPDATE = ['wealth_and_source_of_funds', 'tax_residence'] as const

/**
 * « Modifier » on a block of her approved file (INV-101): the holder in person opens the update
 * to change it there, as for a new identity document (`renewIdentity`). Its line names the
 * block (`edit`); the review date and the escalation are kept. It is sent with her code only,
 * never by « nothing has changed » (#958). An update already open is answered as it is; in the
 * investor portal only, never on behalf.
 */
export async function openUpdateFor(
  db: Database,
  w: Writer,
  fileId: string,
  input: { block?: unknown },
): Promise<Outcome<InvestorFile>> {
  const block = EDITABLE_IN_UPDATE.find((k) => k === input.block)
  if (!block) return invalid({ block: 'not_editable' })
  return holderOpensUpdate(db, w, fileId, async () => ({ edit: block }))
}

/** The holder in person opens the update of her approved file; `opening` names why. */
async function holderOpensUpdate(
  db: Database,
  w: Writer,
  fileId: string,
  opening: (tx: Tx, file: InvestorFile) => Promise<Record<string, unknown>>,
): Promise<Outcome<InvestorFile>> {
  const decision = await authorize(db, w.rights, 'file.fill', { kind: 'investor_file', id: fileId })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  if (w.rights.audience !== 'investor' || w.onBehalfOfHolderId) return forbidden()
  if (!(await holderInPerson(db, fileId, w.rights.userId))) return forbidden()
  return atomically(db, async (tx) => {
    const [file] = await tx
      .select()
      .from(t.investorFile)
      .where(eq(t.investorFile.id, fileId))
      .for('update')
    if (!file) return notFound()
    if (file.isCurrent !== 'yes') return wrongStatus(file.status)
    if (file.status === 'update_due' || file.status === 'restricted') return ok(file)
    if (file.status !== 'approved') return wrongStatus(file.status)
    const after = await setFile(
      tx,
      w,
      file,
      { status: 'update_due', escalationState: 'none' },
      'update_due',
      false,
      null,
      await opening(tx, file),
    )
    // An account awaiting the middle office is reviewed with the update, as at a review date.
    await closeTasks(tx, w, { investorFileId: file.id, kind: ACCOUNT_TASK })
    return ok(after)
  })
}

/**
 * The update opened for the identity document (its line names `piece`): `awaited` while the
 * identity block is still the one it was opened with, `renewed` once a new one was given.
 */
async function pieceOfUpdate(tx: Tx, fileId: string): Promise<'awaited' | 'renewed' | null> {
  const [opened] = await tx
    .select({ after: t.timelineEvent.after, at: t.timelineEvent.occurredAt })
    .from(t.timelineEvent)
    .where(
      and(eq(t.timelineEvent.subjectId, fileId), eq(t.timelineEvent.action, 'file.update_due')),
    )
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  if ((opened?.after as { piece?: string } | null)?.piece !== 'identity' || !opened) return null
  const [identity] = await tx
    .select({ createdAt: t.fileBlock.createdAt })
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, fileId),
        eq(t.fileBlock.kind, 'identity'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
    .orderBy(desc(t.fileBlock.createdAt))
    .limit(1)
  return !identity || identity.createdAt <= opened.at ? 'awaited' : 'renewed'
}

/**
 * 8.4, rule 1: at low or standard risk, a timestamped "nothing has changed" counts as the update
 * and the file is approved again with a new review date; at high risk, or once restricted, it
 * goes to compliance. On an approved file (INV-101), the blocks are reconfirmed and nothing else
 * changes. The holder's own declaration: never on behalf.
 */
export async function confirmUnchanged(
  db: Database,
  w: Writer,
  fileId: string,
): Promise<Outcome<InvestorFile>> {
  const decision = await authorize(db, w.rights, 'file.fill', { kind: 'investor_file', id: fileId })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  if (w.rights.audience !== 'investor' || w.onBehalfOfHolderId) return forbidden()
  return atomically(db, async (tx) => {
    const [file] = await tx
      .select()
      .from(t.investorFile)
      .where(eq(t.investorFile.id, fileId))
      .for('update')
    if (!file) return notFound()
    if (!['update_due', 'restricted', 'approved'].includes(file.status)) {
      return wrongStatus(file.status)
    }
    // A change declared in this update is no « nothing has changed »: it goes with the proof,
    // the certified tax block and the holder's code (8.4, rules 1 and 3; INV-48).
    const update = await openUpdate(tx, file)
    if (update?.change) return gateClosed('holder_confirmation')
    // Nor is an update she opened to change a block (`open_update`): the rest of her file stays
    // valid and is not asked again; the block goes with her code (#958, D1 suite v12). Once its
    // review date has come, and her changes discarded (« Annuler mes changements »), it is the
    // file's review, which « Tout est exact » answers (#974, D1 suite v16).
    if (update?.edit && !(await unchangedAtReview(tx, file, update, w.now))) {
      return gateClosed('holder_confirmation')
    }
    // An update she opened to replace her identity document (`renewIdentity`) is answered by the
    // new piece, never by « nothing has changed », which would move the review date on the old one;
    // the new piece given, it is a change, which goes with her code like any other (8.4, rules 1 and 5):
    // sent as « nothing has changed », it skipped the code and the update stayed unanswered (J10,
    // the review of 16 December 2026).
    const piece = file.status === 'approved' ? null : await pieceOfUpdate(tx, file.id)
    if (piece === 'awaited') return gateClosed('identity_piece')
    if (piece === 'renewed') return gateClosed('holder_confirmation')
    // INV-101 « Rien n'a changé ? Tout est exact » on an approved file: the holder confirms
    // what they gave as it stands, the file keeps its status and its review date, nothing goes
    // to review. A block someone entered for them that they never confirmed (BO-21), pending
    // or validated since, is confirmed by its own path (`confirmBlock`, which ends the mandates
    // on another account), not here; and an account awaiting the middle office ends none yet.
    if (file.status === 'approved') {
      if (file.isCurrent !== 'yes') return wrongStatus(file.status)
      await tx
        .update(t.fileBlock)
        .set({ confirmedByHolderAt: w.now })
        .where(
          and(
            eq(t.fileBlock.investorFileId, fileId),
            isNull(t.fileBlock.supersededAt),
            or(eq(t.fileBlock.source, 'holder'), isNotNull(t.fileBlock.confirmedByHolderAt)),
          ),
        )
      await record(tx, w, {
        subjectType: 'investor_file',
        subjectId: file.id,
        holderId: file.holderId,
        action: 'file.reconfirmed',
        after: { status: file.status },
      })
      return ok(file)
    }
    // The current blocks are confirmed by the holder, as they stand; an account entered on her
    // approved file before the update awaits her code still (`awaitsCode`, D3 v133).
    await tx
      .update(t.fileBlock)
      .set({ confirmedByHolderAt: w.now })
      .where(
        and(
          eq(t.fileBlock.investorFileId, fileId),
          isNull(t.fileBlock.supersededAt),
          not(awaitsCode() as SQL),
        ),
      )
    // An account entered on the holder's behalf is theirs from this confirmation: the
    // mandates on another account end (foundations 9).
    if (file.isCurrent === 'yes') {
      await accountChanged(tx, w, file.holderId, await accountOf(tx, file.holderId))
    }
    const [pending] = await tx
      .select({ id: t.fileBlock.id })
      .from(t.fileBlock)
      .where(
        and(
          eq(t.fileBlock.investorFileId, fileId),
          isNull(t.fileBlock.supersededAt),
          eq(t.fileBlock.status, 'pending_validation'),
        ),
      )
      .limit(1)
    const [open] = await tx
      .select({ id: t.requirement.id })
      .from(t.requirement)
      .where(
        and(
          eq(t.requirement.investorFileId, fileId),
          inArray(t.requirement.status, [
            'requested',
            'received',
            'in_review',
            'rejected',
            'waiver_requested',
          ]),
        ),
      )
      .limit(1)
    const simple =
      file.status === 'update_due' && file.vigilanceLevel !== 'enhanced' && !pending && !open
    if (simple) {
      // A confirmed block returns to `up_to_date`, unless its own date says otherwise: an
      // expired identity stays flagged and is asked at the next contact (6.3).
      const soon = day(addDays(w.now, DUE_SOON_DAYS))
      await tx
        .update(t.fileBlock)
        .set({ status: 'up_to_date' })
        .where(
          and(
            eq(t.fileBlock.investorFileId, fileId),
            isNull(t.fileBlock.supersededAt),
            inArray(t.fileBlock.status, ['due_soon', 'overdue']),
            or(isNull(t.fileBlock.validUntil), gt(t.fileBlock.validUntil, soon)),
          ),
        )
      return ok(
        await setFile(
          tx,
          w,
          file,
          {
            status: 'approved',
            escalationState: 'none',
            nextReviewAt: await nextReview(tx, file, w.now),
          },
          'confirmed_unchanged',
        ),
      )
    }
    // A new review starts with no approval: those of the earlier one do not count for it (8.1).
    const after = await setFile(
      tx,
      w,
      file,
      { status: 'in_review', ...NO_APPROVAL },
      'update_submitted',
    )
    await openTask(tx, w, { kind: 'review_file', role: 'compliance', investorFileId: fileId })
    return ok(after)
  })
}

/**
 * BO-45: compliance decides a restriction of new operations on a file due for update, or lifts
 * it, with a reason. Distributions and reporting are never restricted. A lifted restriction
 * leaves the update owed, and the escalation at compliance's review.
 */
export async function decideRestriction(
  db: Database,
  w: Writer,
  fileId: string,
  decision: 'restrict' | 'lift',
  reason: string,
): Promise<Outcome<InvestorFile>> {
  const allowed = await authorize(db, w.rights, 'file.decide', {
    kind: 'investor_file',
    id: fileId,
  })
  if (!allowed.allowed) return allowed.status === 404 ? notFound() : forbidden()
  if (!reason.trim()) return invalid({ reason: 'required' })
  return atomically(db, async (tx) => {
    const [file] = await tx
      .select()
      .from(t.investorFile)
      .where(eq(t.investorFile.id, fileId))
      .for('update')
    if (!file) return notFound()
    const from = decision === 'restrict' ? 'update_due' : 'restricted'
    if (file.status !== from) return wrongStatus(file.status)
    const after = await setFile(
      tx,
      w,
      file,
      decision === 'restrict'
        ? { status: 'restricted', escalationState: 'operations_restricted' }
        : { status: 'update_due', escalationState: 'compliance_review' },
      decision === 'restrict' ? 'restricted' : 'restriction_lifted',
      false,
      reason.trim(),
    )
    await closeTasks(tx, w, { investorFileId: fileId, kind: RESTRICTION_TASK })
    await notify(tx, w, await holderTeam(tx, file.holderId), {
      code: 'N11',
      subjectType: 'investor_file',
      subjectId: file.id,
      target: '/file/update',
    })
    return ok(after)
  })
}
