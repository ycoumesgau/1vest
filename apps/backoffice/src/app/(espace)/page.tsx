import { ButtonLink, Icon } from '@1vest/ui'
import Link from 'next/link'
import { bo } from '../../lib/core'
import { words } from '../../lib/say'
import { ViewSwitch } from './_parts/client'
import { Outcome, one, Page, type Query, ReassignPanel } from './_parts/frame'
import { byAge, countNote, isLate, TaskTable } from './_parts/tasks'

export const dynamic = 'force-dynamic'

const VIEWS = ['moi', 'role', 'retard'] as const
type View = (typeof VIEWS)[number]

/**
 * BO-10, the work queue (D3 v92, `Main`): one list, filtered on the roles of the user, with the
 * views « Pour moi », « Pour mon rôle » and « En retard ».
 */
export default async function WorkQueue({ searchParams }: { searchParams: Query }) {
  const query = await searchParams
  const w = await words()
  const { say } = w
  const view: View = VIEWS.find((v) => v === one(query.vue)) ?? 'role'
  const roles: string[] = w.me?.staffRoles ?? []
  const all = (await bo.tasks()) ?? []
  const mine = all.filter((t) => !t.role || roles.includes(t.role) || roles.includes('admin'))
  const shown = (
    view === 'moi'
      ? all.filter((t) => t.assigneeUserId === w.me?.user.id)
      : view === 'retard'
        ? mine.filter(isLate)
        : mine
  ).sort(byAge)
  const role = roles.find((r) => r !== 'admin') ?? roles[0]
  const back = view === 'role' ? '/' : `/?vue=${view}`
  const now = new Date().toISOString()
  return (
    <Page>
      <Outcome query={query} w={w} />
      <div className="bo-head">
        <ViewSwitch
          label={say('bo.queue.views')}
          name="vue"
          value={view}
          options={VIEWS.map((v) => ({ value: v, label: say(`bo.queue.view.${v}`) }))}
        />
        {/* D3 v174 `Main`: BO-12 « Pilotage » opens from the work queue. */}
        <ButtonLink as={Link} href="/pilotage" variant="secondary" icon="dashboard">
          {say('bo.pil.open')}
        </ButtonLink>
      </div>
      <TaskTable
        id="bo10-titre"
        caption={say(`bo.queue.caption.${role ?? 'other'}`) || say('bo.queue.caption.other')}
        note={say('bo.queue.note', {
          count: countNote(shown, w),
          day: say('bo.today', { date: w.day(now), time: w.time(now) }),
        })}
        tasks={shown}
        w={w}
        back={back}
      />
      <div className="bo-stack">
        {/* D3 v98 `BO-10-commercial`: the sales queue says what its task is, not the age. */}
        <p className="iv-note">
          <Icon name="info" />
          {role === 'sales' ? (
            <span>
              <b>{say('bo.rel.legend.title')}</b> {say('bo.rel.legend')}
            </span>
          ) : (
            <span>
              <b>{say('bo.queue.age.title')}</b> {say('bo.queue.age.help')}
            </span>
          )}
        </p>
        <p className="iv-note">
          <Icon name="info" />
          <span>{say('bo.queue.open.help')}</span>
        </p>
      </div>
      <ReassignPanel task={all.find((t) => t.id === one(query.reassigner))} back={back} w={w} />
    </Page>
  )
}
