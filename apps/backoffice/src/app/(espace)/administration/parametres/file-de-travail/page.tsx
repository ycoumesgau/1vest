import '../parameters.css'
import { Icon, PageColumns } from '@1vest/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { bo } from '../../../../../lib/core'
import {
  delayChanges,
  delayRows,
  REQUEST_DUE,
  requestDueChanges,
  TASK_DELAYS,
} from '../../../../../lib/delays'
import { addDaysIso, parisToday } from '../../../../../lib/emailed'
import { short, words } from '../../../../../lib/say'
import { RecordTabs } from '../../../_parts/client'
import { Outcome, one, Page, type Query } from '../../../_parts/frame'
import { adminParameters, adminTabs } from '../../tabs'
import { familyLinks } from '../families'
import { RequestDueForm } from './due-form'
import { DelaysForm } from './form'

export const dynamic = 'force-dynamic'

/**
 * BO-94 « Paramètres », family « File de travail » (D3 v98 `BO-94-file`): the delay and the alert
 * of each kind of task, in working days, held by `core` as `work.task_delays` (#253). Where
 * it shows, the latest changes from the parameter's history, and the audit note. « Conformité »
 * is its neighbour in the list of sections (#574).
 */
export default async function TaskDelays({ searchParams }: { searchParams: Query }) {
  const query = await searchParams
  const w = await words()
  const { say, locale } = w
  if (!w.me?.staffRoles.includes('admin')) notFound()
  const params = await adminParameters()
  const parameter = params.find((p) => p.key === TASK_DELAYS)
  if (!parameter) notFound()
  const rows = delayRows(parameter.value)
  const history = (await bo.parameterHistory(TASK_DELAYS)) ?? null
  const changes = history ? delayChanges(history) : []
  const task = (kind: string) => say(`bo.task.${kind}`) || kind
  // « Échéance d'une demande » (D3 v209, #972): the delay in force, `core`'s default while unset.
  const held = params.find((p) => p.key === REQUEST_DUE)?.value
  const fallback = Number.isInteger(held) ? null : await bo.requestDueDefault()
  const dueDays = Number.isInteger(held) ? (held as number) : (fallback?.days ?? 7)
  const dueHistory = requestDueChanges((await bo.parameterHistory(REQUEST_DUE)) ?? [])
  // A refusal of the field is said under it, not above the page.
  const erreur = one(query.erreur)
  const dueError = erreur?.startsWith('invalid.request_due.') ? say(`bo.error.${erreur}`) : null
  // The day in Paris, as `core` dates a request.
  const today = parisToday()
  const dueExample = addDaysIso(today, dueDays)
  return (
    <Page>
      <Outcome query={dueError ? { ...query, erreur: undefined } : query} w={w} />
      <RecordTabs
        label={say('bo.admin.tabs')}
        locale={locale}
        tabs={await adminTabs(w, 'params')}
      />
      <PageColumns
        sections={{
          label: say('bo.params.families'),
          links: familyLinks(w, 'work', params),
        }}
        main={
          <div className="bo-stack bo-stack--lg">
            <DelaysForm
              lines={rows.map((r) => ({
                kind: r.kind,
                task: task(r.kind),
                role: say(`bo.owner.${r.role}`) || r.role,
                delay: r.delay,
                alert: r.alert,
                delayLabel: say('bo.params.work.delay.sr', { task: task(r.kind) }),
                alertLabel: say('bo.params.work.alert.sr', { task: task(r.kind) }),
              }))}
              words={{
                title: say('bo.params.family.work'),
                caption: say('bo.params.work.caption'),
                kind: say('bo.params.work.kind'),
                role: say('bo.params.work.role'),
                delay: say('bo.params.work.delay'),
                alert: say('bo.params.work.alert'),
                save: say('bo.params.save'),
                unchanged: say('bo.params.unchanged'),
              }}
            >
              <p>{say('bo.params.work.lead')}</p>
              <p className="iv-note">
                <Icon name="info" />
                <span>{say('bo.params.work.note')}</span>
              </p>
            </DelaysForm>
            <RequestDueForm
              days={dueDays}
              error={dueError}
              words={{
                title: say('bo.params.due.title'),
                label: say('bo.params.due.label'),
                unit: say('bo.params.due.unit'),
                help: say('bo.params.due.help'),
                save: say('bo.params.save'),
                unchanged: say('bo.params.unchanged'),
              }}
            >
              <p className="bo-sub">
                {say('bo.params.due.example', {
                  n: dueDays,
                  today: w.date(today),
                  due: w.date(dueExample),
                })}
              </p>
            </RequestDueForm>
            <PageColumns
              halves
              main={
                <div className="iv-box">
                  <div className="iv-box__head">
                    <h2 className="iv-box__title">{say('bo.params.where')}</h2>
                  </div>
                  <dl className="iv-kv iv-kv--stacked">
                    <dt>{say('bo.params.where.queues')}</dt>
                    <dd>
                      {say('bo.params.where.queues.text')}{' '}
                      <Link className="iv-link" href="/">
                        {say('bo.params.where.mo')}
                      </Link>
                      {', '}
                      <Link className="iv-link" href="/conformite">
                        {say('bo.params.where.co')}
                      </Link>
                      {', '}
                      <Link className="iv-link" href="/">
                        {say('bo.params.where.sa')}
                      </Link>
                    </dd>
                    <dt>{say('bo.params.where.counts')}</dt>
                    <dd>{say('bo.params.where.counts.text')}</dd>
                  </dl>
                </div>
              }
              side={
                history && (
                  <div className="iv-box">
                    <div className="iv-box__head">
                      <h2 className="iv-box__title">{say('bo.params.changes')}</h2>
                    </div>
                    <dl className="iv-kv iv-kv--stacked">
                      {dueHistory.map((c) => (
                        <div key={`due-${c.at}`} style={{ display: 'contents' }}>
                          <dt>{say('bo.params.due.label')}</dt>
                          <dd>
                            {say('bo.params.due.change', {
                              after: c.after,
                              before: c.before ?? fallback?.days ?? 7,
                            })}
                            <span className="bo-sub">
                              {c.by
                                ? say('bo.params.change.by', {
                                    date: w.date(c.at),
                                    name: short(c.by.name),
                                  })
                                : say('bo.params.change.origin')}
                            </span>
                          </dd>
                        </div>
                      ))}
                      {changes.map((c) => (
                        <div key={`${c.kind}-${c.change}-${c.at}`} style={{ display: 'contents' }}>
                          <dt>{task(c.kind)}</dt>
                          <dd>
                            {c.change === 'new'
                              ? say(
                                  c.delay === 1
                                    ? 'bo.params.change.new.one'
                                    : 'bo.params.change.new',
                                  {
                                    n: c.delay,
                                  },
                                )
                              : say(`bo.params.change.${c.change}`, {
                                  before: c.before,
                                  after: c.after,
                                })}
                            <span className="bo-sub">
                              {c.by
                                ? say('bo.params.change.by', {
                                    date: w.date(c.at),
                                    name: short(c.by.name),
                                  })
                                : say('bo.params.change.origin')}
                            </span>
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                )
              }
            />
            <p className="iv-note">
              <Icon name="info" />
              <span>{say('bo.params.audit')}</span>
            </p>
          </div>
        }
      />
    </Page>
  )
}
