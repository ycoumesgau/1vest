'use server'

import { APPEARANCE_COOKIE, LOCALE_COOKIE } from '@1vest/portal/server'
import { revalidatePath } from 'next/cache'
import { cookies } from 'next/headers'
import {
  ID,
  NOTIFICATION_CATEGORIES,
  type NotificationCategory,
  type NotificationSetting,
  write,
} from '@/lib/core'

/**
 * INV-103's writes (D1 v219 `SecuritePreferences`, v224 `SecuritePreferencesDemo`), each one call
 * of `core` with the session: a device signed out, the others, a notification, a setting.
 */

const YEAR = 365 * 86_400

/** « Déconnecter » on one device that is not this one. */
export async function signOutDevice(id: string): Promise<{ ok: boolean; status?: number }> {
  if (typeof id !== 'string' || !ID.test(id)) return { ok: false }
  const answer = await write(`me/sessions/${id}`, undefined, 'DELETE')
  return answer.status === 204 || answer.status === 200
    ? { ok: true }
    : { ok: false, status: answer.status }
}

/** « Déconnecter les autres appareils »; a demo profile is refused by `core`. */
export async function signOutOthers(): Promise<{ ok: boolean; status?: number }> {
  const answer = await write('me/sessions/actions/sign-out-others', {})
  return answer.status === 200 ? { ok: true } : { ok: false, status: answer.status }
}

/** A box of the notifications' table: `core` answers the whole list as it now stands. */
export async function setNotification(
  category: NotificationCategory,
  channel: 'email' | 'push',
  enabled: boolean,
): Promise<{ ok: true; categories: NotificationSetting[] } | { ok: false }> {
  if (
    !NOTIFICATION_CATEGORIES.includes(category) ||
    (channel !== 'email' && channel !== 'push') ||
    typeof enabled !== 'boolean'
  )
    return { ok: false }
  const answer = await write<{ categories?: NotificationSetting[] }>(
    'me/notification-preferences',
    { category, channel, enabled },
    'PUT',
  )
  return answer.status === 200 && Array.isArray(answer.body.categories)
    ? { ok: true, categories: answer.body.categories }
    : { ok: false }
}

export type Setting =
  | { locale: 'fr' | 'en' }
  | { appearance: 'light' | 'dark' | 'auto' }
  | { detailedPortfolio: boolean }

/**
 * « Langue », « Apparence », « Vue détaillée »: saved on the account, and the language and the
 * theme kept on this browser too, so that every page follows at once.
 */
export async function saveSetting(setting: Setting): Promise<{ ok: boolean }> {
  if (typeof setting !== 'object' || setting === null) return { ok: false }
  const valid =
    ('locale' in setting && (setting.locale === 'fr' || setting.locale === 'en')) ||
    ('appearance' in setting && ['light', 'dark', 'auto'].includes(setting.appearance)) ||
    ('detailedPortfolio' in setting && typeof setting.detailedPortfolio === 'boolean')
  if (!valid || Object.keys(setting).length !== 1) return { ok: false }
  const answer = await write('me/preferences', setting, 'PATCH')
  if (answer.status !== 200) return { ok: false }
  const jar = await cookies()
  const options = {
    httpOnly: false,
    secure: true,
    sameSite: 'lax' as const,
    path: '/',
    maxAge: YEAR,
  }
  if ('locale' in setting) jar.set(LOCALE_COOKIE, setting.locale, options)
  if ('appearance' in setting) jar.set(APPEARANCE_COOKIE, setting.appearance, options)
  if ('locale' in setting || 'appearance' in setting) revalidatePath('/', 'layout')
  return { ok: true }
}
