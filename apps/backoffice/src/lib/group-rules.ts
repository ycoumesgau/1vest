import type { GrantRole, HistoryLine, ScopeKind, Team, TeamEntity } from './groups'

/**
 * BO-32 and BO-34's pure rules (D3 v174, v226), without a call of `core`: what the pages, the
 * client form of « Modifier un accès » and their tests share.
 */

/** The kit's role of a grant role (`RoleTag`). */
export const ACCESS: Record<GrantRole, 'reader' | 'preparer' | 'signatory' | 'admin'> = {
  viewer: 'reader',
  preparer: 'preparer',
  signatory: 'signatory',
  team_admin: 'admin',
}

/**
 * The roles each role's actions contain (`core`'s `GRANT_RIGHTS`: the roles are not nested, a
 * team administrator does not prepare). A change to a role outside this list widens the right
 * (BO-34 rule 3), as `core` decides it.
 */
const WITHIN: Record<GrantRole, GrantRole[]> = {
  viewer: ['viewer'],
  preparer: ['viewer', 'preparer'],
  signatory: ['viewer', 'preparer', 'signatory'],
  team_admin: ['viewer', 'team_admin'],
}

/** The roles each scope takes (BO-34 rules 1 and 2): one subscription is read or prepared only. */
export const ROLES_ON: Record<ScopeKind, GrantRole[]> = {
  client_group: ['viewer', 'preparer', 'team_admin'],
  holder: ['viewer', 'preparer', 'signatory', 'team_admin'],
  subscription: ['viewer', 'preparer'],
}

/** The entities and subscriptions a scope reaches, from the team's shape. */
export function reachOf(
  scope: { kind: ScopeKind; id: string },
  entities: TeamEntity[],
): { holders: Set<string>; subs: Set<string> } {
  if (scope.kind === 'client_group')
    return {
      holders: new Set(entities.map((e) => e.holderId)),
      subs: new Set(entities.flatMap((e) => e.subscriptions.map((s) => s.id))),
    }
  if (scope.kind === 'holder') {
    const e = entities.find((x) => x.holderId === scope.id)
    return { holders: new Set([scope.id]), subs: new Set(e?.subscriptions.map((s) => s.id) ?? []) }
  }
  return { holders: new Set(), subs: new Set([scope.id]) }
}

/**
 * Whether a change widens a right (BO-34 rule 3, the written request required): a role that may do
 * what the old one could not (team administrator to preparer too),
 * a scope reaching something the old one did not, an end later or none where there was one.
 * Narrowing needs none (D3 v226 `BO-34-acces-etats` 2).
 */
export function widens(
  from: { role: GrantRole; scope: { kind: ScopeKind; id: string }; endsAt: string | null } | null,
  to: { role: GrantRole; scope: { kind: ScopeKind; id: string }; endsOn: string | null },
  entities: TeamEntity[],
): boolean {
  if (!from) return true
  if (!WITHIN[from.role].includes(to.role)) return true
  const was = reachOf(from.scope, entities)
  const will = reachOf(to.scope, entities)
  if (to.scope.kind === 'client_group' && from.scope.kind !== 'client_group') return true
  if ([...will.holders].some((h) => !was.holders.has(h))) return true
  if ([...will.subs].some((s) => !was.subs.has(s))) return true
  if (from.endsAt && (!to.endsOn || Date.parse(`${to.endsOn}T23:59:59Z`) > Date.parse(from.endsAt)))
    return true
  return false
}

/** Two letters for a scope's group line: `client_group` first, then each entity, its subscriptions under it. */
export type ScopeRow = { kind: ScopeKind; id: string; name: string; depth: 0 | 1 | 2 }

/** The rows of « Personnes et accès » in their order: the group, each entity, its subscriptions. */
export function scopeRows(team: Team): ScopeRow[] {
  const rows: ScopeRow[] = [
    { kind: 'client_group', id: team.group.id, name: team.group.name, depth: 0 },
  ]
  for (const e of team.entities) {
    rows.push({ kind: 'holder', id: e.holderId, name: e.name, depth: 1 })
    for (const s of e.subscriptions)
      rows.push({ kind: 'subscription', id: s.id, name: s.fund, depth: 2 })
  }
  return rows
}

/** Whether a session's staff roles manage an LP's team (BO-34: middle office and admin). */
export const managesTeams = (roles: readonly string[] | undefined) =>
  (roles ?? []).some((r) => r === 'middle_office' || r === 'admin')
/** Whether they correct the 1vest contact (D3 v226 `BO-32-groupe-etats` 5): sales too. */
export const correctsContact = (roles: readonly string[] | undefined) =>
  (roles ?? []).some((r) => r === 'middle_office' || r === 'admin' || r === 'sales')

