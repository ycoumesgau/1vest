'use server'

import { cookieOptions, LOCALE_COOKIE } from '@1vest/portal/server'
import { revalidatePath } from 'next/cache'
import { cookies } from 'next/headers'
import {
  account,
  STAFF_CATEGORIES,
  type StaffCategory,
  type StaffSettings,
} from '../../../lib/account'

/**
 * BO-10 « Sécurité et préférences » (D3 v238, #1244): each write is one call of `core` with the
 * session. The language, saved on the account and kept on this browser; a box of the table.
 */

export async function saveLocale(locale: 'fr' | 'en'): Promise<{ ok: boolean }> {
  if (locale !== 'fr' && locale !== 'en') return { ok: false }
  const { status } = await account.setLocale(locale)
  if (status !== 200) return { ok: false }
  const jar = await cookies()
  jar.set(LOCALE_COOKIE, locale, { ...cookieOptions(365 * 86_400), httpOnly: false })
  revalidatePath('/', 'layout')
  return { ok: true }
}

export type SettingsAnswer = { ok: true; settings: StaffSettings } | { ok: false }

/** A box of the table: `core` answers the whole table as it now stands; security is refused. */
export async function setChannel(
  category: StaffCategory,
  channel: 'in_app' | 'email',
  enabled: boolean,
): Promise<SettingsAnswer> {
  if (
    !STAFF_CATEGORIES.includes(category) ||
    category === 'security' ||
    (channel !== 'in_app' && channel !== 'email') ||
    typeof enabled !== 'boolean'
  )
    return { ok: false }
  const { status, body } = await account.setSetting({ category, channel, enabled })
  return status === 200 && Array.isArray(body.categories)
    ? { ok: true, settings: body }
    : { ok: false }
}
