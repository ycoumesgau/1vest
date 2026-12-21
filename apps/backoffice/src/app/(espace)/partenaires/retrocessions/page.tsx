import { EmptyState, Icon } from '@1vest/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { retro } from '../../../../lib/core'
import {
  lastEndedQuarter,
  nextQuarter,
  quarterFacts,
  quarterOf,
  type RetroList,
  rowState,
  type StaffRow,
  since,
} from '../../../../lib/retro'
import { short as shortName, type Words, words } from '../../../../lib/say'
import { Outcome, Page, type Query } from '../../_parts/frame'
import { approveRetro } from '../actions'
import { PartnerTabs } from '../tabs'
import { Down } from './down'
import './retrocessions.css'

export const dynamic = 'force-dynamic'

const BADGE = {
  neutral: '',
  info: ' iv-badge--info',
  warning: ' iv-badge--warning',
  success: ' iv-badge--success',
}

/** Today, in Paris: what « depuis 28 jours » counts from, and whether a quarter can be launched. */
const parisToday = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date())

/**
 * BO-84 « Rétrocessions » (D3 v143 `BO-84-retrocessions`): the last quarter issued in four
 * figures, its statements, one per firm, with what each waits for and the one act it offers
 * there, and the quarters launched before. `core` serves it to the retrocession staff only.
 */
export default async function RetrocessionsPage({ searchParams }: { searchParams: Query }) {
  const query = await searchParams
  const w = await words()
  const { say } = w
  const answer = await retro.list()
  if (answer.status === 404) notFound()
  if (answer.status !== 200)
    return (
      <Page>
        <PartnerTabs current="retro" w={w} />
        <Down title={say('bo.ret.list.unavailable')} href="/partenaires/retrocessions" w={w} />
      </Page>
    )
  const list = answer.body
  const run = list.runs[0]
  return (
    <Page>
      <Outcome query={query} w={w} />
      <PartnerTabs current="retro" w={w} />
      {!run ? (
        <>
          <EmptyState
            icon="document"
            title={say('bo.ret.list.empty')}
            headingLevel="h2"
            box
            action={
              <Link
                className="iv-button iv-button--primary"
                href="/partenaires/retrocessions/lancer"
              >
                {say('bo.ret.list.launch')}
              </Link>
            }
          >
            {say('bo.ret.list.empty.body', {
              quarter: quarterOf(lastEndedQuarter(parisToday()).start, w),
              date: w.date(lastEndedQuarter(parisToday()).end),
            })}
          </EmptyState>
          <p className="iv-note">
            <Icon name="info" />
            <span>{say('bo.ret.list.empty.note')}</span>
          </p>
        </>
      ) : (
        <>
          <Quarter list={list} w={w} />
          <Statements list={list} w={w} />
          {list.runs.length > 0 && <Runs list={list} w={w} />}
          <p className="iv-note">
            <Icon name="info" />
            <span>{say('bo.ret.list.note')}</span>
          </p>
        </>
      )}
    </Page>
  )
}

const count = (w: Words, key: string, n: number) =>
  w.say(n === 1 ? `bo.ret.list.${key}.one` : `bo.ret.list.${key}.many`, { n })

