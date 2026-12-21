import { type Say, short } from './formats'
import { one } from './mails'

/**
 * BO-90 « Utilisateurs et rôles » (D3 `BO-90-utilisateurs`, v167): the staff accounts of `core`
 * (`GET backoffice/staff-accounts`), their roles and what each permits.
 */

/** The roles in the order of v167's « Modifier » panel. */
export const ROLES = ['sales', 'middle_office', 'compliance', 'admin'] as const
export type StaffRole = (typeof ROLES)[number]

/** A line of `GET backoffice/staff-accounts`. */
export type StaffAccount = {
  id: string
  name: string
  /** Administration, middle office, compliance, sales: the table's order (`core`). */
  roles: StaffRole[]
  /** BO-84's second approval above the threshold, a right of a middle office account (#675). */
  secondApproval: boolean
  since: string | null
  lastSignInAt: string | null
  you: boolean
}

/** « 6 comptes dans 4 rôles »: the accounts and the roles they hold between them. */
export function teamCount(accounts: StaffAccount[], say: Say, locale: 'fr' | 'en') {
  return say('bo.staff.count', {
    accounts: say(one(accounts.length, locale) ? 'bo.staff.accounts.one' : 'bo.staff.accounts', {
      n: accounts.length,
    }),
    roles: rolesHeld(accounts, say, locale),
  })
}

/** « 4 rôles »: the roles the accounts hold between them. */
export function rolesHeld(accounts: StaffAccount[], say: Say, locale: 'fr' | 'en') {
  const roles = new Set(accounts.flatMap((a) => a.roles)).size
  return say(one(roles, locale) ? 'bo.staff.roles.one' : 'bo.staff.roles', { n: roles })
}

/**
 * « Ce que le rôle permet »: each role's whole sentence, in the roles' order, then the second
 * approval when the account holds it (D3 v168 `BO-90-etats`, state 11, the answer to #683).
 */
export function permits(account: StaffAccount, say: Say) {
  return [
    ...account.roles.map((role) => say(`bo.staff.role.${role}.can`)),
    account.secondApproval && account.roles.includes('middle_office')
      ? say('bo.staff.second.can')
      : '',
  ]
    .filter(Boolean)
    .join(' ')
}

/** « Middle office et Commercial »: roles named in the table's order, the last after « et ». */
export function rolesSaid(roles: readonly StaffRole[], say: Say) {
  const names = roles.map((role) => say(`bo.staff.role.${role}`))
  return names.length < 2
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(say('bo.audit.sep.list'))}${say('bo.staff.edit.and')}${names.at(-1)}`
}

/**
 * Why « Administration » cannot be unticked in « Modifier » (D3 v167 `BO-90-modifier-etats`,
 * states 1 and 2): on one's own account, the only administrator's, or one's own administration
 * when another account has it. `core` refuses both too (`last_admin`, `own_admin`).
 */
export function adminLock(account: StaffAccount, accounts: StaffAccount[]) {
  if (!account.roles.includes('admin') || !account.you) return null
  return admins(accounts).length === 1 ? ('only' as const) : ('own' as const)
}

export const admins = (accounts: StaffAccount[]) =>
  accounts.filter((a) => a.roles.includes('admin'))

/**
 * The note under the table: the only administrator by name, whose role cannot be taken back, then
 * the demonstration's fixed accounts. With several administrators, the second sentence alone.
 */
export function teamNote(accounts: StaffAccount[], say: Say) {
  const only = admins(accounts)
  const fixed = say('bo.staff.note.fixed')
  return only.length === 1
    ? `${say('bo.staff.note.only_admin', { name: short((only[0] as StaffAccount).name) })} ${fixed}`
    : fixed
}

/**
 * « Camille R. (vous), le seul compte », or « Camille R. (vous) et Thomas L. » (D3 v168
 * `BO-90-etats`, state 9): the card of « Vue d'ensemble ».
 */
export function adminsText(accounts: StaffAccount[], say: Say) {
  const list = admins(accounts).map((a) =>
    a.you ? say('bo.staff.admins.you', { name: short(a.name) }) : short(a.name),
  )
  if (list.length === 1) return say('bo.staff.admins.only', { names: list[0] as string })
  if (list.length < 2) return list.join('')
  return say('bo.overview.and', {
    list: list.slice(0, -1).join(say('bo.audit.sep.list')),
    last: list[list.length - 1] as string,
  })
}
