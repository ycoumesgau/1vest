import { ID } from '@/lib/core'
import type { TeamRole } from '@/lib/team'

/**
 * INV-72's acts on the team, as the screen builds them and as `core` answers them: plain
 * functions, kept out of the server actions so that only the actions are callable from a page.
 */

export type RightTo = {
  role: TeamRole
  clientGroupId?: string | null
  holderId?: string | null
  subscriptionId?: string | null
  endsOn?: string | null
}

export type NewMember = RightTo & {
  name: string
  email: string
  outside: boolean
  personId?: string | null
  locale: 'fr' | 'en'
}

export type TeamAct =
  | { act: 'invite'; member: NewMember }
  | { act: 'change'; grantId: string; to: RightTo }
  | { act: 'end'; grantId: string }
  | { act: 'cancel_invitation'; invitationId: string }

/** Why `core` refused: a field and its reason, or one of the code's states. */
export type TeamRefusal =
  | { kind: 'field'; field: string; reason: string }
  | { kind: 'code'; reason: 'invalid' | 'attempts' | 'expired' }
  | { kind: 'too_many' }
  | { kind: 'changed' }
  | { kind: 'failed' }

export type CodeAnswer = { ok: true; to: string; at: string } | { ok: false; refusal: TeamRefusal }
export type DoneAnswer = { ok: true } | { ok: false; refusal: TeamRefusal }

export type Body = { error?: string; current?: string; fields?: Record<string, string> }

/**
 * `core`'s answer read for the screen. A right or a scope that is no longer there (another person
 * changed the team, 403, 404, 409, `grant`, `scope: not_this_group`) is « La liste a changé »;
 * the last manager kept stays its own words (`EquipeActions` 3 c).
 */
export function refusalOf(status: number, body: Body): TeamRefusal {
  if (status === 429) return { kind: 'too_many' }
  if (status === 403 || status === 404 || status === 409) return { kind: 'changed' }
  const fields = body?.fields ?? {}
  const code = fields.code
  if (code === 'invalid' || code === 'attempts' || code === 'expired')
    return { kind: 'code', reason: code }
  if (fields.grant === 'last_team_admin')
    return { kind: 'field', field: 'grant', reason: 'last_team_admin' }
  if (fields.grant || fields.scope === 'not_this_group') return { kind: 'changed' }
  const [field, reason] = Object.entries(fields)[0] ?? []
  if (status === 400 && field && reason) return { kind: 'field', field, reason }
  return { kind: 'failed' }
}

export const id = (v: unknown): v is string => typeof v === 'string' && ID.test(v)
const optional = (v: unknown) => v === null || v === undefined || id(v)
const text = (v: unknown) => (typeof v === 'string' ? v : '')

/** The right as the form gives it, and nothing else; null when an id is not one. */
function rightOf(to: RightTo): RightTo | null {
  if (!to || typeof to !== 'object') return null
  if (!optional(to?.clientGroupId) || !optional(to?.holderId) || !optional(to?.subscriptionId))
    return null
  return {
    role: to.role,
    clientGroupId: to.clientGroupId ?? null,
    holderId: to.holderId ?? null,
    subscriptionId: to.subscriptionId ?? null,
    endsOn: typeof to.endsOn === 'string' ? to.endsOn : null,
  }
}

/**
 * The act as the screen builds it, rebuilt field by field: what the browser adds is not sent,
 * an act the screen does not make is refused here (`core` refuses it too).
 */
export function cleanAct(act: TeamAct): TeamAct | null {
  if (!act || typeof act !== 'object') return null
  switch (act.act) {
    case 'invite': {
      const right = rightOf(act.member)
      if (!right || !optional(act.member?.personId)) return null
      return {
        act: 'invite',
        member: {
          ...right,
          name: text(act.member.name),
          email: text(act.member.email),
          outside: act.member.outside === true,
          personId: act.member.personId ?? null,
          locale: act.member.locale === 'en' ? 'en' : 'fr',
        },
      }
    }
    case 'change': {
      const right = rightOf(act.to)
      return id(act.grantId) && right ? { act: 'change', grantId: act.grantId, to: right } : null
    }
    case 'end':
      return id(act.grantId) ? { act: 'end', grantId: act.grantId } : null
    case 'cancel_invitation':
      return id(act.invitationId)
        ? { act: 'cancel_invitation', invitationId: act.invitationId }
        : null
    default:
      return null
  }
}
