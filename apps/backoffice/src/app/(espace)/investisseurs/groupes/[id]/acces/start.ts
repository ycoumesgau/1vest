import type { GrantRole, ScopeKind, Team, TeamMember } from '../../../../../../lib/groups'
import { typedDay } from '../../../../../../lib/paper'
import { lastDay } from '../head'

/** What BO-34's form opens on. `person` is `g:{grantId}` or `i:{invitationId}`. */
export type Start = {
  action: 'invite' | 'change' | 'revoke'
  person: string
  name: string
  email: string
  position: string
  outside: boolean
  /** `kind:id`. */
  scope: string
  role: GrantRole | ''
  /** As the field shows it, `31/03/2027`, or ''. */
  end: string
}

const scopeOf = (s: { kind: ScopeKind; id: string }) => `${s.kind}:${s.id}`

/** An address shown masked (#160: outside the demo mailbox) is not one to send again: left empty. */
export const typeable = (email: string | null | undefined) =>
  email && !email.includes('•') ? email : ''

/** A signatory is invited only as a person whose powers compliance accepted: chosen again by hand. */
const invitable = (role: GrantRole | null | undefined): GrantRole | '' =>
  role && role !== 'signatory' ? role : ''

const blank = (team: Team): Start => ({
  action: 'invite',
  person: '',
  name: '',
  email: '',
  position: '',
  outside: false,
  scope: scopeOf({ kind: 'client_group', id: team.group.id }),
  role: '',
  end: '',
})

/** The Paris day of an instant, `2027-03-31`. */
export const parisDay = (at: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date(at))

/** A member's right as the form shows it; an ended one's end is to type again. */
export const fromMember = (
  m: TeamMember,
  now = Date.now(),
): Pick<Start, 'scope' | 'role' | 'end'> => ({
  scope: scopeOf(m.scope),
  role: m.role,
  end: m.endsAt && Date.parse(m.endsAt) > now ? typedDay(parisDay(lastDay(m.endsAt))) : '',
})

/**
 * The form's first state, from the address the record's row menus give (BO-32 « Personnes et
 * accès »): `?acces={grantId}` changes that right (an ended one too, « Accorder de nouveau »),
 * with `&action=revoke` revokes it; `?invitation={id}&action=revoke` revokes an invitation;
 * `?action=invite&depuis=r:{grantId}|i:{invitationId}` invites again from a past row. Otherwise
 * the first person's right, or an invitation when the team has nobody.
 */
export function startOf(query: Record<string, string | string[] | undefined>, team: Team): Start {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? ''
  const action = one(query.action)
  const grantId = one(query.acces)
  const invitationId = one(query.invitation)
  const base = blank(team)
  const member = [...team.members, ...team.ended].find((m) => m.grantId === grantId)
  if (action === 'revoke' && member && team.members.includes(member))
    return { ...base, action: 'revoke', person: `g:${member.grantId}`, ...fromMember(member) }
  const invitation = team.invitations.find((i) => i.id === invitationId && i.state === 'open')
  if (action === 'revoke' && invitation)
    return { ...base, action: 'revoke', person: `i:${invitation.id}` }
  if (action === 'invite') {
    const [kind, id] = one(query.depuis).split(':')
    const past = (team.past ?? []).find(
      (p) => p.id === id && p.kind === (kind === 'i' ? 'invitation_revoked' : 'grant_revoked'),
    )
    const ended = kind === 'r' ? team.ended.find((m) => m.grantId === id) : undefined
    if (past)
      return {
        ...base,
        name: past.name ?? '',
        email: typeable(past.email),
        scope: scopeOf(past.scope),
        role: invitable(past.role),
      }
    if (ended)
      return {
        ...base,
        name: ended.user.name,
        email: typeable(ended.user.email),
        position: ended.position ?? '',
        outside: ended.outside,
        scope: scopeOf(ended.scope),
        role: invitable(ended.role),
      }
    return base
  }
  const changed = member ?? team.members[0]
  if (changed)
    return { ...base, action: 'change', person: `g:${changed.grantId}`, ...fromMember(changed) }
  return base
}
