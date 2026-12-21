import { Icon } from '@1vest/ui'
import Link from 'next/link'
import { bo, fileOf, type Task } from '../../../lib/core'
import { words } from '../../../lib/say'
import { ViewSwitch } from '../_parts/client'
import { Outcome, one, Page, type Query, ReassignPanel } from '../_parts/frame'
import { byAge, countNote, isLate, TaskTable } from '../_parts/tasks'

export const dynamic = 'force-dynamic'

const WHO = ['moi', 'tous'] as const
const WHEN = ['cours', 'retard'] as const

/** The four lists of BO-40, by kind of task (PRD BO-40, D3 `BO-40-conformite`). */
async function listOf(task: Task): Promise<'files' | 'hits' | 'second' | 'reviews' | null> {
  if (task.kind === 'screening_hit') return 'hits'
  if (task.kind === 'second_look' || task.kind === 'debit_exception') return 'second'
  if (task.kind === 'decide_restriction' || task.kind === 'reminder_escalation') return 'reviews'
  if (task.kind === 'review_file') {
    const file = task.investorFileId ? await fileOf(task.investorFileId) : null
    return file?.status === 'update_due' ? 'reviews' : 'files'
  }
  return null
}

/**
 * BO-40, the compliance queue (D3 v92, `BO-40-conformite`): files to review, matches to review,
 * second looks and reviews due, with the columns and actions of the work queue.
 */
export default async function ComplianceQueue({ searchParams }: { searchParams: Query }) {
  const query = await searchParams
  const w = await words()
  const { say } = w
  const who = WHO.find((v) => v === one(query.pour)) ?? 'tous'
  const when = WHEN.find((v) => v === one(query.afficher)) ?? 'cours'
  const all = ((await bo.tasks()) ?? []).filter((t) => t.role === 'compliance' || !t.role)
  const shown = all
    .filter((t) => who === 'tous' || t.assigneeUserId === w.me?.user.id)
    .filter((t) => when === 'cours' || isLate(t))
    .sort(byAge)
  const lists = {
    files: [] as Task[],
    hits: [] as Task[],
    second: [] as Task[],
    reviews: [] as Task[],
  }
  for (const task of shown) {
    const list = await listOf(task)
    if (list) lists[list].push(task)
  }
  const params = new URLSearchParams()
  if (who !== 'tous') params.set('pour', who)
  if (when !== 'cours') params.set('afficher', when)
  const back = params.size ? `/conformite?${params}` : '/conformite'
  const now = new Date().toISOString()
  // BO-45 is compliance's (screen inventory), not an administrator's.
  const reviews = (w.me?.staffRoles as string[] | undefined)?.includes('compliance') ?? false
  return (
    <Page>
      <Outcome query={query} w={w} />
      <div className="bo-head">
        <div className="bo-row">
          <div className="bo-mine">
            <span className="bo-mine__label" id="bo40-pour">
              {say('bo.compliance.who')}
            </span>
            <ViewSwitch
              label={say('bo.compliance.who')}
              name="pour"
              value={who}
              options={WHO.map((v) => ({ value: v, label: say(`bo.compliance.who.${v}`) }))}
            />
          </div>
          <div className="bo-mine">
            <span className="bo-mine__label" id="bo40-delai">
              {say('bo.compliance.when')}
            </span>
            <ViewSwitch
              label={say('bo.compliance.when')}
              name="afficher"
              value={when}
              options={WHEN.map((v) => ({ value: v, label: say(`bo.compliance.when.${v}`) }))}
            />
          </div>
        </div>
      </div>
      <p className="bo-sub">
        {say('bo.compliance.note', {
          day: say('bo.today', { date: w.day(now), time: w.time(now) }),
        })}
      </p>
      {(['files', 'hits', 'second', 'reviews'] as const).map((list) => (
        <TaskTable
          key={list}
          id={`bo40-${list}`}
          caption={say(`bo.compliance.${list}`)}
          note={
            list === 'second' ? (
              `${countNote(lists[list], w)}. ${say('bo.compliance.second.note')}`
            ) : list === 'reviews' && reviews ? (
              // D3 v172 `BO-40-conformite`: the reviews' caption leads to BO-45 (#574).
              <>
                {`${countNote(lists[list], w)}. `}
                <Link className="iv-link" href="/conformite/revues">
                  {say('bo.reviews.link')}
                </Link>
              </>
            ) : list === 'hits' && reviews ? (
              // D3 v172 `BO-40-conformite`: the matches' caption leads to BO-44 (#574).
              <>
                {`${countNote(lists[list], w)}. `}
                <Link className="iv-link" href="/conformite/criblage">
                  {say('bo.screening.link')}
                </Link>
              </>
            ) : (
              countNote(lists[list], w)
            )
          }
          tasks={lists[list]}
          w={w}
          back={back}
        />
      ))}
      <p className="iv-note">
        <Icon name="info" />
        <span>{say('bo.compliance.help')}</span>
      </p>
      <ReassignPanel task={all.find((t) => t.id === one(query.reassigner))} back={back} w={w} />
    </Page>
  )
}
