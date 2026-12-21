import { notFound, redirect } from 'next/navigation'
import '../group.css'
import { managesTeams, teamOf } from '../../../../../../lib/groups'
import { words } from '../../../../../../lib/say'
import { Page, type Query } from '../../../../_parts/frame'
import { HeadActions } from '../../../../_parts/head'
import { BackTo, groupHref } from '../head'
import { AccessForm } from './form'
import { parisDay, startOf } from './start'

export const dynamic = 'force-dynamic'

/**
 * BO-34 « Modifier un accès » (D3 v174 `BO-34-modification`, v226 `BO-34-acces-etats`): 1vest
 * invites, changes or revokes an access of the LP's team when the team cannot, on its written
 * request. Middle office and administrators (`team.manage`); `core` decides every right again.
 */
export default async function ChangeAccess({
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
  const team = await teamOf(id)
  if (!team) notFound()
  if (!managesTeams(w.me?.staffRoles as readonly string[] | undefined))
    redirect(`${groupHref(id)}?onglet=acces`)
  const start = startOf(query, team)
  return (
    <Page title={say('bo.grp.accessTitle')}>
      <div className="bo-head bo-grp-head">
        <BackTo href={`${groupHref(id)}?onglet=acces`}>
          {say('bo.grp.backToAccess', { name: team.group.name })}
        </BackTo>
        <HeadActions
          actions={[{ label: say('bo.grp.whosees'), href: groupHref(id, 'qui-voit-quoi') }]}
          locale={locale}
        />
      </div>
      <AccessForm
        key={JSON.stringify(start)}
        team={team}
        start={start}
        locale={locale}
        today={parisDay(new Date().toISOString())}
      />
    </Page>
  )
}
