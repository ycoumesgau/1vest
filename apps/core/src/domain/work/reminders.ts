import { and, eq, gte, inArray, lte, notInArray } from 'drizzle-orm'
import * as t from '../db/schema'
import { type OwnerRole, TERMINAL } from '../subscriptions/machine'
import { adviserFirmOf, adviserUsers, holderPlace, ownerUsers } from '../subscriptions/people'
import { notify, openTask, type Tx, type Writer } from '../write'

/**
 * Reminders and escalation (foundations 7.4, rule 7; back-office PRD 5.3): an owner who does not
 * act gets a reminder (N12, E9); after a set delay a task goes to the adviser or the middle
 * office. A request unanswered at its due date is reminded to its addressee, then escalates to
 * the adviser, then to the middle office. The delays are a parameter of the work queue (BO-94).
 * Staff owners are not reminded: their queue shows the age of each task. Each step is sent once
 * per wait: a new status, or an answer, starts the count again.
 */
export const REMINDER_PARAMETER = 'work_queue.reminder_days'
export const REMINDER_DEFAULT = { remind: 7, escalate: 14 }
/** The task a reminder escalates to. */
export const ESCALATION_TASK = 'reminder_escalation'

const CLIENT_SIDE: OwnerRole[] = [
  'investor',
  'adviser',
  'lp_contact',
  'lp_preparer',
  'lp_signatory',
  'request_addressee',
]
const day = 86_400_000

export type ReminderReport = { reminded: number; escalated: number }

/** The reminder and escalation delays of the work queue, in days (BO-94). */
export async function delays(tx: Tx) {
  const [row] = await tx
    .select({ value: t.parameter.value })
    .from(t.parameter)
    .where(eq(t.parameter.key, REMINDER_PARAMETER))
  const v = row?.value as { remind?: number; escalate?: number } | undefined
  return {
    remind: v?.remind ?? REMINDER_DEFAULT.remind,
    escalate: v?.escalate ?? REMINDER_DEFAULT.escalate,
  }
}

/** Whether a notice of this code on this subject went to anyone since a date. */
async function sentSince(tx: Tx, subjectId: string, code: string, since: Date, to?: string[]) {
  const conditions = [
    eq(t.notification.subjectId, subjectId),
    eq(t.notification.code, code),
    gte(t.notification.createdAt, since),
  ]
  if (to?.length) conditions.push(inArray(t.notification.recipientUserId, to))
  const [row] = await tx
    .select({ id: t.notification.id })
    .from(t.notification)
    .where(and(...conditions))
    .limit(1)
  return Boolean(row)
}

async function taskSince(
  tx: Tx,
  where: { subscriptionId?: string; investorFileId?: string },
  since: Date,
  role?: 'middle_office',
) {
  const conditions = [eq(t.task.kind, ESCALATION_TASK), gte(t.task.createdAt, since)]
  if (where.subscriptionId) conditions.push(eq(t.task.subscriptionId, where.subscriptionId))
  if (where.investorFileId) conditions.push(eq(t.task.investorFileId, where.investorFileId))
  if (role) conditions.push(eq(t.task.role, role))
  const [row] = await tx
    .select({ id: t.task.id })
    .from(t.task)
    .where(and(...conditions))
    .limit(1)
  return Boolean(row)
}

export async function remindOwners(tx: Tx, sys: Writer): Promise<ReminderReport> {
  const report: ReminderReport = { reminded: 0, escalated: 0 }
  const { remind, escalate } = await delays(tx)
  const now = sys.now.getTime()

  // 1. Subscriptions waiting on the investor side or the adviser. A draft is its initiator's
  // own and nobody else's to chase.
  const subs = await tx
    .select()
    .from(t.subscription)
    .where(
      and(
        inArray(
          t.subscription.ownerRole,
          CLIENT_SIDE.filter((o) => o !== 'request_addressee'),
        ),
        notInArray(t.subscription.status, [...TERMINAL, 'draft']),
        lte(t.subscription.statusChangedAt, new Date(now - remind * day)),
      ),
    )
  for (const sub of subs) {
    const since = sub.statusChangedAt
    const owners = await ownerUsers(tx, sub, sub.ownerRole as OwnerRole)
    const target = `/subscriptions/${sub.id}`
    if (!(await sentSince(tx, sub.id, 'N12', since, owners))) {
      await notify(tx, sys, owners, {
        code: 'N12',
        subjectType: 'subscription',
        subjectId: sub.id,
        target,
      })
      report.reminded++
    }
    if (since.getTime() > now - escalate * day) continue
    if (await taskSince(tx, { subscriptionId: sub.id }, since)) continue
    // The investor's adviser first, when there is one; otherwise the middle office.
    const adviserFirmId = sub.ownerRole === 'investor' ? await adviserFirmOf(tx, sub) : null
    if (adviserFirmId) {
      await openTask(tx, sys, {
        kind: ESCALATION_TASK,
        adviserFirmId,
        subscriptionId: sub.id,
      })
      await notify(tx, sys, await adviserUsers(tx, sub), {
        code: 'N12',
        subjectType: 'subscription',
        subjectId: sub.id,
        target,
      })
    } else {
      await openTask(tx, sys, {
        kind: ESCALATION_TASK,
        role: 'middle_office',
        subscriptionId: sub.id,
      })
    }
    report.escalated++
  }

  // 2. Requests past their due date (by default, the reminder delay after they were opened).
  const requests = await tx.select().from(t.request).where(eq(t.request.status, 'open'))
  for (const req of requests) {
    // Said sent by e-mail (INV-56, #968), it waits on the middle office's task, not on her.
    if (req.sentByEmailAt) continue
    const due = req.dueOn
      ? Date.parse(`${req.dueOn}T00:00:00Z`)
      : req.createdAt.getTime() + remind * day
    if (due > now) continue
    const since = req.createdAt
    const addressees = req.addresseeUserId ? [req.addresseeUserId] : []
    if (addressees.length && !(await sentSince(tx, req.id, 'N12', since, addressees))) {
      await notify(tx, sys, addressees, {
        code: 'N12',
        subjectType: 'request',
        subjectId: req.id,
        target: `/requests/${req.id}`,
      })
      report.reminded++
    }
    const late = now - due
    if (late < (escalate - remind) * day) continue
    const on = req.subscriptionId
      ? { subscriptionId: req.subscriptionId }
      : req.investorFileId
        ? { investorFileId: req.investorFileId }
        : null
    if (!on) continue
    // To the adviser first, for a request to the investor of a firm's client; then the middle
    // office, after the same delay again.
    const place = await placeOf(tx, req)
    const advisers = req.addresseeRole === 'investor' && place ? await adviserUsers(tx, place) : []
    if (advisers.length && !(await sentSince(tx, req.id, 'N12', since, advisers))) {
      await notify(tx, sys, advisers, {
        code: 'N12',
        subjectType: 'request',
        subjectId: req.id,
        target: `/requests/${req.id}`,
      })
      report.escalated++
      continue
    }
    const toOffice = advisers.length ? late >= 2 * (escalate - remind) * day : true
    if (toOffice && !(await taskSince(tx, on, since, 'middle_office'))) {
      await openTask(tx, sys, { kind: ESCALATION_TASK, role: 'middle_office', ...on })
      report.escalated++
    }
  }
  return report
}

