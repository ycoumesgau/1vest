import { and, eq, isNull } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { forbidden, notFound, type Outcome, ok } from '../outcome'
import type { Tx } from '../write'

export type StaffRole = (typeof t.staffRoleName.enumValues)[number]

/** The order of D3 `BO-90-utilisateurs`: administration, middle office, compliance, sales. */
export const ROLE_ORDER: readonly StaffRole[] = ['admin', 'middle_office', 'compliance', 'sales']

export type StaffAccount = {
  id: string
  name: string
  /** The roles held now, in `ROLE_ORDER`. */
  roles: StaffRole[]
  /** BO-84's second approval above the threshold, held on the middle office role (#675). */
  secondApproval: boolean
  /** When the newest of the roles held now was given: « Middle office depuis le … » (v167). */
  since: string | null
  lastSignInAt: string | null
  /** The caller's own account: « Vous ». */
  you: boolean
}

const rank = (role: StaffRole) => ROLE_ORDER.indexOf(role)

/** Roles in the table's order, each once. */
export const ordered = (roles: readonly StaffRole[]) =>
  [...new Set(roles)].sort((x, y) => rank(x) - rank(y))

/**
 * The staff accounts that sign in now, with a role held now: a disabled account, or one with no
 * role left, is not one. `only` reads one of them.
 */
export async function staffAccounts(
  db: Database | Tx,
  you: string,
  only?: string,
): Promise<StaffAccount[]> {
  const rows = await db
    .select({
      id: t.appUser.id,
      name: t.appUser.displayName,
      lastSignInAt: t.appUser.lastSignInAt,
      role: t.staffRole.role,
      secondApproval: t.staffRole.secondApproval,
      given: t.staffRole.createdAt,
    })
    .from(t.appUser)
    .innerJoin(
      t.staffRole,
      and(eq(t.staffRole.userId, t.appUser.id), isNull(t.staffRole.revokedAt)),
    )
    .where(
      and(
        eq(t.appUser.audience, 'backoffice'),
        isNull(t.appUser.disabledAt),
        only ? eq(t.appUser.id, only) : undefined,
      ),
    )
  const byId = new Map<string, StaffAccount>()
  for (const r of rows) {
    const account = byId.get(r.id) ?? {
      id: r.id,
      name: r.name,
      roles: [],
      secondApproval: false,
      since: null,
      lastSignInAt: r.lastSignInAt?.toISOString() ?? null,
      you: r.id === you,
    }
    account.roles.push(r.role)
    if (r.role === 'middle_office' && r.secondApproval) account.secondApproval = true
    const given = r.given.toISOString()
    if (account.since === null || given > account.since) account.since = given
    byId.set(r.id, account)
  }
  const items = [...byId.values()]
  for (const a of items) a.roles = ordered(a.roles)
  return items.sort(
    (a, b) =>
      rank(a.roles[0] as StaffRole) - rank(b.roles[0] as StaffRole) ||
      a.name.localeCompare(b.name, 'fr'),
  )
}

/**
 * BO-90 « Utilisateurs et rôles »: the staff accounts that sign in now, their roles and their last
 * sign-in, for the administrator (`staff.manage`). A disabled account, or one with no role left,
 * is not listed: the demonstration's accounts are fixed (D3 `BO-90-utilisateurs`).
 */
export async function listStaffAccounts(
  db: Database,
  rights: Rights,
): Promise<Outcome<{ items: StaffAccount[] }>> {
  const decision = await authorize(db, rights, 'staff.manage', { kind: 'house' })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  return ok({ items: await staffAccounts(db, rights.userId) })
}
