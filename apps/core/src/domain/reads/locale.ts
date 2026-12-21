import { eq } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'

/** The language of the account, as the session's user chose it; null for an unknown user. */
export async function accountLocale(db: Database, userId: string): Promise<'fr' | 'en' | null> {
  const [user] = await db
    .select({ locale: t.appUser.locale })
    .from(t.appUser)
    .where(eq(t.appUser.id, userId))
  return user ? user.locale : null
}
