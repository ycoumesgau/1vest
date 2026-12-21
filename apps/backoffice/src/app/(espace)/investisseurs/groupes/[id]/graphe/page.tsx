import { Icon } from '@1vest/ui'
import { notFound } from 'next/navigation'
import '../group.css'
import { groupRecordOf, teamOf } from '../../../../../../lib/groups'
import { ordersOf } from '../../../../../../lib/records'
import { words } from '../../../../../../lib/say'
import { one, Page, type Query } from '../../../../_parts/frame'
import { BackTo, groupHref } from '../head'
import { GroupGraph } from './graph'
import { type Facts, groupGraph } from './nodes'

export const dynamic = 'force-dynamic'

/** BO-32 « Vue en graphe »: read only; each node opens its page. */
export default async function GroupGraphPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Query
}) {
  const { id } = await params
  const query = await searchParams
  const w = await words()
  const { say, locale } = w
  const [record, team] = await Promise.all([groupRecordOf(id), teamOf(id)])
  if (!record || !team) notFound()
  const lists = await Promise.all(team.entities.map((e) => ordersOf(e.holderId)))
  const facts: Facts = {
    files: new Map(record.entities.map((e) => [e.holderId, e.file?.status ?? null])),
    forms: new Map(record.entities.map((e) => [e.holderId, e.legalForm])),
    orders: new Map(
      lists.flatMap((list) =>
        (list ?? []).map((o) => [
          o.id,
          { amount: o.amount, currency: o.currency, status: o.status },
        ]),
      ),
    ),
  }
  const outside = one(query.externes) !== 'non'
  const { nodes, edges } = groupGraph(team, facts, outside, w)
  const today = w.date(new Date().toISOString())
  const subs = team.entities.some((e) => e.subscriptions.length > 0)
  return (
    <Page title={record.group.name}>
      <div className="bo-head bo-grp-head">
        <BackTo href={groupHref(id)}>{say('bo.grp.backTo', { name: record.group.name })}</BackTo>
      </div>
      <GroupGraph
        label={say('bo.grp.graph.label', { name: record.group.name })}
        nodes={nodes}
        edges={edges}
        subject={id}
        outside={outside}
        texts={{
          title: say('bo.grp.graph'),
          readonly: say('bo.grp.graph.readonly', { date: today }),
          outside: say('bo.grp.graph.outside'),
          subject: say('bo.grp.graph.subject'),
          legend: say('bo.grp.graph.legend'),
          zoomIn: say('bo.own.zoom.in'),
          zoomOut: say('bo.own.zoom.out'),
        }}
        locale={locale}
      />
      {!subs && <p className="bo-sub">{say('bo.grp.graph.noSubs')}</p>}
      <div className="bo-cols bo-cols--2">
        <p className="iv-note">
          <Icon name="info" />
          <span>{say('bo.grp.graph.note')}</span>
        </p>
        <p className="iv-note">
          <Icon name="lock" />
          <span>{say('bo.grp.graph.note.ubo')}</span>
        </p>
      </div>
    </Page>
  )
}
