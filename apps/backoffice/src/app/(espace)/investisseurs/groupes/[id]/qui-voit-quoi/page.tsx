import { Avatar, Icon, type IconName, WhoSees, WhoSeesObject, type WhoSeesRow } from '@1vest/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import '../group.css'
import {
  managesTeams,
  reachOf,
  type Team,
  type TeamMember,
  teamOf,
} from '../../../../../../lib/groups'
import { short, type Words, words } from '../../../../../../lib/say'
import { one, Page, type Query } from '../../../../_parts/frame'
import { HeadActions } from '../../../../_parts/head'
import { BackTo, groupHref, lastDay, roleWords, sideOf } from '../head'

export const dynamic = 'force-dynamic'

const ROLE_ICON: Record<TeamMember['role'], IconName> = {
  viewer: 'visibility',
  preparer: 'edit',
  signatory: 'signature',
  team_admin: 'key',
}

/** A right its end date ended (D3 v226 `BO-34-acces-etats` 6): nothing left, the past kept. */
function Ended({ m, w }: { m: TeamMember; w: Words }) {
  const { say } = w
  const date = m.endsAt ? w.date(lastDay(m.endsAt)) : ''
  return (
    <WhoSees
      id="bo34-qvq"
      title={say('bo.grp.who.title', { name: m.user.name })}
      subject={{ person: m.user.name, sub: say('bo.grp.who.meta.ended', { date }) }}
      rows={[
        {
          key: 'ended',
          lead: <WhoSeesObject icon="block" title={say('bo.grp.who.ended.nothing')} />,
          can: { icon: 'block', text: say('bo.grp.who.ended.since', { date }) },
          why: { icon: 'clock', text: say('bo.grp.who.meta.ended', { date }) },
        },
      ]}
      not={`${say('bo.grp.who.notLabel')} ${say('bo.grp.who.ended.not')}`}
    />
  )
}

/** What one person sees and why (D3 v174 `BO-34-qui-voit-quoi`), and what she does not. */
function Sees({ m, team, w }: { m: TeamMember; team: Team; w: Words }) {
  const { say, locale } = w
  if (team.ended.includes(m) && m.endsAt) return <Ended m={m} w={w} />
  const role = roleWords(m.role, w)
  const until = m.endsAt ? w.date(lastDay(m.endsAt)) : null
  const can = { icon: ROLE_ICON[m.role], text: say(`bo.grp.who.can.${m.role}`) }
  const first = say(`bo.grp.who.why.${m.scope.kind}`, { role })
  const why = (text: string) => ({
    icon: (until ? 'clock' : 'key') as IconName,
    text: until ? say('bo.grp.who.why.until', { why: text, date: until }) : text,
  })
  const same = say('bo.grp.who.why.same')
  const reach = reachOf(m.scope, team.entities)
  const rows: WhoSeesRow[] = []
  if (m.scope.kind === 'subscription') {
    const holder = team.entities.find((e) => e.subscriptions.some((s) => s.id === m.scope.id))
    const fund = holder?.subscriptions.find((s) => s.id === m.scope.id)?.fund ?? m.scope.name
    rows.push({
      key: 'sub',
      lead: (
        <WhoSeesObject
          icon="document"
          title={say('bo.grp.who.obj.subscription', { fund })}
          sub={holder?.name}
        />
      ),
      can,
      why: why(first),
    })
    rows.push({
      key: 'docs',
      lead: (
        <WhoSeesObject
          icon="folder"
          title={say('bo.grp.who.obj.documents')}
          sub={say('bo.grp.who.obj.documents.sub')}
        />
      ),
      can,
      why: why(same),
    })
  } else {
    for (const e of team.entities.filter((x) => reach.holders.has(x.holderId))) {
      rows.push({
        key: e.holderId,
        lead: <WhoSeesObject icon="entity" title={e.name} sub={say('bo.grp.who.obj.entity')} />,
        can,
        why: why(rows.length === 0 ? first : same),
      })
      rows.push({
        key: `${e.holderId}-pos`,
        lead: (
          <WhoSeesObject
            icon="folder"
            title={say('bo.grp.who.obj.positions', { name: e.name })}
            sub={say('bo.grp.who.obj.positions.sub')}
          />
        ),
        can,
        why: why(same),
      })
    }
    if (m.role === 'team_admin')
      rows.push({
        key: 'team',
        lead: (
          <WhoSeesObject
            icon="group"
            title={say('bo.grp.who.obj.team')}
            sub={say('bo.grp.who.obj.team.sub')}
          />
        ),
        can: { icon: 'key', text: say('bo.grp.who.can.team_admin') },
        why: why(same),
      })
  }
  const not = [
    ...(m.scope.kind !== 'client_group'
      ? [say('bo.grp.who.not.group', { name: team.group.name })]
      : []),
    ...team.entities
      .filter((e) => !reach.holders.has(e.holderId))
      .map((e) => say('bo.grp.who.not.entity', { name: e.name })),
    ...team.entities
      .filter((e) => reach.holders.has(e.holderId) || m.scope.kind === 'subscription')
      .flatMap((e) => e.subscriptions)
      .filter((s) => !reach.subs.has(s.id))
      .map((s) => say('bo.grp.who.not.sub', { fund: s.fund })),
  ]
  const list = new Intl.ListFormat(locale, { type: 'conjunction' }).format(not)
  const sign =
    m.role === 'signatory'
      ? ''
      : say(
          m.scope.kind === 'subscription' ? 'bo.grp.who.nosign.subscription' : 'bo.grp.who.nosign',
        )
  const by = m.grantedBy.kind === 'onevest' ? say('bo.grp.acc.onevest') : short(m.grantedBy.name)
  return (
    <WhoSees
      id="bo34-qvq"
      title={say('bo.grp.who.title', { name: m.user.name })}
      subject={{
        person: m.user.name,
        sub: until
          ? say('bo.grp.who.granted.until', {
              side: sideOf(m, w),
              by,
              date: w.date(m.since),
              until,
            })
          : say('bo.grp.who.granted', { side: sideOf(m, w), by, date: w.date(m.since) }),
      }}
      rows={rows}
      not={
        <>
          {not.length > 0 ? say('bo.grp.who.not', { list }) : say('bo.grp.who.not.nothing')}
          {sign && ` ${sign}`}
        </>
      }
    />
  )
}