/** « Accès et rôles »… : the history's filter values and the families they keep. */
export const HISTORY_FAMILIES = [
  'access',
  'powers',
  'entities',
  'salesforce',
  'subscriptions',
] as const
export const HISTORY_BY = ['onevest', 'client', 'auto'] as const

/** Whether a line is the side « Par » keeps. */
export function byIs(line: HistoryLine, by: string): boolean {
  if (!by) return true
  if (by === 'onevest') return line.actorSide === 'staff'
  if (by === 'client') return line.actorSide === 'investor' || line.actorSide === 'partner'
  if (by === 'auto') return line.actorSide === null
  return true
}

/** A refused field, by the form's name for it, and the code of its text. */
export type AccessRefusal = { field: string | null; code: string }

/** `core`'s refusal, as the form names its field and its text (`bo.grp.edit.err.*`). */
export function refusalOf(fields: Record<string, string> | undefined): AccessRefusal {
  const [entry] = Object.entries(fields ?? {})
  if (!entry) return { field: null, code: 'failed' }
  const [field, why] = entry
  if (field === 'grant' && why === 'last_team_admin') return { field: 'person', code: 'lastAdmin' }
  if (field === 'email' && why === 'outside_demo_mailbox')
    return { field: 'email', code: 'email.outside' }
  if (field === 'email' && (why === 'already_member' || why === 'already_invited'))
    return { field: 'email', code: 'email.taken' }
  if (field === 'email' && why === 'yourself') return { field: 'email', code: 'email.yourself' }
  if (field === 'email' && (why === 'unavailable' || why === 'client_exists'))
    return { field: 'email', code: 'email.unavailable' }
  if (field === 'email') return { field: 'email', code: 'email' }
  if (field === 'name') return { field: 'name', code: 'name' }
  if (
    field === 'personId' ||
    (field === 'role' && (why === 'powers_not_accepted' || why === 'not_this_person'))
  )
    return { field: 'role', code: 'role.signatory' }
  if (field === 'role' && why === 'unchanged') return { field: 'role', code: 'same' }
  if (field === 'role') return { field: 'role', code: 'role' }
  if (field === 'scope' && why.includes('outside')) return { field: 'scope', code: 'scope.outside' }
  if (field === 'scope' || field === 'clientGroupId') return { field: 'scope', code: 'scope' }
  if (field === 'endsOn' && why === 'in_the_past') return { field: 'end', code: 'end.past' }
  if (field === 'endsOn' && why === 'required') return { field: 'end', code: 'end.required' }
  if (field === 'endsOn') return { field: 'end', code: 'end.format' }
  if (field === 'reason') return { field: 'reason', code: 'reason' }
  if (field === 'evidenceDocumentId' && why === 'not_of_this_client')
    return { field: 'request', code: 'request.other' }
  if (field === 'evidenceDocumentId') return { field: 'request', code: 'request' }
  return { field: null, code: 'failed' }
}

export const CONTACT_FIELDS = ['name', 'position', 'email', 'phone'] as const
export type ContactField = (typeof CONTACT_FIELDS)[number]
/** What « Contact 1vest » refuses, each under its field (`bo.grp.sf.contact.error.*`). */
export type ContactRefusal = { fields: Partial<Record<ContactField, string>>; failed: boolean }

/** `core`'s refusal of a correction, field by field; a field it does not name is a failure. */
export function contactRefusalOf(fields: Record<string, string> | undefined): ContactRefusal {
  const out: ContactRefusal['fields'] = {}
  for (const [field, why] of Object.entries(fields ?? {})) {
    if (field === 'name' && why === 'required') out.name = 'name.required'
    else if (field === 'email' && (why === 'required' || why === 'invalid'))
      out.email = `email.${why}`
    else if (field === 'phone' && why === 'invalid') out.phone = 'phone.invalid'
  }
  return { fields: out, failed: Object.keys(out).length === 0 }
}

/**
 * « Reprendre les valeurs de Salesforce ? » (D3 v226 `BO-32-groupe-etats` 3): each field the
 * account's values change, from the correction to the account's; empty when nothing changes.
 */
export function contactChanges(
  corrected: Record<ContactField, string | null>,
  account: Record<ContactField, string | null>,
): { field: ContactField; before: string | null; after: string | null }[] {
  const plain = (value: string | null) => value?.trim() || null
  return CONTACT_FIELDS.flatMap((field) => {
    const before = plain(corrected[field])
    const after = plain(account[field])
    return before === after ? [] : [{ field, before, after }]
  })
}

/**
 * A cell of BO-32's CSV export: quoted, and a formula's first sign defused (CSV injection): an
 * invitee's name is typed by the LP's team, and the file opens in 1vest's spreadsheet.
 */
export const csvCell = (value: string) =>
  `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`