/** The quarter's head: its dates, its four figures, and when the next one can be launched. */
function Quarter({ list, w }: { list: RetroList; w: Words }) {
  const { say } = w
  const run = list.runs[0] as RetroList['runs'][number]
  const today = parisToday()
  const facts = quarterFacts(list.statements, today)
  const next = nextQuarter(run)
  return (
    <section className="iv-box" aria-labelledby="bo84l-q">
      <div className="iv-box__head">
        <h2 className="iv-box__title" id="bo84l-q">
          {quarterOf(run.period.start, w)}
        </h2>
        <span className="iv-muted">
          {say('bo.ret.list.period', {
            from: w.date(run.period.start).slice(0, 5),
            to: w.date(run.period.end),
            date: w.date(run.issuedAt),
          })}
        </span>
      </div>
      <div className="bo-stack">
        <dl className="iv-facts bo84l-facts" aria-label={say('bo.ret.list.facts')}>
          <div>
            <dt>{say('bo.ret.list.facts.issued')}</dt>
            <dd>
              {w.money(facts.issued.amount)}
              <small>
                {say('bo.ret.list.facts.issued.sub', {
                  firms: count(w, 'firms', facts.issued.firms),
                  lines: count(w, 'lines', facts.issued.lines),
                })}
              </small>
            </dd>
          </div>
          <div>
            <dt>{say('bo.ret.list.facts.todo')}</dt>
            <dd>
              {w.money(facts.todo.amount)}
              <small>{count(w, 'statements', facts.todo.count)}</small>
            </dd>
          </div>
          <div>
            <dt>{say('bo.ret.list.facts.held')}</dt>
            <dd>
              {w.money(facts.held.amount)}
              <small>
                {facts.held.count > 0
                  ? say(
                      facts.held.count === 1
                        ? 'bo.ret.list.facts.held.sub.one'
                        : 'bo.ret.list.facts.held.sub.many',
                      {
                        statements: count(w, 'statements', facts.held.count),
                        since: since(facts.held.days, w),
                      },
                    )
                  : count(w, 'statements', 0)}
              </small>
            </dd>
          </div>
          <div>
            <dt>{say('bo.ret.list.facts.paid')}</dt>
            <dd>
              {w.money(facts.paid.amount)}
              <small>{count(w, 'statements', facts.paid.count)}</small>
            </dd>
          </div>
        </dl>
        {today > next.end && (
          <div className="bo-row">
            <Link
              className="iv-button iv-button--secondary"
              href="/partenaires/retrocessions/lancer"
            >
              {say('bo.ret.list.launch')}
            </Link>
          </div>
        )}
        {today <= next.end && (
          <div className="bo-row">
            <button
              type="button"
              className="iv-button iv-button--secondary"
              aria-disabled="true"
              aria-describedby="bo84l-when"
            >
              {say('bo.ret.list.launch')}
            </button>
            <p className="iv-note bo84l-when" id="bo84l-when">
              <Icon name="clock" />
              <span>
                {say('bo.ret.list.launch.when', {
                  quarter: quarterOf(next.start, w),
                  date: w.date(next.end),
                })}
              </span>
            </p>
          </div>
        )}
      </div>
    </section>
  )
}

