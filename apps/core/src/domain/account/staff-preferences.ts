import { and, eq, inArray, isNull } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { atomically, forbidden, gateClosed, invalid, type Outcome, ok } from '../outcome'
import { record, type Writer } from '../write'
import { STAFF_CATEGORY_LIST, STAFF_EMAIL_OFF, type StaffCategory } from './categories'

/**
 * BO-10 « Sécurité et préférences », « Notifications » (D3 v238, #1244): a staff member's five
 * categories by « Dans l'espace » and « Par e-mail ». In the space each one is on until switched
 * off; by e-mail, the answers and the operations are off until switched on. Security is always
 * on, on both.
 */
export type StaffNotificationPreferences = {
  categories: { category: StaffCategory; inApp: boolean; email: boolean; locked: boolean }[]
}

const CHANNELS = ['in_app', 'email'] as const

async function readStaffPreferences(
  db: Pick<Database, 'select'>,
  userId: string,
): Promise<StaffNotificationPreferences> {
  const set = await db
    .select({
      category: t.notificationPreference.category,
      channel: t.notificationPreference.channel,
      enabled: t.notificationPreference.enabled,
    })
    .from(t.notificationPreference)
    .where(
      and(
        eq(t.notificationPreference.userId, userId),
        inArray(t.notificationPreference.category, STAFF_CATEGORY_LIST),
      ),
    )
  const on = (category: StaffCategory, channel: 'in_app' | 'email') => {
    if (category === 'security') return true
    const row = set.find((s) => s.category === category && s.channel === channel)
    if (row) return row.enabled
    return !(channel === 'email' && STAFF_EMAIL_OFF.includes(category))
  }
  return {
    categories: STAFF_CATEGORY_LIST.map((category) => ({
      category,
      inApp: on(category, 'in_app'),
      email: on(category, 'email'),
      locked: category === 'security',
    })),
  }
}

/** BO-10's table for the staff member who reads it. */
export async function getStaffPreferences(
  db: Database,
  w: Writer,
): Promise<Outcome<StaffNotificationPreferences>> {
  if (w.rights.audience !== 'backoffice') return forbidden()
  return ok(await readStaffPreferences(db, w.rights.userId))
}

/**
 * One box of BO-10's table (`category`, `channel` `in_app` or `email`, `enabled`): 400 for an
 * unknown category or channel, 409 for security, which cannot be switched off. Answers the table.
 */
export async function setStaffPreference(
  db: Database,
  w: Writer,
  input: Record<string, unknown>,
): Promise<Outcome<StaffNotificationPreferences>> {
  if (w.rights.audience !== 'backoffice') return forbidden()
  const category = STAFF_CATEGORY_LIST.find((c) => c === input.category)
  const channel = CHANNELS.find((c) => c === input.channel)
  const fields: Record<string, string> = {}
  if (!category) fields.category = 'unknown'
  if (!channel) fields.channel = 'in_app_or_email'
  if (typeof input.enabled !== 'boolean') fields.enabled = 'boolean'
  if (Object.keys(fields).length > 0 || !category || !channel) return invalid(fields)
  if (category === 'security') return gateClosed('security_always_on')
  const enabled = input.enabled as boolean
  return atomically(db, async (tx) => {
    const [user] = await tx
      .select({ id: t.appUser.id })
      .from(t.appUser)
      .where(and(eq(t.appUser.id, w.rights.userId), isNull(t.appUser.disabledAt)))
    if (!user) return forbidden()
    await tx
      .insert(t.notificationPreference)
      .values({ userId: w.rights.userId, category, channel, enabled, createdAt: w.now })
      .onConflictDoUpdate({
        target: [
          t.notificationPreference.userId,
          t.notificationPreference.category,
          t.notificationPreference.channel,
        ],
        set: { enabled },
      })
    await record(tx, w, {
      subjectType: 'user',
      subjectId: w.rights.userId,
      action: 'user.notification_preference_changed',
      after: { category, channel, enabled },
      staffOnly: true,
    })
    return ok(await readStaffPreferences(tx, w.rights.userId))
  })
}

/**
 * BO-10 « Profil » (D3 v238): the address the member signs in with, and who holds the name, the
 * roles and that address: « l'administration (Camille R.) », `self` for an administrator, null
 * when no administrator is active.
 */
export type StaffAccount = { email: string; admin: string | 'self' | null }

export async function staffAccount(db: Pick<Database, 'select'>, w: Writer): Promise<StaffAccount> {
  const [me] = await db
    .select({ email: t.appUser.email })
    .from(t.appUser)
    .where(eq(t.appUser.id, w.rights.userId))
  if (w.rights.staffRoles.includes('admin')) return { email: me?.email ?? '', admin: 'self' }
  const [admin] = await db
    .select({ name: t.appUser.displayName })
    .from(t.staffRole)
    .innerJoin(t.appUser, eq(t.appUser.id, t.staffRole.userId))
    .where(
      and(
        eq(t.staffRole.role, 'admin'),
        isNull(t.staffRole.revokedAt),
        isNull(t.appUser.disabledAt),
      ),
    )
    .orderBy(t.staffRole.createdAt)
    .limit(1)
  return { email: me?.email ?? '', admin: admin?.name ?? null }
}
