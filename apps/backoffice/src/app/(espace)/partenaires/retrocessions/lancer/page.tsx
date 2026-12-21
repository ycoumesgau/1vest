import { Icon, RunAnomalies, RunFacts, Select } from '@1vest/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { outcome } from '../../../../../lib/answers'
import { retro } from '../../../../../lib/core'
import { quarterOf } from '../../../../../lib/retro'
import {
  basesNote,
  joined,
  type RunChoices,
  type RunPreview,
  runAnomalies,
  runSummary,
  sharedNote,
} from '../../../../../lib/retro-run'
import { type Words, words } from '../../../../../lib/say'
import { SubmitOnce } from '../../../_parts/client'
import { Outcome, one, Page, type Query } from '../../../_parts/frame'
import { Region } from '../../../_parts/region'
import { issueRetroRun } from '../../actions'
import { PartnerTabs } from '../../tabs'
import { Down } from '../down'

export const dynamic = 'force-dynamic'

const HERE = '/partenaires/retrocessions/lancer'

/**
 * BO-84 « Lancer un trimestre » (D3 v145 `BO-84-apercu`), steps 1 to 3: choose a quarter and the
 * funds, read the preview `core` computes as the issue would (totals by firm, the anomalies),
 * then issue the statements. The preview is the confirmation (RunLayout, D0 v47): no dialog,
 * nothing to undo after. Step 1 open is not drawn yet (#445): it follows BO-81's choose step.
 */
export default async function LaunchPage({ searchParams }: { searchParams: Query }) {
  const query = await searchParams
  const w = await words()
  const { say } = w
  const answer = await retro.runChoices()
  if (answer.status === 404) notFound()
  if (answer.status !== 200)
    return (
      <Page>
        <PartnerTabs current="retro" w={w} />
        <Down title={say('bo.ret.list.unavailable')} href={HERE} w={w} />
      </Page>
    )
  const choices = answer.body
  const open = choices.quarters.filter((q) => q.state === 'open')
  const editing = one(query.modifier) === '1'
  const asked = one(query.trimestre)
  const quarter = open.find((q) => q.start === asked) ?? (!asked ? open[0] : undefined)
  // A quarter is launched for every fund at once (owner, 01/12, #438): no fund is chosen.
  const fundIds = choices.funds.map((f) => f.id)
  const chosen = !!quarter && !!asked && fundIds.length > 0 && !editing
  const got = chosen ? await retro.runPreview(quarter.start, fundIds) : null
  const preview = got?.status === 200 ? got.body : null
  // What `core` refused (a quarter not next, an issued one), said in the preview's place.
  const why = got && got.status !== 200 ? outcome(got.status, got.body as never) : null
  const here = quarter ? `${HERE}?trimestre=${quarter.start}` : HERE

  return (
    <Page>
      <Outcome query={query} w={w} />
      <PartnerTabs current="retro" w={w} />
      <div className="bo-head">
        <Link className="iv-link iv-link--back" href="/partenaires/retrocessions">
          <Icon name="chevron-left" />
          {say('bo.ret.back')}
        </Link>
      </div>
      <ol className="iv-run" aria-label={say('bo.run.title')}>
        {preview ? (
          <li className="iv-run__step is-done">
            <div className="iv-run__head">
              <span className="iv-run__num" aria-hidden="true">
                <Icon name="check" />
              </span>
              <h2>
                <span className="iv-sr">{say('bo.run.step', { n: 1 })}</span>
                {say('bo.run.choose')}
                <span className="iv-sr">{say('bo.run.state.done')}</span>
              </h2>
              <Link
                className="iv-button iv-button--tertiary iv-button--sm"
                href={`${here}&modifier=1`}
              >
                {say('bo.run.edit')}
                <span className="iv-sr">{say('bo.run.edit.what')}</span>
              </Link>
              <p className="iv-run__summary">{runSummary(preview, w)}</p>
            </div>
          </li>
        ) : (
          <ChooseStep choices={choices} quarter={quarter?.start ?? ''} w={w} />
        )}
        <PreviewStep preview={preview} missing={chosen && !preview} why={why} w={w} />
        <GoStep preview={preview} fundIds={fundIds} back={here} w={w} />
      </ol>
    </Page>
  )
}

