import { Avatar, Icon } from '@1vest/ui'
import Link from 'next/link'
import type { ReactNode } from 'react'
import type { GrantRole, ScopeKind, TeamMember } from '../../../../../lib/groups'
import type { Words } from '../../../../../lib/say'

/** The pages of a group: its record, the graph, « Qui voit quoi », « Modifier un accès ». */
export const groupHref = (id: string, page?: 'graphe' | 'qui-voit-quoi' | 'acces') =>
  `/investisseurs/groupes/${encodeURIComponent(id)}${page ? `/${page}` : ''}`

/** The icon of a scope (D3: the group, an entity, a subscription). */
export const SCOPE_ICON = {
  client_group: 'graph',
  holder: 'entity',
  subscription: 'document',
} as const satisfies Record<ScopeKind, string>

/** The role in words, as the kit names it (`ui.role.*`). */
export const roleWords = (role: GrantRole, w: Words) =>
  w.say(`ui.role.${role === 'viewer' ? 'reader' : role === 'team_admin' ? 'admin' : role}`)

/** The last day a right holds: `endsAt` is the midnight after it. */
export const lastDay = (endsAt: string) => new Date(Date.parse(endsAt) - 86_400_000).toISOString()

/** « Interne, président », « Conseil externe, avocat ». */
export const sideOf = (m: Pick<TeamMember, 'outside' | 'position'>, w: Words) => {
  const side = w.say(m.outside ? 'bo.grp.acc.outside' : 'bo.grp.acc.inside')
  return m.position ? w.say('bo.grp.acc.side', { side, position: m.position }) : side
}

/** A person of the team (D3 `iv-who`): initials, name, side and function, address. */
export function Person({
  name,
  sub,
  email,
}: {
  name: string
  sub?: ReactNode
  email?: string | null
}) {
  return (
    <span className="iv-who bo-grp-who">
      <Avatar name={name} size="sm" decorative />
      <span>
        <b>{name}</b>
        {sub && <small>{sub}</small>}
        {email && <small>{email}</small>}
      </span>
    </span>
  )
}

/** The back link of a page under the record. */
export function BackTo({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link className="iv-link iv-link--back" href={href}>
      <Icon name="chevron-left" />
      {children}
    </Link>
  )
}