async function placeOf(tx: Tx, req: typeof t.request.$inferSelect) {
  if (req.subscriptionId) {
    const [sub] = await tx
      .select()
      .from(t.subscription)
      .where(eq(t.subscription.id, req.subscriptionId))
    return sub ?? null
  }
  if (req.investorFileId) {
    const [file] = await tx
      .select({ holderId: t.investorFile.holderId })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, req.investorFileId))
    return file ? holderPlace(tx, file.holderId) : null
  }
  return null
}

/**
 * BO-21 « Demandes » (D3 v120): the calendar of an open request, as `remindOwners` runs it. The
 * day its addressee is reminded (its due date, or the reminder delay after it was opened), the
 * day it goes to the adviser (a request to a firm's client), the day it goes to the middle
 * office, and when each was done. Null for a request no longer open.
 */
export type RequestSchedule = {
  remindOn: string | null
  adviserOn: string | null
  officeOn: string | null
  remindedAt: Date | null
  adviserRemindedAt: Date | null
  officeTaskAt: Date | null
}

export async function requestSchedule(
  tx: Tx,
  req: typeof t.request.$inferSelect,
): Promise<RequestSchedule | null> {
  // Said sent by e-mail (#968), nobody is reminded: the middle office's task carries it.
  if (req.status !== 'open' || req.sentByEmailAt) return null
  const { remind, escalate } = await delays(tx)
  const due = req.dueOn
    ? Date.parse(`${req.dueOn}T00:00:00Z`)
    : req.createdAt.getTime() + remind * day
  const step = (escalate - remind) * day
  const place = req.subscriptionId || req.investorFileId ? await placeOf(tx, req) : null
  const advisers = req.addresseeRole === 'investor' && place ? await adviserUsers(tx, place) : []
  const on = req.subscriptionId
    ? eq(t.task.subscriptionId, req.subscriptionId)
    : req.investorFileId
      ? eq(t.task.investorFileId, req.investorFileId)
      : null
  const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10)
  const firstNotice = async (to: string[]) => {
    if (to.length === 0) return null
    const [row] = await tx
      .select({ at: t.notification.createdAt })
      .from(t.notification)
      .where(
        and(
          eq(t.notification.subjectId, req.id),
          eq(t.notification.code, 'N12'),
          gte(t.notification.createdAt, req.createdAt),
          inArray(t.notification.recipientUserId, to),
        ),
      )
      .orderBy(t.notification.createdAt)
      .limit(1)
    return row?.at ?? null
  }
  const [task] = on
    ? await tx
        .select({ at: t.task.createdAt })
        .from(t.task)
        .where(
          and(
            on,
            eq(t.task.kind, ESCALATION_TASK),
            eq(t.task.role, 'middle_office'),
            gte(t.task.createdAt, req.createdAt),
          ),
        )
        .orderBy(t.task.createdAt)
        .limit(1)
    : []
  return {
    // Reminded only when a person is asked: a request to a role alone reminds nobody.
    remindOn: req.addresseeUserId ? dayOf(due) : null,
    adviserOn: advisers.length && on ? dayOf(due + step) : null,
    officeOn: on ? dayOf(due + (advisers.length ? 2 : 1) * step) : null,
    remindedAt: await firstNotice(req.addresseeUserId ? [req.addresseeUserId] : []),
    adviserRemindedAt: await firstNotice(advisers),
    officeTaskAt: task?.at ?? null,
  }
}