function ChooseStep({ choices, quarter, w }: { choices: RunChoices; quarter: string; w: Words }) {
  const { say, locale } = w
  const open = choices.quarters.filter((q) => q.state === 'open')
  const next = choices.quarters.find((q) => q.state === 'not_ended')
  return (
    <li className="iv-run__step is-current" aria-current="step">
      <div className="iv-run__head">
        <span className="iv-run__num" aria-hidden="true">
          {1}
        </span>
        <h2>
          <span className="iv-sr">{say('bo.run.step', { n: 1 })}</span>
          {say('bo.run.choose')}
          <span className="iv-sr">{say('bo.run.state.current')}</span>
        </h2>
      </div>
      <div className="iv-run__body">
        {open.length === 0 ? (
          <p className="iv-note">
            <Icon name="clock" />
            <span>
              {say('bo.run.quarter.none', {
                quarter: next ? quarterOf(next.start, w) : '',
                date: w.date(next?.end ?? null),
              })}
            </span>
          </p>
        ) : (
          <form action={HERE} className="bo-stack">
            <input type="hidden" name="choisi" value="1" />
            <div className="iv-run__fields">
              <Select
                name="trimestre"
                label={say('bo.run.quarter')}
                required
                defaultValue={quarter}
                placeholder={say('bo.compose.choose')}
                options={open.map((q) => ({
                  value: q.start,
                  label: say('bo.run.quarter.option', {
                    quarter: quarterOf(q.start, w),
                    from: w.date(q.start).slice(0, 5),
                    to: w.date(q.end),
                  }),
                }))}
                locale={locale}
              />
            </div>
            <p className="iv-note">
              <Icon name="info" />
              <span>
                {say('bo.run.funds.all', {
                  n: choices.funds.length,
                  funds: joined(
                    choices.funds.map((f) => f.shortName),
                    w,
                  ),
                })}
              </span>
            </p>
            <div>
              <button type="submit" className="iv-button iv-button--secondary">
                {say('bo.run.see')}
              </button>
            </div>
          </form>
        )}
      </div>
    </li>
  )
}

