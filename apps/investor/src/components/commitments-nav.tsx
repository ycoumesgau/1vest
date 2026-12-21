import { t } from '@1vest/i18n'
import { PageHead } from '@1vest/portal/client'
import { PortfolioTabs } from '@/components/operations'
import { api } from '@/lib/core'
import { groupId, readGroup } from '@/lib/group'
import { sayer } from '@/lib/text'

/**
 * Engagements' tabs for an LP team (D1 v236 `CalendrierInstit`, v269 `AssembleesVotes`; PRD 9.3,
 * decided on 28 November 2026): « Vue d'ensemble » (INV-24), « Calendrier » (INV-27) and
 * « Assemblées et votes » (INV-29) with the votes the session's entities still have to give, as
 * the menu counts them (`core`'s `consultation.to_vote`, D1 (suite) v57 3 a: none once given).
 * « Opérations » joins with INV-23's team tab. On the calendar and the assemblies, the perimeter
 * over the title as on the overview (v269: « Groupe Montclar, tout le groupe »), which sets its own.
 */
export async function CommitmentsNav({ current }: { current: 'overview' | 'calendar' | 'votes' }) {
  const [x, counts] = await Promise.all([sayer(), api.counts()])
  const votes = counts?.sections?.commitments?.kinds?.['consultation.to_vote'] ?? 0
  const id = current === 'overview' ? null : await groupId()
  const group = id ? await readGroup(id) : null
  const tabs = (
    <PortfolioTabs
      label={x.say('portal.nav.investor.portfolio')}
      tabs={[
        {
          href: '/engagements',
          label: x.say('inv.ops.tab.overview'),
          current: current === 'overview',
        },
        {
          href: '/engagements/calendrier',
          label: x.say('inv.ops.tab.calendar'),
          current: current === 'calendar',
        },
        {
          href: '/engagements/assemblees',
          label: x.say('inv.vote.tab'),
          current: current === 'votes',
          ...(votes > 0
            ? {
                count: votes,
                todo: true,
                said: x.say(votes === 1 ? 'inv.vote.tab.todo.one' : 'inv.vote.tab.todo.many', {
                  count: votes,
                }),
              }
            : {}),
        },
      ]}
      locale={x.l}
    />
  )
  if (!group) return tabs
  return (
    <>
      <PageHead
        title={t('portal.nav.investor.portfolio', x.l)}
        overline={
          group.entities.length === 1
            ? (group.entities[0]?.name ?? '')
            : x.say('inv.scope.group', { group: group.group.name })
        }
      />
      {tabs}
    </>
  )
}
