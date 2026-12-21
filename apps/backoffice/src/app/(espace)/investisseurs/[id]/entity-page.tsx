import { Icon } from '@1vest/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { bo } from '../../../../lib/core'
import { ordersMark, readsAsCompliance, type StaffRoles } from '../../../../lib/holders'
import { ordersOf, positionsOf } from '../../../../lib/records'
import type { Words } from '../../../../lib/say'
import { staff } from '../../../../lib/subjects'
import { RecordTabs } from '../../_parts/client'
import { Outcome, one, Page, type Query } from '../../_parts/frame'
import { HeadActions } from '../../_parts/head'
import { EntityHead, EntitySummary, HouseholdCard } from './entity'
import { RecordHistory } from './parts'
import { DocumentsTab, OrdersTab, PositionsTab } from './tabs'

/** BO-33's tabs (D3 v92): no « Dossier », which is compliance's BO-42. */
const TABS = ['synthese', 'souscriptions', 'positions', 'documents', 'historique'] as const
type Tab = (typeof TABS)[number]

/**
 * BO-32, the group's record, built beside this one (lot 6): linked once its page is on `main`, so
 * that no link ends in a missing page (AGENTS.md, section 6).
 */
export const GROUP_PAGE = true
export const groupHref = (id: string) => (GROUP_PAGE ? `/investisseurs/groupes/${id}` : null)

/**
 * BO-33 « Fiche entité » (D3 v92 `BO-33-entite`, v174 `-390`, v226 `-etats` and `-onglets-390`):
 * an LP entity as every staff role reads it, from `GET holders/{id}/entity-record`. Its file is
 * reviewed in BO-42, compliance's: « Ouvrir le dossier » is theirs alone. The other tabs are
 * BO-31's, as the canvas draws them.
 */
export async function EntityRecordPage({
  id,
  query,
  w,
}: {
  id: string
  query: Awaited<Query>
  w: Words
}) {
  const { say, locale } = w
  const tab: Tab = TABS.find((t) => t === one(query.onglet)) ?? 'synthese'
  const [record, orders, positions, docs, names] = await Promise.all([
    bo.entityRecord(id),
    ordersOf(id),
    tab === 'positions' ? positionsOf(id) : null,
    // A staff read of a document is traced (auth ADR): read only on its tab.
    tab === 'documents' ? bo.holderDocuments(id) : null,
    tab === 'historique' ? staff() : null,
  ])
  if (!record) notFound()
  const roles = w.me?.staffRoles as StaffRoles
  const compliance = readsAsCompliance(roles)
  const base = `/investisseurs/${id}`
  const group = record.holder.group
  const subsMark = ordersMark(orders ?? [], { userId: w.me?.user.id, roles: [...(roles ?? [])] })
  const household = record.holder.household
  return (
    <Page title={record.holder.name}>
      <Outcome query={query} w={w} />
      <div className="bo-head">
        <Link
          className="iv-link iv-link--back"
          href={(group && groupHref(group.id)) || '/investisseurs'}
        >
          <Icon name="chevron-left" />
          {group && groupHref(group.id) ? group.name : say('bo.inv.title')}
        </Link>
        <HeadActions
          actions={
            compliance && record.file
              ? [{ label: say('bo.er.open.file'), href: `/conformite/entites/${record.file.id}` }]
              : []
          }
          locale={locale}
        />
      </div>
      {household ? (
        <div className="bo33-headcols">
          <EntityHead record={record} w={w} groupHref={groupHref} />
          <HouseholdCard record={record} w={w} />
        </div>
      ) : (
        <EntityHead record={record} w={w} groupHref={groupHref} />
      )}
      <RecordTabs
        label={say('bo.er.tabs')}
        locale={locale}
        tabs={TABS.map((t) => ({
          href: `${base}?onglet=${t}`,
          label: say(`bo.rec.tab.${t}`),
          current: t === tab,
          ...(t === 'souscriptions' && subsMark
            ? subsMark.mine
              ? {
                  count: subsMark.count,
                  todo: true,
                  said: say(
                    subsMark.count === 1 ? 'bo.rec.tab.subs.mine' : 'bo.rec.tab.subs.mine.many',
                    { n: subsMark.count },
                  ),
                }
              : {
                  points: { info: subsMark.count },
                  said: say(
                    subsMark.count === 1 ? 'bo.rec.tab.subs.other' : 'bo.rec.tab.subs.other.many',
                    { n: subsMark.count },
                  ),
                }
            : {}),
        }))}
      />
      {tab === 'synthese' && <EntitySummary record={record} w={w} compliance={compliance} />}
      {tab === 'positions' && <PositionsTab read={positions} orders={orders ?? []} w={w} phone />}
      {tab === 'souscriptions' && (
        <OrdersTab orders={orders} w={w} firm={household?.firm ?? null} phone />
      )}
      {tab === 'documents' && (
        <DocumentsTab
          docs={docs}
          orders={orders ?? []}
          w={w}
          q={one(query.q) ?? ''}
          base={base}
          advised={Boolean(household?.firm)}
          whose="holder"
          phone
        />
      )}
      {tab === 'historique' && names && (
        <RecordHistory id={id} w={w} names={names} compliance={compliance} she={false} phone />
      )}
    </Page>
  )
}
