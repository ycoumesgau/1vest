import { Icon, pluralForm } from '@1vest/ui'
import Link from 'next/link'
import type { ReactNode } from 'react'
import type { Task } from '../../../lib/core'
import { levelOf, queueActions } from '../../../lib/queue'

export { type Level, levelOf } from '../../../lib/queue'

import { daysBetween, short, type Words } from '../../../lib/say'
import { staff, taskSubject } from '../../../lib/subjects'
import { openTask, takeTask } from '../actions'

export const isLate = (task: Task) => levelOf(task) === 'red'

/** Tasks, oldest first (BO-10: sort by age by default). */
export const byAge = (a: Task, b: Task) => a.createdAt.localeCompare(b.createdAt)

/**
 * A table of tasks (D3 v92, `Main` for BO-10, `BO-40-conformite`): the task in words, its
 * subject, its age and due date, who has it, and « Prendre », « Réassigner », « Ouvrir ».
 */
export async function TaskTable({
  id,
  caption,
  note,
  tasks,
  w,
  back = '/',
}: {
  id: string
  caption: string
  /** The caption's line, a link at its end where D3 draws one (« Voir toutes les revues… »). */
  note?: ReactNode
  tasks: Task[]
  w: Words
  /** The page a form comes back to. */
  back?: string
}) {
  const { say } = w
  const names = await staff()
  const meId = w.me?.user.id
  const rows = await Promise.all(
    tasks.map(async (task) => ({ task, ...(await taskSubject(task, w)) })),
  )
  const headers = [
    say('bo.queue.task'),
    say('bo.queue.subject'),
    say('bo.queue.age'),
    say('bo.queue.assignee'),
  ]
  return (
    // biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div
    // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus
    <div className="iv-datatable-wrap" tabIndex={0} role="region" aria-labelledby={id}>
      <table className="iv-datatable iv-queue iv-datatable--dense iv-datatable--fixed">
        <caption id={id}>
          {caption}
          {note && <small>{note}</small>}
        </caption>
        <thead>
          <tr>
            <th scope="col" style={{ width: 214 }}>
              {headers[0]}
            </th>
            <th scope="col">{headers[1]}</th>
            <th scope="col" style={{ width: 160 }}>
              {headers[2]}
            </th>
            <th scope="col" style={{ width: 172 }}>
              {headers[3]}
            </th>
            <th scope="col" style={{ width: 258 }}>
              <span className="iv-sr">{say('bo.queue.actions')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={5}>{say('bo.queue.empty')}</td>
            </tr>
          )}
          {rows.map(({ task, name, detail, href }) => {
            const mine = Boolean(meId && task.assigneeUserId === meId)
            const offers = queueActions(task, meId)
            const level = levelOf(task)
            const days = daysBetween(task.createdAt)
            const who = task.assigneeUserId
              ? (task.assignee?.name ?? names.get(task.assigneeUserId)?.name ?? '')
              : ''
            return (
              <tr key={task.id} className={mine ? 'is-mine' : undefined}>
                <td data-label={headers[0]}>
                  <span className="iv-queue__task">
                    {say(`bo.task.${task.kind}`) || say('bo.task.other')}
                  </span>
                </td>
                <td data-label={headers[1]}>
                  {name}
                  {detail && <small>{detail}</small>}
                </td>
                <td data-label={headers[2]} className="iv-nowrap">
                  <span className={level === 'ok' ? 'iv-age' : `iv-age iv-age--${level}`}>
                    <Icon name={level === 'red' ? 'warning' : 'clock'} />
                    {days === 0 ? say('bo.age.today') : say('bo.age.days', { n: days })}
                    <span className="iv-sr">{say(`bo.age.sr.${level}`)}</span>
                  </span>
                  {/* D3 v108 `BO-10-contact`: a task core gives no due date says so. */}
                  <small>
                    {task.dueAt
                      ? say('bo.age.due', { date: w.date(task.dueAt) })
                      : say('bo.age.nodue')}
                  </small>
                </td>
                <td data-label={headers[3]}>
                  {who ? (
                    <span className="iv-assignee">
                      <span className="iv-avatar" aria-hidden="true">
                        {initialsOf(who)}
                      </span>
                      {mine ? say('bo.queue.you', { name: short(who) }) : short(who)}
                    </span>
                  ) : (
                    <span className="iv-assignee iv-assignee--none">{say('bo.queue.nobody')}</span>
                  )}
                </td>
                <td>
                  <div className="iv-queue__actions">
                    {offers.forOther && (
                      <span className="iv-queue__for">{say('bo.queue.for_other')}</span>
                    )}
                    {offers.take && (
                      <form action={takeTask}>
                        <input type="hidden" name="task" value={task.id} />
                        <input type="hidden" name="back" value={back} />
                        <button
                          type="submit"
                          className="iv-button iv-button--secondary iv-button--sm"
                        >
                          {say('bo.queue.take')}
                        </button>
                      </form>
                    )}
                    {offers.reassign && (
                      <Link
                        className="iv-button iv-button--tertiary iv-button--sm"
                        href={`${back}${back.includes('?') ? '&' : '?'}reassigner=${task.id}`}
                        scroll={false}
                      >
                        {say('bo.queue.reassign')}
                      </Link>
                    )}
                    {!offers.openTakes ? (
                      <Link
                        className={`iv-button iv-button--${mine ? 'primary' : 'tertiary'} iv-button--sm`}
                        href={href}
                      >
                        {say('bo.queue.open')}
                      </Link>
                    ) : (
                      <form action={openTask}>
                        <input type="hidden" name="task" value={task.id} />
                        <input type="hidden" name="to" value={href} />
                        <input type="hidden" name="back" value={back} />
                        <button
                          type="submit"
                          className={`iv-button iv-button--${mine ? 'primary' : 'tertiary'} iv-button--sm`}
                        >
                          {say('bo.queue.open')}
                        </button>
                      </form>
                    )}
                  </div>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

/** « 7 tâches, dont 3 au-delà d'un seuil ». */
export function countNote(tasks: Task[], w: Words) {
  const over = tasks.filter((t) => levelOf(t) !== 'ok').length
  const count = w.say(`bo.queue.count.${pluralForm(tasks.length, w.locale)}`, { n: tasks.length })
  return over ? w.say('bo.queue.count.over', { count, n: over }) : count
}
