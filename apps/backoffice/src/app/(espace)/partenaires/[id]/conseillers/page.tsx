import { Badge, EmptyState, Icon } from '@1vest/ui'
import { firms } from '../../../../../lib/core'
import {
  adviserEmpty,
  clientsIn,
  type FirmAdviser,
  genderOf,
  type StaffFirm,
} from '../../../../../lib/firms'
import { type Words, words } from '../../../../../lib/say'
import type { Query } from '../../../_parts/frame'
import { FirmRecord, refused } from '../record'

export const dynamic = 'force-dynamic'

function Row({ a, labels, w }: { a: FirmAdviser; labels: string[]; w: Words }) {
  const { say } = w
  const g = genderOf(a.civility)
  return (
    <tr>
      <td data-label={labels[0]}>
        <b>{a.name}</b>
        {a.email && <span className="bo-sub">{a.email}</span>}
      </td>
      <td data-label={labels[1]}>
        {say(a.head ? `bo.firm.advisers.role.head.${g}` : `bo.firm.advisers.role.adviser.${g}`)}
        {a.role === 'firm_admin' && (
          <span className="bo-sub">{say(`bo.firm.advisers.admin.${g}`)}</span>
        )}
      </td>
      <td className="is-num" data-label={labels[2]}>
        {a.clients}
        {a.clients > 0 && (
          <span className="bo-sub">
            {say(
              a.households === 1 ? 'bo.firm.count.households.one' : 'bo.firm.count.households.many',
              { n: a.households },
            )}
          </span>
        )}
      </td>
      <td className="is-num" data-label={labels[3]}>
        {a.assets ? (
          w.money(a.assets.amount, a.assets.currency, 0)
        ) : (
          // An adviser with no client (D3 v179, 15): « Aucun ».
          <span className="iv-muted">{say(adviserEmpty(a).assets)}</span>
        )}
      </td>
      <td className="is-num" data-label={labels[4]}>
        {adviserEmpty(a).ordersAsNumber ? (
          a.inProgress
        ) : (
          <span className="iv-muted">{say('bo.firm.clients.orders.none')}</span>
        )}
      </td>
      <td data-label={labels[5]}>
        {a.lastSignInAt ? (
          say('bo.firm.advisers.signin', {
            date: w.date(a.lastSignInAt),
            time: w.time(a.lastSignInAt),
          })
        ) : (
          <>
            <span className="iv-muted">{say('bo.firm.advisers.signin.never')}</span>
            <span className="bo-sub">
              {say('bo.firm.advisers.created', { date: w.date(a.accountCreatedAt) })}
            </span>
          </>
        )}
      </td>
      <td data-label={labels[6]}>
        <Badge tone="success">{say('bo.firm.advisers.active')}</Badge>
      </td>
    </tr>
  )
}

function Advisers({ f, list, w }: { f: StaffFirm; list: FirmAdviser[]; w: Words }) {
  const { say } = w
  if (list.length === 0)
    return (
      <EmptyState icon="person" title={say('bo.firm.advisers.empty.title')} box>
        {say('bo.firm.advisers.empty.text')}
      </EmptyState>
    )
  const labels = [
    say('bo.firm.advisers.col.name'),
    say('bo.firm.advisers.col.role'),
    say('bo.firm.advisers.col.clients'),
    say('bo.firm.advisers.col.assets'),
    say('bo.firm.advisers.col.orders'),
    say('bo.firm.advisers.col.signin'),
    say('bo.firm.advisers.col.state'),
  ]
  return (
    <>
      {
        // biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div
        <div
          className="iv-datatable-wrap"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus
          tabIndex={0}
          role="region"
          aria-labelledby="bo51c"
        >
          <table className="iv-datatable iv-datatable--compact iv-datatable--dense iv-datatable--stack bo51-stack">
            <caption id="bo51c">
              {say('bo.firm.advisers.caption')}
              <small>
                {say(f.clients === 0 ? 'bo.firm.advisers.text.none' : 'bo.firm.advisers.text', {
                  advisers: say(
                    list.length === 1
                      ? 'bo.firm.advisers.count.one'
                      : 'bo.firm.advisers.count.many',
                    { n: list.length },
                  ),
                  clients: clientsIn(f.clients, f.households, w),
                })}
              </small>
            </caption>
            <thead>
              <tr>
                <th scope="col">{labels[0]}</th>
                <th scope="col" className="bo51c-role">
                  {labels[1]}
                </th>
                <th scope="col" className="is-num bo51c-clients">
                  {labels[2]}
                </th>
                <th scope="col" className="is-num bo51c-assets">
                  {labels[3]}
                </th>
                <th scope="col" className="is-num bo51c-orders">
                  {labels[4]}
                </th>
                <th scope="col" className="bo51c-signin">
                  {labels[5]}
                </th>
                <th scope="col" className="bo51c-state">
                  {labels[6]}
                </th>
              </tr>
            </thead>
            <tbody>
              {list.map((a) => (
                <Row key={a.id} a={a} labels={labels} w={w} />
              ))}
            </tbody>
          </table>
        </div>
      }
      <p className="iv-note">
        <Icon name="info" />
        <span>{say('bo.firm.advisers.note')}</span>
      </p>
    </>
  )
}

/**
 * BO-51 « Conseillers » (D3 v176 `BO-51-conseillers`): the firm's active members, their clients,
 * assets, orders in progress and last sign-in. « Suspendre » (P1, a write with a reason) is not
 * built yet: no button.
 */
export default async function FirmAdvisers({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Query
}) {
  const { id } = await params
  const query = await searchParams
  const w = await words()
  const [read, tab] = await Promise.all([firms.one(id), firms.advisers(id)])
  refused(read.status)
  refused(tab.status)
  const ok = read.status === 200 && tab.status === 200
  return (
    <FirmRecord
      id={id}
      firm={read.status === 200 ? read.body : null}
      tab="advisers"
      readable={ok}
      down={w.say('bo.firm.advisers.unavailable')}
      query={query}
      w={w}
    >
      {ok && <Advisers f={read.body} list={tab.body} w={w} />}
    </FirmRecord>
  )
}
