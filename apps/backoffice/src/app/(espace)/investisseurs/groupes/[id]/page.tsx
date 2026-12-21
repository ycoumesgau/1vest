import { Badge, StatusBanner } from '@1vest/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import './group.css'
import {
  groupRecordOf,
  HISTORY_BY,
  HISTORY_FAMILIES,
  historyOf,
  managesTeams,
  teamOf,
} from '../../../../../lib/groups'
import { ordersOf } from '../../../../../lib/records'
import { accountUrl } from '../../../../../lib/salesforce'
import { words } from '../../../../../lib/say'
import { RecordTabs } from '../../../_parts/client'
import { EnterDone } from '../../../_parts/enter'
import { Outcome, one, Page, type Query } from '../../../_parts/frame'
import { HeadActions } from '../../../_parts/head'
import { AccessTab } from './access'
import { BackTo, groupHref, roleWords } from './head'
import { EntitiesTab, HistoryTab, OrdersTab, PERIODS, SalesforceTab } from './tabs'

export const dynamic = 'force-dynamic'

const TABS = ['entites', 'acces', 'souscriptions', 'salesforce', 'historique'] as const
type Tab = (typeof TABS)[number]

/**
 * BO-32 « Fiche groupe client » (D3 v174 `BO-32-groupe`, `BO-32-historique`; v226
 * `BO-32-groupe-etats`, `BO-32-groupe-390`): the group, its entities and people, its team
 * administrators, its contact 1vest and its Salesforce account; then « Entités », « Personnes
 * et accès » (by default), « Souscriptions », « Salesforce », « Historique ». Every staff role
 * reads it; « Modifier un accès » and the rows' changes are the middle office's and the
 * administrators' (`core` decides again, `team.manage`). « Corriger » the contact 1vest
 * (v226 3 and 5) is sales', the middle office's and the administrators' (`client_group.contact`):
 * it opens « Salesforce », where the contact is typed.
 */
