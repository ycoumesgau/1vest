import { Badge, Icon, type IconName, RoleTag } from '@1vest/ui'
import {
  ACCESS,
  type GrantRole,
  type PastAccess,
  scopeRows,
  type Team,
  type TeamInvitation,
  type TeamMember,
} from '../../../../../lib/groups'
import { short, type Words } from '../../../../../lib/say'
import { Region } from '../../../_parts/region'
import { groupHref, lastDay, Person, roleWords, SCOPE_ICON, sideOf } from './head'
import { type RowEntry, RowMenu } from './row-menu'

type Line =
  | { kind: 'member'; m: TeamMember }
  | { kind: 'invitation'; i: TeamInvitation }
  | { kind: 'ended'; m: TeamMember }
  | { kind: 'past'; p: PastAccess }

const scopeKey = (scope: { kind: string; id: string }) => `${scope.kind}:${scope.id}`

/**
 * « Personnes et accès » (D3 v174 `BO-32-groupe`, v226 `BO-32-groupe-etats` 2): the tree of the
 * group, its entities and the subscriptions someone reaches, each person under the scope of her
 * right with its role, its dates, who gave it and her powers; the invitations in their scope;
 * then, in grey, the accesses that ended or were revoked. Each row's menu by its state; the
 * middle office and the administrators change, the others see and read the history.
 */
export function AccessTab({
  team,
  manages,
  just,
  w,
}: {
  team: Team
  manages: boolean
  /** The right just changed (`?modifie=`), marked « Modifié à l'instant » (D3 v226 5). */
  just?: string
  w: Words
}) {
  const { say } = w
  const byScope = new Map<string, Line[]>()
  const add = (key: string, line: Line) => byScope.set(key, [...(byScope.get(key) ?? []), line])
  for (const m of team.members) add(scopeKey(m.scope), { kind: 'member', m })
  for (const i of team.invitations) add(scopeKey(i.scope), { kind: 'invitation', i })
  const past: Line[] = [
    ...team.ended.map((m) => ({ kind: 'ended' as const, m })),
    ...(team.past ?? []).map((p) => ({ kind: 'past' as const, p })),
  ]
  const subsOf = new Map(
    team.entities.flatMap((e) => e.subscriptions.map((s) => [s.id, { ...s, holder: e.name }])),
  )
  const rows = scopeRows(team).filter((r) => r.kind !== 'subscription' || byScope.has(scopeKey(r)))
  const nameOfScope = (kind: string, scopeId: string) =>
    kind === 'client_group'
      ? team.group.name
      : kind === 'holder'
        ? (team.entities.find((e) => e.holderId === scopeId)?.name ?? '')
        : say('bo.grp.acc.subscription', { fund: subsOf.get(scopeId)?.fund ?? '' })
  const empty = team.members.length === 0 && team.invitations.length === 0 && past.length === 0
  const today = new Date().toISOString()
  return (
    <>
      <Region cls="iv-datatable-wrap bo-grp-table" by="bo32-arbre">
        <table className="iv-datatable iv-datatable--tight">
          <caption id="bo32-arbre">
            {say('bo.grp.acc.caption')}
            <small>{say('bo.grp.acc.caption.sub', { date: w.date(today) })}</small>
          </caption>
          <thead>
            <tr>
              <th scope="col">{say('bo.grp.acc.col.person')}</th>
              <th scope="col" style={{ width: 146 }}>
                {say('bo.grp.acc.col.scope')}
              </th>
              <th scope="col" style={{ width: 150 }}>
                {say('bo.grp.acc.col.role')}
              </th>
              <th scope="col" style={{ width: 166 }}>
                {say('bo.grp.acc.col.since')}
              </th>
              <th scope="col" style={{ width: 142 }}>
                {say('bo.grp.acc.col.by')}
              </th>
              <th scope="col" style={{ width: 162 }}>
                {say('bo.grp.acc.col.powers')}
              </th>
              <th scope="col" style={{ width: 70 }}>
                <span className="iv-sr">{say('bo.grp.acc.col.actions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {empty && (
              <tr>
                <td colSpan={7}>{say('bo.grp.acc.empty')}</td>
              </tr>
            )}
            {rows.map((r) => {
              const depth = r.depth === 0 ? undefined : `bo-tree-${r.depth}`
              return [
                <tr key={`h-${scopeKey(r)}`}>
                  <th scope="colgroup" colSpan={7} className={depth}>
                    <span className="iv-role">
                      <Icon name={SCOPE_ICON[r.kind]} />
                      {nameOfScope(r.kind, r.id)}
                    </span>
                    <span className="bo-sub">{say(`bo.grp.acc.scope.${r.kind}`)}</span>
                  </th>
                </tr>,
                ...(byScope.get(scopeKey(r)) ?? []).map((line) => (
                  <Row
                    just={just}
                    key={keyOf(line)}
                    line={line}
                    depth={depth}
                    team={team}
                    manages={manages}
                    w={w}
                  />
                )),
              ]
            })}
            {past.map((line) => {
              const kind =
                line.kind === 'past'
                  ? line.p.scope.kind
                  : line.kind === 'ended'
                    ? line.m.scope.kind
                    : 'client_group'
              const depth =
                kind === 'holder' ? 'bo-tree-1' : kind === 'subscription' ? 'bo-tree-2' : undefined
              return (
                <Row
                  just={just}
                  key={keyOf(line)}
                  line={line}
                  depth={depth}
                  team={team}
                  manages={manages}
                  w={w}
                />
              )
            })}
          </tbody>
        </table>
      </Region>
      <div className="iv-box bo-grp-cards">
        {empty && <p className="bo-sub">{say('bo.grp.acc.empty')}</p>}
        <ul className="iv-list" aria-label={say('bo.grp.acc.caption')}>
          {[...rows.flatMap((r) => byScope.get(scopeKey(r)) ?? []), ...past].map((line) => (
            <Row
              as="card"
              just={just}
              key={keyOf(line)}
              line={line}
              depth={undefined}
              team={team}
              manages={manages}
              w={w}
            />
          ))}
        </ul>
      </div>
      <p className="iv-note">
        <Icon name="info" />
        <span>{say('bo.grp.acc.note')}</span>
      </p>
    </>
  )
}

