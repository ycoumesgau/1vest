import type { Task } from './core'

/**
 * What a line of the queue offers (BO-10, BO-40; issue #182). « Prendre » on a task nobody
 * holds; « Réassigner » on every task of a team, a colleague's too, as D3 draws it; « Ouvrir »
 * takes a task nobody holds before it opens, and the session's own task again, which starts a
 * file's review held before it started (#577). A task of no team is neither taken nor given:
 * `core` refuses both.
 */
export function queueActions(
  task: Pick<Task, 'role' | 'assigneeUserId'> & { notFor?: string | null },
  meId?: string | null,
) {
  // A second look is not for who decided first (BO-41, #897 D3 v205): their line says for whom
  // it is, and « Prendre » or « Ouvrir » never takes it for them (`core` refuses).
  const forOther = Boolean(meId && task.notFor === meId)
  const free = Boolean(task.role) && !task.assigneeUserId && !forOther
  const mine = Boolean(task.role && meId && task.assigneeUserId === meId)
  return { take: free, reassign: Boolean(task.role), openTakes: free || mine, forOther }
}

/**
 * Who « Réassigner » offers: a colleague of the task's team but its holder, and never who decided
 * first on a second look (BO-41, #897): `core` refuses to give it to them (`decided_first`).
 */
export function reassignees<P extends { id: string }>(
  team: readonly P[],
  task: Pick<Task, 'assigneeUserId'> & { notFor?: string | null },
): P[] {
  return team.filter((p) => p.id !== task.assigneeUserId && p.id !== task.notFor)
}

export type Level = 'ok' | 'amber' | 'red'

const parisDay = (d: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(d)

/**
 * The age's colour (BO-10, BO-94-file): red once the due date is past, amber from the alert of
 * BO-94 (`work.task_delays`, which `core` gives as `alertAt`, so many working days before the due
 * date), and on the due date itself when `core` gives no alert.
 */
export function levelOf(task: Pick<Task, 'dueAt' | 'alertAt'>, now = new Date()): Level {
  if (!task.dueAt) return 'ok'
  const due = parisDay(new Date(task.dueAt))
  const today = parisDay(now)
  if (due < today) return 'red'
  const alert = task.alertAt ? parisDay(new Date(task.alertAt)) : due
  return today >= alert ? 'amber' : 'ok'
}
