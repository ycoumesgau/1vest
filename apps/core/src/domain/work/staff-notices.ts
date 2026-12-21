import { and, eq, inArray, isNull } from 'drizzle-orm'
import * as t from '../db/schema'
import { type Notice, notify, type Tx, type Writer } from '../write'

type StaffRole = (typeof t.staffRoleName.enumValues)[number]

/** The active staff members who hold one of these roles. */
export async function staffWithRoles(tx: Tx, roles: readonly StaffRole[]): Promise<string[]> {
  const rows = await tx
    .selectDistinct({ id: t.appUser.id })
    .from(t.staffRole)
    .innerJoin(t.appUser, eq(t.appUser.id, t.staffRole.userId))
    .where(
      and(
        inArray(t.staffRole.role, [...roles]),
        isNull(t.staffRole.revokedAt),
        isNull(t.appUser.disabledAt),
      ),
    )
  return rows.map((r) => r.id)
}

/**
 * A notice to the staff of these roles (D3 v238 « Suivi des opérations », « Réponses des clients
 * et des cabinets », #1244), each under the switches of BO-10; never to the one who acted.
 */
export async function tellStaff(
  tx: Tx,
  w: Writer,
  roles: readonly StaffRole[],
  notice: Notice,
): Promise<string[]> {
  return notify(tx, w, await staffWithRoles(tx, roles), notice)
}