const keyOf = (line: Line) =>
  line.kind === 'member' || line.kind === 'ended'
    ? `${line.kind}-${line.m.grantId}`
    : line.kind === 'invitation'
      ? `i-${line.i.id}`
      : `p-${line.p.kind}-${line.p.id}`

/** « 1vest », or the administrator who gave it. */
function ByCell({
  by,
  w,
}: {
  by: { kind: 'onevest' } | { kind: 'member'; name: string } | null
  w: Words
}) {
  if (!by) return null
  if (by.kind === 'onevest') return <>{w.say('bo.grp.acc.onevest')}</>
  return (
    <>
      {by.name}
      <span className="bo-sub">{w.say('bo.grp.acc.admin')}</span>
    </>
  )
}

/** « Pouvoirs » (D3 v226 2): accepted, to accept, refused; « Sans objet » without any. */
function PowersCell({ m, w }: { m: TeamMember; w: Words }) {
  const { say } = w
  const signing = m.signing ?? []
  const holderId = m.scope.kind === 'holder' ? m.scope.id : m.scope.holder?.id
  const one = signing.find((s) => s.holderId === holderId) ?? signing[0]
  if (!one) return <span className="iv-muted">{say('bo.grp.acc.powers.none')}</span>
  if (one.state === 'accepted')
    return (
      <>
        {say('bo.grp.acc.powers.accepted')}
        <span className="bo-sub">
          {one.at && one.document
            ? say('bo.grp.acc.powers.accepted.on', { date: w.date(one.at), document: one.document })
            : one.at
              ? say('bo.grp.acc.powers.accepted.at', { date: w.date(one.at) })
              : ''}
        </span>
      </>
    )
  if (one.state === 'pending')
    return (
      <>
        <Badge tone="warning">{say('bo.grp.acc.powers.pending')}</Badge>
        <span className="bo-sub">
          {one.at
            ? say('bo.grp.acc.powers.pending.on', { date: w.date(one.at) })
            : say('bo.grp.acc.powers.pending.plain')}
        </span>
      </>
    )
  return (
    <>
      <Badge tone="error">{say('bo.grp.acc.powers.refused')}</Badge>
      <span className="bo-sub">
        {one.reason
          ? say('bo.grp.acc.powers.refused.why', { reason: one.reason })
          : say('bo.grp.acc.powers.refused.plain')}
      </span>
    </>
  )
}