function PreviewStep({
  preview,
  missing,
  why,
  w,
}: {
  preview: RunPreview | null
  missing: boolean
  why: string | null
  w: Words
}) {
  const { say, locale } = w
  const head = (state: 'current' | 'todo') => (
    <div className="iv-run__head">
      <span className="iv-run__num" aria-hidden="true">
        {2}
      </span>
      <h2>
        <span className="iv-sr">{say('bo.run.step', { n: 2 })}</span>
        {say('bo.run.preview')}
        <span className="iv-sr">{say(`bo.run.state.${state}`)}</span>
      </h2>
    </div>
  )
  if (!preview)
    return (
      <li className="iv-run__step is-todo">
        {head('todo')}
        {missing && (
          <div className="iv-run__body">
            <p className="iv-note">
              <Icon name="info" />
              <span>
                {(why && (say(`bo.error.${why}`) || say(`bo.error.${why.split('.')[0]}`))) ||
                  say('bo.run.preview.unavailable')}
              </span>
            </p>
          </div>
        )}
      </li>
    )
  const { totals } = preview
  const anomalies = runAnomalies(preview, w).map((a) => ({
    key: a.key,
    title: a.title,
    detail: a.detail,
    // BO-85 « Attributions » and BO-51 are not built yet: the partners' list.
    href: '/partenaires',
    action: say(a.key === 'loose' ? 'bo.run.loose.action' : 'bo.run.see.firm'),
  }))
  const shared = sharedNote(preview, w)
  return (
    <li className="iv-run__step is-current" aria-current="step">
      {head('current')}
      <div className="iv-run__body">
        <RunFacts
          facts={[
            { label: say('bo.run.fact.firms'), value: String(totals.firms) },
            { label: say('bo.run.fact.lines'), value: String(totals.lines) },
            { label: say('bo.run.fact.amount'), value: w.money(totals.amount) },
            {
              label: say('bo.run.fact.held'),
              value: w.money(totals.held.amount),
              detail: say(
                totals.held.count === 1 ? 'bo.run.fact.held.one' : 'bo.run.fact.held.many',
                {
                  n: totals.held.count,
                },
              ),
            },
          ]}
        />
        {anomalies.length > 0 && (
          <RunAnomalies anomalies={anomalies} linkAs={Link} locale={locale} />
        )}
        {preview.firms.length > 0 ? (
          <Region cls="iv-run__table" by="bo84a-cabinets">
            <table className="iv-datatable">
              <caption id="bo84a-cabinets" className="iv-sr">
                {say('bo.run.table')}
              </caption>
              <thead>
                <tr>
                  <th scope="col">{say('bo.run.col.firm')}</th>
                  <th scope="col" className="is-num" style={{ width: 140 }}>
                    {say('bo.run.col.lines')}
                  </th>
                  <th scope="col" className="is-num" style={{ width: 220 }}>
                    {say('bo.run.col.amount')}
                  </th>
                  <th scope="col" style={{ width: 220 }}>
                    {say('bo.run.col.state')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {preview.firms.map((f) => (
                  <tr key={f.id}>
                    <th scope="row" className="iv-datatable__rowhead">
                      {f.name}
                    </th>
                    <td className="is-num">{f.lines}</td>
                    <td className="is-num">{w.money(f.amount)}</td>
                    <td>
                      {f.holdReasons.length > 0 ? (
                        <span className="iv-badge iv-badge--warning">{say('bo.run.held')}</span>
                      ) : (
                        <span className="iv-badge iv-badge--success">{say('bo.run.ready')}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">
                    {say(totals.firms === 1 ? 'bo.run.total.one' : 'bo.run.total.many', {
                      n: totals.firms,
                    })}
                  </th>
                  <td className="is-num">{totals.lines}</td>
                  <td className="is-num">{w.money(totals.amount)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </Region>
        ) : (
          <p className="iv-note">{say('bo.run.empty')}</p>
        )}
        <p className="iv-note">
          <Icon name="info" />
          <span>{basesNote(preview, w)}</span>
        </p>
        {shared && (
          <p className="iv-note">
            <Icon name="info" />
            <span>
              {shared}{' '}
              {/* BO-85's attributions are not built: the partners' list, as the anomalies' links. */}
              <Link className="iv-link" href="/partenaires">
                {say('bo.run.note.shared.see')}
              </Link>
            </span>
          </p>
        )}
      </div>
    </li>
  )
}

function GoStep({
  preview,
  fundIds,
  back,
  w,
}: {
  preview: RunPreview | null
  fundIds: string[]
  back: string
  w: Words
}) {
  const { say } = w
  const locked = !preview || preview.totals.firms === 0
  const state = !preview || locked ? 'todo' : 'ready'
  const n = preview?.totals.firms ?? 0
  const action = say(n === 1 ? 'bo.run.go.action.one' : 'bo.run.go.action.many', { n })
  return (
    <li className={`iv-run__step is-${state}`}>
      <div className="iv-run__head">
        <span className="iv-run__num" aria-hidden="true">
          {3}
        </span>
        <h2>
          <span className="iv-sr">{say('bo.run.step', { n: 3 })}</span>
          {say('bo.run.go')}
          <span className="iv-sr">{say(`bo.run.state.${state}`)}</span>
        </h2>
      </div>
      {preview && (
        <div className="iv-run__body">
          <form action={issueRetroRun} className="iv-run__go">
            <input type="hidden" name="start" value={preview.period.start} />
            <input type="hidden" name="end" value={preview.period.end} />
            {fundIds.map((id) => (
              <input key={id} type="hidden" name="fundIds" value={id} />
            ))}
            <input type="hidden" name="back" value={back} />
            <p id="bo84a-go">
              <Icon name="info" />
              <span>{say(locked ? 'bo.run.go.locked' : 'bo.run.go.warning')}</span>
            </p>
            {locked ? (
              <button
                type="button"
                className="iv-button iv-button--primary is-locked"
                aria-disabled="true"
                aria-describedby="bo84a-go"
              >
                <Icon name="lock" size="sm" />
                {action}
              </button>
            ) : (
              <SubmitOnce className="iv-button iv-button--primary" label={action} />
            )}
          </form>
        </div>
      )}
    </li>
  )
}