/** « Relevés du 3e trimestre 2026 »: one row per firm, its state and its one act. */
function Statements({ list, w }: { list: RetroList; w: Words }) {
  const { say } = w
  const run = list.runs[0] as RetroList['runs'][number]
  const me = w.me?.user.id ?? null
  const today = parisToday()
  const now = new Date().toISOString()
  const sum = (pick: (r: StaffRow) => number) => list.statements.reduce((n, r) => n + pick(r), 0)
  return (
    // biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div
    // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus
    <div className="iv-datatable-wrap" tabIndex={0} role="region" aria-labelledby="bo84l-releves">
      <table className="iv-datatable iv-datatable--dense">
        <caption id="bo84l-releves">
          {say('bo.ret.list.caption', { quarter: quarterOf(run.period.start, w) })}
          <small>
            {say('bo.ret.list.caption.note', {
              date: w.date(now),
              time: w.time(now),
              threshold: w.money(list.threshold),
            })}
          </small>
        </caption>
        <thead>
          <tr>
            <th scope="col">{say('bo.ret.list.col.firm')}</th>
            <th scope="col" className="is-num bo84l-amount">
              {say('bo.ret.list.col.net')}
            </th>
            <th scope="col" className="is-num bo84l-amount">
              {say('bo.ret.list.col.gross')}
            </th>
            <th scope="col" className="bo84l-state">
              {say('bo.ret.list.col.state')}
            </th>
            <th scope="col" className="bo84l-acts">
              <span className="iv-sr">{say('bo.ret.list.col.actions')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {list.statements.map((r) => {
            const state = rowState(r, w, me, today)
            const href = `/partenaires/retrocessions/${encodeURIComponent(r.id)}`
            const what = say('bo.ret.list.what', { firm: r.firm.name })
            return (
              <tr key={r.id}>
                <td>
                  <b>{r.firm.name}</b>
                  <span className="bo-sub">
                    {say('bo.ret.list.number', {
                      number: r.number,
                      lines: count(w, 'lines', r.lineCount),
                    })}
                  </span>
                </td>
                <td className="is-num">{w.money(r.amountBeforeTax)}</td>
                <td className="is-num">{w.money(r.amountWithTax)}</td>
                <td>
                  <span className={`iv-badge${BADGE[state.tone]}`}>{state.badge}</span>
                  <span className="bo-sub">{state.line}</span>
                </td>
                <td>
                  <span className="bo-row bo84l-row">
                    <Link className="iv-button iv-button--secondary iv-button--sm" href={href}>
                      {say('bo.ret.list.see')}
                      <span className="iv-sr">{what}</span>
                    </Link>
                    {state.act === 'pay' && (
                      <Link
                        className="iv-button iv-button--primary iv-button--sm"
                        href={`${href}?payer=1`}
                        aria-haspopup="dialog"
                      >
                        {say('bo.ret.pay')}
                        <span className="iv-sr">{what}</span>
                      </Link>
                    )}
                    {state.act === 'approve' && (
                      <form action={approveRetro} className="bo-contents">
                        <input type="hidden" name="statement" value={r.id} />
                        <button
                          type="submit"
                          className="iv-button iv-button--primary iv-button--sm"
                        >
                          {say('bo.ret.approve')}
                          <span className="iv-sr">{what}</span>
                        </button>
                      </form>
                    )}
                  </span>
                </td>
              </tr>
            )
          })}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">{say('bo.ret.list.total')}</th>
            <td className="is-num">{w.money(sum((r) => r.amountBeforeTax))}</td>
            <td className="is-num">{w.money(sum((r) => r.amountWithTax))}</td>
            <td colSpan={2} />
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

/** « Lancements passés »: each quarter issued, who launched it, and what of it is paid. */
function Runs({ list, w }: { list: RetroList; w: Words }) {
  const { say } = w
  return (
    // biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div
    // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus
    <div className="iv-datatable-wrap" tabIndex={0} role="region" aria-labelledby="bo84l-lots">
      <table className="iv-datatable">
        <caption id="bo84l-lots">{say('bo.ret.list.runs')}</caption>
        <thead>
          <tr>
            <th scope="col">{say('bo.ret.list.runs.col.run')}</th>
            <th scope="col" className="bo84l-author">
              {say('bo.ret.list.runs.col.author')}
            </th>
            <th scope="col" className="is-num">
              {say('bo.ret.list.runs.col.firms')}
            </th>
            <th scope="col" className="is-num">
              {say('bo.ret.list.runs.col.lines')}
            </th>
            <th scope="col" className="is-num">
              {say('bo.ret.list.runs.col.amount')}
            </th>
            <th scope="col" className="is-num">
              {say('bo.ret.list.runs.col.paid')}
            </th>
          </tr>
        </thead>
        <tbody>
          {list.runs.map((run) => (
            <tr key={run.id}>
              <th scope="row" className="iv-datatable__rowhead">
                {say('bo.ret.list.runs.at', {
                  date: w.date(run.issuedAt),
                  time: w.time(run.issuedAt),
                })}
                <small>
                  {say('bo.ret.list.runs.sub', {
                    quarter: quarterOf(run.period.start, w),
                    funds: count(w, 'funds', run.funds),
                  })}
                </small>
              </th>
              <td>{run.author ? shortName(run.author) : ''}</td>
              <td className="is-num">{run.firms}</td>
              <td className="is-num">{run.lines}</td>
              <td className="is-num">{w.money(run.amount)}</td>
              <td className="is-num">{w.money(run.paid)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