export default async function GroupRecordPage({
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
  const record = await groupRecordOf(id)
  if (!record) notFound()
  const roles = w.me?.staffRoles as readonly string[] | undefined
  const manages = managesTeams(roles)
  const tab: Tab = TABS.find((t) => t === one(query.onglet)) ?? 'acces'
  const base = groupHref(id)
  const [team, orders, history] = await Promise.all([
    tab === 'acces' ? teamOf(id) : null,
    tab === 'souscriptions' ? Promise.all(record.entities.map((e) => ordersOf(e.holderId))) : null,
    tab === 'historique' ? historyOf(id) : null,
  ])
  const account = record.group.salesforceId ? accountUrl(record.group.salesforceId) : null
  const people = record.counts.people
  const changed =
    one(query.fait) === 'grp.changed'
      ? team?.members.find((m) => m.grantId === one(query.modifie))
      : undefined
  return (
    <Page title={record.group.name}>
      {changed ? (
        <EnterDone
          title={say('bo.done.grp.changed')}
          text={say('bo.grp.done.changed.sub', {
            name: changed.user.name,
            role: roleWords(changed.role, w).toLowerCase(),
            scope:
              changed.scope.kind === 'client_group'
                ? say('bo.grp.edit.compare.of.client_group')
                : say(`bo.grp.edit.compare.of.${changed.scope.kind}`, {
                    name:
                      changed.scope.kind === 'holder'
                        ? (team?.entities.find((e) => e.holderId === changed.scope.id)?.name ?? '')
                        : (team?.entities
                            .flatMap((e) => e.subscriptions)
                            .find((x) => x.id === changed.scope.id)?.fund ?? ''),
                  }),
          })}
          close={groupHref(id)}
          locale={locale}
        />
      ) : one(query.fait) === 'grp.contact.saved' ? (
        // A toast, not a banner (D3 v240 `BO-32-contact-etats` 2).
        <EnterDone
          title={say('bo.done.grp.contact.saved')}
          text={say('bo.grp.done.contact.saved.sub')}
          close={`${base}?onglet=salesforce`}
          locale={locale}
        />
      ) : one(query.fait) === 'grp.contact.reset' && record.contact ? (
        <EnterDone
          title={say('bo.done.grp.contact.reset')}
          text={say('bo.grp.done.contact.reset.sub', {
            date: w.date(record.contact.at ?? new Date().toISOString()),
          })}
          close={`${base}?onglet=salesforce`}
          locale={locale}
        />
      ) : (
        <Outcome query={query} w={w} />
      )}
      <div className="bo-head bo-grp-head">
        <BackTo href="/investisseurs">{say('bo.grp.back')}</BackTo>
        <HeadActions
          actions={[
            { label: say('bo.grp.graph'), href: groupHref(id, 'graphe'), icon: 'graph' },
            {
              label: say('bo.grp.whosees'),
              href: groupHref(id, 'qui-voit-quoi'),
              icon: 'visibility',
            },
            ...(manages
              ? [
                  {
                    label: say('bo.grp.modify'),
                    href: groupHref(id, 'acces'),
                    icon: 'edit' as const,
                  },
                ]
              : []),
          ]}
          locale={locale}
        />
      </div>
      <div className="iv-box">
        <div className="iv-box__head">
          <h2 className="iv-box__title">{record.group.name}</h2>
          <Badge tone="plain">{say('bo.grp.badge')}</Badge>
        </div>
        <div className="bo-cols bo-cols--2">
          <dl className="iv-kv">
            <dt>{say('bo.grp.kv.entities')}</dt>
            <dd>{record.counts.entities}</dd>
            <dt>{say('bo.grp.kv.people')}</dt>
            <dd>
              {people > 0
                ? say('bo.grp.kv.people.value', { n: people, access: record.counts.withAccess })
                : say('bo.grp.kv.people.none')}
            </dd>
          </dl>
          <dl className="iv-kv">
            <dt>{say(record.admins.length > 1 ? 'bo.grp.kv.admins' : 'bo.grp.kv.admin')}</dt>
            <dd>
              {record.admins.length > 0
                ? new Intl.ListFormat(locale, { type: 'conjunction' }).format(record.admins)
                : say('bo.grp.kv.admin.none')}
            </dd>
            <dt>{say('bo.grp.kv.contact')}</dt>
            <dd>
              {record.contact?.name ?? say('bo.grp.kv.contact.none')}
              {record.mayCorrect && (
                <>
                  {' '}
                  {/* v226 `BO-32-groupe-390` draws the phone's head without it. */}
                  <Link
                    className="iv-link bo-grp-correct"
                    href={`${base}?onglet=salesforce#contact`}
                  >
                    {say('bo.grp.kv.contact.correct')}
                    <span className="iv-sr"> {say('bo.grp.kv.contact.correct.sr')}</span>
                  </Link>
                </>
              )}
            </dd>
            <dt>{say('bo.grp.kv.salesforce')}</dt>
            <dd>
              {account ? (
                <a className="iv-link" href={account} target="_blank" rel="noreferrer">
                  {say('bo.grp.kv.salesforce.open')}
                  <span className="iv-sr">{say('bo.grp.kv.salesforce.open.sr')}</span>
                </a>
              ) : (
                (record.group.salesforceId ?? say('bo.grp.kv.salesforce.none'))
              )}
            </dd>
          </dl>
        </div>
      </div>
      <RecordTabs
        label={say('bo.grp.tabs')}
        locale={locale}
        tabs={TABS.map((t) => ({
          href: `${base}?onglet=${t}`,
          label: say(`bo.grp.tab.${t}`),
          current: t === tab,
        }))}
      />
      {tab === 'entites' && <EntitiesTab record={record} w={w} />}
      {tab === 'acces' &&
        (team ? (
          <AccessTab team={team} manages={manages} just={changed?.grantId} w={w} />
        ) : (
          <StatusBanner tone="error" wide locale={locale}>
            {say('bo.grp.unavailable')}
          </StatusBanner>
        ))}
      {tab === 'souscriptions' && (
        <OrdersTab
          orders={(orders ?? []).flatMap((list) => list ?? [])}
          names={new Map(record.entities.map((e) => [e.holderId, e.name]))}
          w={w}
        />
      )}
      {tab === 'salesforce' && <SalesforceTab record={record} w={w} />}
      {tab === 'historique' && (
        <HistoryTab
          id={id}
          lines={history?.items ?? null}
          createdAt={history?.createdAt ?? record.group.createdAt}
          query={{
            family: HISTORY_FAMILIES.find((f) => f === one(query.evenement)) ?? '',
            by: HISTORY_BY.find((b) => b === one(query.par)) ?? '',
            period: PERIODS.find((p) => p === one(query.periode)) ?? 'all',
            q: (one(query.q) ?? '').slice(0, 100),
            page: Math.trunc(Number(one(query.page))) || 1,
          }}
          w={w}
        />
      )}
    </Page>
  )
}
