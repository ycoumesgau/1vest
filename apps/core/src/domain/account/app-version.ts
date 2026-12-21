import { eq } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'

/**
 * The lowest version of the mobile shell the platform still accepts (investor PRD 11.2, rule 7):
 * the investor portal reads it and tells an older shell to show the kit's `AppLock` kind
 * `update` instead of the space. A house parameter, changed by an administrator (BO-94).
 */
export const MINIMUM_APP_VERSION_PARAMETER = 'app.minimum_version'
/** Without a row, every version is accepted. */
export const MINIMUM_APP_VERSION_DEFAULT = '0.0.0'
/** What the seed sets: the shell's first version. */
export const MINIMUM_APP_VERSION_SEED = '0.1.0'

const SEMVER = /^(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,3})$/

export const isAppVersion = (v: unknown): v is string => typeof v === 'string' && SEMVER.test(v)

export const invalidAppVersion = (v: unknown) => (isAppVersion(v) ? null : { value: 'semver' })

export async function minimumAppVersion(db: Database): Promise<string> {
  const [row] = await db
    .select({ value: t.parameter.value })
    .from(t.parameter)
    .where(eq(t.parameter.key, MINIMUM_APP_VERSION_PARAMETER))
  return isAppVersion(row?.value) ? row.value : MINIMUM_APP_VERSION_DEFAULT
}
