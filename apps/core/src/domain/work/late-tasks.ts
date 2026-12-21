import { and, eq, isNull } from 'drizzle-orm'
import * as t from '../db/schema'
import { notify, record, type Tx, type Writer } from '../write'
import { dueAtOf, taskDelays } from './delays'
import { staffWithRoles } from './staff-notices'

/** The most tasks one night's pass tells of, the oldest first. */
const MOST = 200
/**
 * The timeline row that a task was told late, whatever its people's switches let through: the
 * line in the space and the e-mail are each switched apart, so neither can say it was told.
 */
export const TASK_LATE_TOLD = 'task.late_told'

/**
 * D3 v238 « Relances et retards » (#1244): each open task past its due date is told once, by
 * `TASK_LATE` (E9), to its assignee, or to its role while nobody took it. A task's due date is
 * its own, else its creation plus its kind's delay (BO-94); a kind with neither is never late.
 * Answers how many tasks were told of. A task with nobody to tell is looked at again the next
 * night.
 */
export async function tellLateTasks(tx: Tx, sys: Writer): Promise<number> {
  const delays = await taskDelays(tx)
  const open = await tx
    .select({
      id: t.task.id,
      kind: t.task.kind,
      role: t.task.role,
      assignee: t.task.assigneeUserId,
      dueAt: t.task.dueAt,
      createdAt: t.task.createdAt,
      subscriptionId: t.task.subscriptionId,
      investorFileId: t.task.investorFileId,
      adviserIntroductionId: t.task.adviserIntroductionId,
    })
    .from(t.task)
    .leftJoin(
      t.timelineEvent,
      and(
        eq(t.timelineEvent.subjectType, 'task'),
        eq(t.timelineEvent.subjectId, t.task.id),
        eq(t.timelineEvent.action, TASK_LATE_TOLD),
      ),
    )
    .where(and(eq(t.task.status, 'open'), isNull(t.timelineEvent.id)))
    .orderBy(t.task.createdAt)
  let told = 0
  for (const task of open) {
    if (told >= MOST) break
    const delay = delays[task.kind]
    const due = task.dueAt ?? (delay ? dueAtOf(task.createdAt, delay.delay) : null)
    if (!due || due.getTime() >= sys.now.getTime()) continue
    const to = task.assignee
      ? [task.assignee]
      : await staffWithRoles(tx, [task.role ?? delay?.role ?? 'middle_office'])
    if (to.length === 0) continue
    await notify(tx, sys, to, {
      code: 'TASK_LATE',
      subjectType: 'task',
      subjectId: task.id,
      target: task.subscriptionId
        ? `/subscriptions/${task.subscriptionId}`
        : task.investorFileId
          ? `/files/${task.investorFileId}`
          : task.adviserIntroductionId
            ? `/mises-en-relation/${task.adviserIntroductionId}`
            : '/',
      params: { kind: task.kind },
    })
    await record(tx, sys, {
      subjectType: 'task',
      subjectId: task.id,
      action: TASK_LATE_TOLD,
      after: { to: to.length },
      staffOnly: true,
    })
    told += 1
  }
  return told
}
