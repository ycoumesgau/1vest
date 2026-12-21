import { PageTitle } from '@1vest/portal/client'
import { Select, StatusBanner } from '@1vest/ui'
import type { ReactNode } from 'react'
import { bo, type Task } from '../../../lib/core'
import { reassignees } from '../../../lib/queue'
import { short, type Words } from '../../../lib/say'
import { reassignTask } from '../actions'
import { UrlPanel } from './overlay'

/** The query of a page, as Next gives it. */
export type Query = Promise<Record<string, string | string[] | undefined>>
export const one = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value

/** What the last form did, from the address (`?fait=`, `?erreur=`), above the page. */
export function Outcome({
  query,
  w,
}: {
  query: Record<string, string | string[] | undefined>
  w: Words
}) {
  const ok = one(query.fait)
  const error = one(query.erreur)
  if (error)
    return (
      <StatusBanner tone="error" wide locale={w.locale}>
        {w.say(`bo.error.${error}`) ||
          w.say(`bo.error.${error.split('.')[0]}`) ||
          w.say('bo.error.failed')}
      </StatusBanner>
    )
  if (ok)
    return (
      <StatusBanner tone="success" wide locale={w.locale}>
        {w.say(`bo.done.${ok}`) || w.say('bo.done.saved')}
      </StatusBanner>
    )
  return null
}

/** A back-office page: one column of blocks under the shell's title (D3 `bo-page`). */
export function Page({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className="bo-page">
      {title && <PageTitle title={title} />}
      {children}
    </div>
  )
}

/** « Réassigner » (BO-10, BO-40): a colleague of the task's role, in a panel over the list. */
export async function ReassignPanel({
  task,
  back,
  w,
}: {
  task: Task | undefined
  back: string
  w: Words
}) {
  // A task of no team is given to no one: `core` refuses it, and the queue offers no
  // « Réassigner » on it.
  if (!task?.role) return null
  // The members of the task's team, as `core` gives them, but its holder and who decided first.
  const team = await bo.staff(task.role)
  const options = reassignees(team ?? [], task).map((p) => ({ value: p.id, label: short(p.name) }))
  const empty =
    team === null ? 'bo.reassign.failed' : options.length === 0 ? 'bo.reassign.none' : ''
  return (
    <UrlPanel
      close={back}
      title={w.say('bo.reassign.title')}
      sub={w.say(`bo.task.${task.kind}`)}
      form="bo-reassign"
      submit={empty ? undefined : w.say('bo.reassign.submit')}
      locale={w.locale}
    >
      {empty ? (
        <p role={team === null ? 'alert' : undefined}>{w.say(empty)}</p>
      ) : (
        <form id="bo-reassign" action={reassignTask} className="bo-stack">
          <input type="hidden" name="task" value={task.id} />
          <input type="hidden" name="back" value={back} />
          <Select
            name="assignee"
            label={w.say('bo.reassign.to')}
            options={options}
            required
            locale={w.locale}
          />
        </form>
      )}
    </UrlPanel>
  )
}