/**
 * BO-34 « Qui voit quoi » (D3 v174 `BO-34-qui-voit-quoi`): the people of the group with an access
 * in force, and what the one chosen sees, why, and what she does not. Read only; every staff role.
 */
export default async function WhoSeesWhat({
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
  const asked = one(query.personne)
  const people = [...team.members, ...team.ended]
  const chosen = people.find((m) => m.grantId === asked) ?? team.members[0]
  const manages = managesTeams(w.me?.staffRoles as readonly string[] | undefined)
  const here = groupHref(id, 'qui-voit-quoi')
  return (
    <Page title={say('bo.grp.accessTitle')}>
      <div className="bo-head bo-grp-head">
        <BackTo href={`${groupHref(id)}?onglet=acces`}>
          {say('bo.grp.backToAccess', { name: team.group.name })}
        </BackTo>
        <HeadActions
          actions={
            manages
              ? [
                  {
                    label: say('bo.grp.modify'),
                    href: `${groupHref(id, 'acces')}${chosen ? `?acces=${chosen.grantId}` : ''}`,
                  },
                ]
              : []
          }
          locale={locale}
        />
      </div>
      {people.length === 0 ? (
        <p>{say('bo.grp.who.empty')}</p>
      ) : (
        <div className="bo-cols bo-cols--form bo-grp-who-cols">
          <div className="iv-box">
            <div className="iv-box__head">
              <h2 className="iv-box__title" id="bo34-pers">
                {say('bo.grp.who.people')}
              </h2>
            </div>
            <ul className="iv-list" aria-labelledby="bo34-pers">
              {people.map((m) => {
                const current = m.grantId === chosen?.grantId
                const meta =
                  team.ended.includes(m) && m.endsAt
                    ? say('bo.grp.who.meta.ended', { date: w.date(lastDay(m.endsAt)) })
                    : say(m.outside ? 'bo.grp.who.meta.outside' : 'bo.grp.who.meta', {
                        role: roleWords(m.role, w),
                        scope: say(`bo.grp.who.scope.${m.scope.kind}`),
                      })
                return (
                  <li key={m.grantId}>
                    <Link
                      className="iv-listitem"
                      href={`${here}?personne=${m.grantId}`}
                      aria-current={current || undefined}
                      scroll={false}
                    >
                      <span className="iv-listitem__lead">
                        <Avatar name={m.user.name} size="sm" decorative />
                      </span>
                      <span className="iv-listitem__text">
                        <span className="iv-listitem__title">{m.user.name}</span>
                        <span className="iv-listitem__meta">{meta}</span>
                      </span>
                      {current && (
                        <span className="iv-listitem__trail">
                          <Icon name="chevron-right" size="sm" />
                        </span>
                      )}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
          <div className="bo-stack bo-stack--lg">
            {chosen && <Sees m={chosen} team={team} w={w} />}
            <p className="iv-note">
              <Icon name="info" />
              <span>{say('bo.grp.who.note')}</span>
            </p>
          </div>
        </div>
      )}
    </Page>
  )
}