/** One person's row, by its state. */
function Row({
  line,
  depth,
  team,
  manages,
  just,
  as = 'row',
  w,
}: {
  line: Line
  depth: string | undefined
  team: Team
  manages: boolean
  just?: string
  /** Under 600 px, a card of the list (D3 v226 `BO-32-groupe-390` 2): one line per person. */
  as?: 'row' | 'card'
  w: Words
}) {
  const { say } = w
  const id = team.group.id
  const where = (scope: { kind: string; id: string }) =>
    scope.kind === 'holder'
      ? (team.entities.find((e) => e.holderId === scope.id)?.name ?? '')
      : say(`bo.grp.acc.card.${scope.kind}`)
  const card = (
    icon: IconName,
    name: string,
    meta: string[],
    entries: RowEntry[],
    mark = false,
  ) => (
    <li>
      <div className="iv-listitem">
        <span className="iv-listitem__lead">
          <Icon name={icon} />
        </span>
        <span className="iv-listitem__text">
          <span className="iv-listitem__title">
            {name}
            {mark && <Badge tone="info">{say('bo.grp.acc.just')}</Badge>}
          </span>
          <span className="iv-listitem__meta">{meta.filter(Boolean).join(' · ')}</span>
        </span>
        {menu(name, entries)}
      </div>
    </li>
  )
  const history = (name: string) =>
    `${groupHref(id)}?onglet=historique&q=${encodeURIComponent(name)}`
  const on = (kind: string) => say(`bo.grp.acc.on.${kind}`)
  const roleText = (role: GrantRole | null) => (role ? roleWords(role, w) : '')
  const menu = (name: string, entries: RowEntry[]) => (
    <RowMenu label={say('bo.grp.menu', { name })} entries={entries} />
  )
  const byName = (by: PastAccess['by']) =>
    by.kind === 'onevest' ? say('bo.grp.acc.onevest') : by.name
  if (line.kind === 'member') {
    const { m } = line
    const name = m.user.name
    const entries: RowEntry[] = [
      {
        label: say('bo.grp.menu.see'),
        icon: 'visibility',
        href: `${groupHref(id, 'qui-voit-quoi')}?personne=${m.grantId}`,
      },
      ...(manages
        ? [
            {
              label: say('bo.grp.menu.modify'),
              icon: 'edit' as const,
              href: `${groupHref(id, 'acces')}?acces=${m.grantId}`,
            },
          ]
        : []),
      { label: say('bo.grp.menu.history'), icon: 'history', href: history(name) },
      ...(manages
        ? [
            {
              label: say('bo.grp.menu.revoke'),
              icon: 'block' as const,
              danger: true,
              href: `${groupHref(id, 'acces')}?acces=${m.grantId}&action=revoke`,
            },
          ]
        : []),
    ]
    if (as === 'card') {
      const pending = m.signing?.some((x) => x.state === 'pending')
      return card(
        m.role === 'signatory' ? 'signature' : m.role === 'team_admin' ? 'key' : 'person',
        name,
        [
          where(m.scope),
          roleText(m.role),
          pending
            ? say('bo.grp.acc.card.pending')
            : say('bo.grp.acc.card.since', { date: w.date(m.since) }),
        ],
        entries,
        just === m.grantId,
      )
    }
    return (
      <tr>
        <td className={depth}>
          <Person name={name} sub={sideOf(m, w)} email={m.user.email} />
          {just === m.grantId && <Badge tone="info">{say('bo.grp.acc.just')}</Badge>}
        </td>
        <td>{on(m.scope.kind)}</td>
        <td>
          <RoleTag access={ACCESS[m.role]} locale={w.locale} />
        </td>
        <td>
          {w.date(m.since)}
          {m.endsAt ? (
            <span className="iv-until">
              <Icon name="clock" />
              {say('bo.grp.acc.until', { date: w.date(lastDay(m.endsAt)) })}
            </span>
          ) : (
            <span className="bo-sub">{say('bo.grp.acc.noEnd')}</span>
          )}
        </td>
        <td>
          <ByCell by={m.grantedBy} w={w} />
        </td>
        <td>
          <PowersCell m={m} w={w} />
        </td>
        <td>{menu(name, entries)}</td>
      </tr>
    )
  }
  if (line.kind === 'invitation') {
    const { i } = line
    const name = i.name ?? i.email
    const expired = i.state === 'expired'
    const entries: RowEntry[] = [
      ...(manages
        ? [
            {
              label: say('bo.grp.menu.resend'),
              icon: 'send' as const,
              resend: { groupId: id, invitationId: i.id },
            },
          ]
        : []),
      { label: say('bo.grp.menu.history'), icon: 'history', href: history(name) },
      ...(manages && !expired
        ? [
            {
              label: say('bo.grp.menu.revokeInvitation'),
              icon: 'block' as const,
              danger: true,
              href: `${groupHref(id, 'acces')}?invitation=${i.id}&action=revoke`,
            },
          ]
        : []),
    ]
    if (as === 'card')
      return card(
        'mail',
        name,
        [
          where(i.scope),
          roleText(i.role),
          expired
            ? say('bo.grp.acc.card.expired', { date: w.date(i.expiresAt) })
            : say('bo.grp.acc.card.sent', { date: w.date(i.sentAt) }),
        ],
        entries,
      )
    return (
      <tr>
        <td className={depth}>
          <Person name={name} sub={sideOf(i, w)} email={i.name ? i.email : null} />
        </td>
        <td>{on(i.scope.kind)}</td>
        <td>{roleText(i.role)}</td>
        <td>
          {expired ? (
            <>
              <Badge tone="plain">{say('bo.grp.acc.state.expired')}</Badge>
              <span className="bo-sub">
                {say('bo.grp.acc.state.expired.on', {
                  sent: w.date(i.sentAt),
                  expired: w.date(i.expiresAt),
                })}
              </span>
            </>
          ) : (
            <>
              <Badge tone="warning">{say('bo.grp.acc.state.sent')}</Badge>
              <span className="bo-sub">
                {say('bo.grp.acc.state.sent.on', { date: w.date(i.sentAt) })}
              </span>
            </>
          )}
        </td>
        <td>
          <ByCell by={i.invitedBy} w={w} />
        </td>
        <td>
          <span className="iv-muted">{say('bo.grp.acc.powers.none')}</span>
        </td>
        <td>{menu(name, entries)}</td>
      </tr>
    )
  }
  // « Donner un nouvel accès »: an ended right is given again by a change of it (as INV-72's
  // « Accorder de nouveau »); a revoked one, by a new invitation filled from it.
  const again = (query: string): RowEntry[] =>
    manages
      ? [
          {
            label: say('bo.grp.menu.again'),
            icon: 'add',
            href: `${groupHref(id, 'acces')}?${query}`,
          },
        ]
      : []
  if (line.kind === 'ended') {
    const { m } = line
    const name = m.user.name
    if (as === 'card')
      return card(
        'clock',
        name,
        [
          where(m.scope),
          roleText(m.role),
          say('bo.grp.acc.card.ended', { date: m.endsAt ? w.date(lastDay(m.endsAt)) : '' }),
        ],
        [
          ...again(`acces=${m.grantId}`),
          { label: say('bo.grp.menu.history'), icon: 'history', href: history(name) },
        ],
      )
    return (
      <tr className="bo-grp-past">
        <td className={depth}>
          <Person name={name} sub={sideOf(m, w)} email={m.user.email} />
        </td>
        <td>{on(m.scope.kind)}</td>
        <td>{roleText(m.role)}</td>
        <td>
          <Badge tone="plain">{say('bo.grp.acc.state.ended')}</Badge>
          <span className="bo-sub">
            {say('bo.grp.acc.state.ended.on', {
              from: w.date(m.since),
              to: m.endsAt ? w.date(lastDay(m.endsAt)) : '',
            })}
          </span>
        </td>
        <td>
          <ByCell by={m.grantedBy} w={w} />
        </td>
        <td>
          <span className="iv-muted">{say('bo.grp.acc.powers.none')}</span>
        </td>
        <td>
          {menu(name, [
            ...again(`acces=${m.grantId}`),
            { label: say('bo.grp.menu.history'), icon: 'history', href: history(name) },
          ])}
        </td>
      </tr>
    )
  }
  const { p } = line
  const name = p.name ?? p.email ?? ''
  const by = short(byName(p.by))
  if (as === 'card')
    return card(
      'clock',
      name,
      [
        where(p.scope),
        roleText(p.role),
        say(p.kind === 'grant_revoked' ? 'bo.grp.acc.card.revoked' : 'bo.grp.acc.card.withdrawn', {
          date: w.date(p.at),
        }),
      ],
      [
        ...again(`action=invite&depuis=${p.kind === 'grant_revoked' ? 'r' : 'i'}:${p.id}`),
        { label: say('bo.grp.menu.history'), icon: 'history', href: history(name) },
      ],
    )
  return (
    <tr className="bo-grp-past">
      <td className={depth}>
        <Person name={name} email={p.name ? p.email : null} />
      </td>
      <td>{on(p.scope.kind)}</td>
      <td>{roleText(p.role)}</td>
      <td>
        <Badge tone="plain">
          {say(
            p.kind === 'grant_revoked'
              ? 'bo.grp.acc.state.revoked'
              : 'bo.grp.acc.state.invitationRevoked',
          )}
        </Badge>
        <span className="bo-sub">
          {p.reason
            ? say('bo.grp.acc.state.byWhy', { date: w.date(p.at), by, reason: p.reason })
            : say('bo.grp.acc.state.by', { date: w.date(p.at), by })}
        </span>
      </td>
      <td>
        <ByCell by={null} w={w} />
      </td>
      <td>
        <span className="iv-muted">{say('bo.grp.acc.powers.none')}</span>
      </td>
      <td>
        {menu(name, [
          ...again(`action=invite&depuis=${p.kind === 'grant_revoked' ? 'r' : 'i'}:${p.id}`),
          { label: say('bo.grp.menu.history'), icon: 'history', href: history(name) },
        ])}
      </td>
    </tr>
  )
}
