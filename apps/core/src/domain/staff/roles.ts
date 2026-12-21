import { and, eq, inArray, isNull } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { atomically, forbidden, gateClosed, invalid, notFound, type Outcome, ok } from '../outcome'
import { record, type Writer } from '../write'
import { ordered, type StaffAccount, type StaffRole, staffAccounts } from './accounts'

/** « Motif » (D3 v167 `BO-90-modifier`), written in the audit log: 1 000 characters at most. */
export const REASON_MAX = 1000

const ROLES: readonly string[] = t.staffRoleName.enumValues

const isRole = (value: unknown): value is StaffRole =>
  typeof value === 'string' && ROLES.includes(value)

type Access = { roles: StaffRole[]; secondApproval: boolean }

/**
 * `PUT /v1/backoffice/staff-accounts/{id}/roles` (BO-90 « Modifier », D3 v167, #675): the roles
 * an account holds, `{ roles, secondApproval, reason }`, by the administrator (`staff.manage`).
 *
 * - 400: `roles` `required` (none) or `invalid`; `secondApproval` `invalid` or
 *   `middle_office_only`; `reason` `required` or `too_long`.
 * - 404: no such account signing in now.
 * - 409 `gate`: `last_admin`, the account is the only administrator; `own_admin`, one never
 *   takes back one's own administration, even with another administrator. Both are decided
 *   under the lock on the administrators' rows, so that two administrators cannot take the
 *   role from each other at once.
 * - No change: the account, and nothing written.
 *
 * A role taken back keeps its row (`revoked_at`); a role given inserts one, or gives back the
 * same row with the time it is given again. One timeline line, `access.staff_roles_changed`,
 * with the roles and the second approval before and after, and the reason. Rights are read on
 * each request (rule 6): the change holds from the account's next action, without signing out.
 */
export async function changeStaffRoles(
  db: Database,
  w: Writer,
  id: string,
  body: unknown,
): Promise<Outcome<StaffAccount>> {
  const decision = await authorize(db, w.rights, 'staff.manage', { kind: 'house' })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  const input = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  const fields: Record<string, string> = {}
  const asked = input.roles
  if (!Array.isArray(asked) || !asked.every(isRole)) fields.roles = 'invalid'
  else if (asked.length === 0) fields.roles = 'required'
  const roles = Array.isArray(asked) && asked.every(isRole) ? ordered(asked) : []
  if (typeof input.secondApproval !== 'boolean') fields.secondApproval = 'invalid'
  else if (input.secondApproval && !roles.includes('middle_office')) {
    fields.secondApproval = 'middle_office_only'
  }
  const reason = typeof input.reason === 'string' ? input.reason.trim() : ''
  if (!reason) fields.reason = 'required'
  else if (reason.length > REASON_MAX) fields.reason = 'too_long'
  if (Object.keys(fields).length > 0) return invalid(fields)
  const after: Access = { roles, secondApproval: input.secondApproval === true }

  return atomically(db, async (tx) => {
    // The administrators' rows first, then the account's: the two refusals read them locked.
    const admins = await tx
      .select({ userId: t.staffRole.userId })
      .from(t.staffRole)
      .where(
        and(
          eq(t.staffRole.role, 'admin'),
          isNull(t.staffRole.revokedAt),
          inArray(
            t.staffRole.userId,
            tx
              .select({ id: t.appUser.id })
              .from(t.appUser)
              .where(and(eq(t.appUser.audience, 'backoffice'), isNull(t.appUser.disabledAt))),
          ),
        ),
      )
      .for('update')
    // The caller's own administration, read again under the lock: rights loaded before it may
    // have been taken back by another administrator meanwhile.
    if (!admins.some((a) => a.userId === w.rights.userId)) return forbidden()
    const [account] = await staffAccounts(tx, w.rights.userId, id)
    if (!account) return notFound()
    const rows = await tx.select().from(t.staffRole).where(eq(t.staffRole.userId, id)).for('update')
    const before: Access = { roles: account.roles, secondApproval: account.secondApproval }
    if (
      before.roles.join() === after.roles.join() &&
      before.secondApproval === after.secondApproval
    ) {
      return ok(account)
    }
    if (before.roles.includes('admin') && !after.roles.includes('admin')) {
      if (!admins.some((a) => a.userId !== id)) return gateClosed('last_admin')
      if (id === w.rights.userId) return gateClosed('own_admin')
    }
    const taken = before.roles.filter((r) => !after.roles.includes(r))
    if (taken.length > 0) {
      await tx
        .update(t.staffRole)
        .set({ revokedAt: w.now, secondApproval: false })
        .where(
          and(
            eq(t.staffRole.userId, id),
            inArray(t.staffRole.role, taken),
            isNull(t.staffRole.revokedAt),
          ),
        )
    }
    for (const role of after.roles) {
      const secondApproval = role === 'middle_office' && after.secondApproval
      const row = rows.find((r) => r.role === role)
      if (!row) {
        await tx.insert(t.staffRole).values({ userId: id, role, secondApproval, createdAt: w.now })
      } else if (row.revokedAt) {
        await tx
          .update(t.staffRole)
          .set({ revokedAt: null, secondApproval, createdAt: w.now })
          .where(eq(t.staffRole.id, row.id))
      } else if (row.secondApproval !== secondApproval) {
        await tx.update(t.staffRole).set({ secondApproval }).where(eq(t.staffRole.id, row.id))
      }
    }
    await record(tx, w, {
      subjectType: 'user',
      subjectId: id,
      action: 'access.staff_roles_changed',
      before,
      after,
      reason,
      staffOnly: true,
    })
    const [changed] = await staffAccounts(tx, w.rights.userId, id)
    return changed ? ok(changed) : notFound()
  })
}
