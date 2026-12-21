'use server'

import { cookieOptions, LOCALE_COOKIE } from '@1vest/portal/server'
import { revalidatePath } from 'next/cache'
import { cookies } from 'next/headers'
import {
  PARTNER_CATEGORIES,
  type PartnerCategory,
  type PartnerSettings,
  partner,
  SUMMARY_HOURS,
} from '../../../lib/core'

/**
 * PAR-80's writes (D2 v144 « PAR-80 » and its states), each one call of `core` with the session:
 * the contact details clients see, a device signed out or all the others, the language, a box
 * of the notifications' table, the daily summary's hour.
 */

const ID = /^[0-9a-f-]{36}$/i

export type ContactAnswer =
  | { ok: true; phone: string | null; email: string | null }
  | { ok: false; fields?: { phone?: boolean; email?: boolean }; status?: number }

/** « Enregistrer » the contact details: a blank field clears it; `core` checks both. */
export async function saveContact(phone: string, email: string): Promise<ContactAnswer> {
  if (typeof phone !== 'string' || typeof email !== 'string') return { ok: false }
  if (phone.length > 40 || email.length > 254) return { ok: false }
  const { status, body } = await partner.setPreferences({
    contactPhone: phone.trim(),
    contactEmail: email.trim(),
  })
  if (status === 200) {
    revalidatePath('/profil')
    return { ok: true, phone: body.contactPhone, email: body.contactEmail }
  }
  const fields = (body as { fields?: Record<string, string> }).fields
  if (status === 400 && (fields?.contactPhone || fields?.contactEmail))
    return {
      ok: false,
      fields: { phone: Boolean(fields.contactPhone), email: Boolean(fields.contactEmail) },
    }
  return { ok: false, status }
}

/** « Déconnecter » one device that is not this one, after its confirmation. */
export async function signOutDevice(id: string): Promise<{ ok: boolean; status?: number }> {
  if (typeof id !== 'string' || !ID.test(id)) return { ok: false }
  const { status } = await partner.signOutSession(id)
  return status === 200 || status === 204 ? { ok: true } : { ok: false, status }
}

/** « Déconnecter tous les autres appareils »: a demo profile is refused by `core`. */
export async function signOutOthers(): Promise<{ ok: boolean; status?: number }> {
  const { status } = await partner.signOutOthers()
  return status === 200 ? { ok: true } : { ok: false, status }
}

/** « Langue »: saved on the account, kept on this browser, every page follows at once. */
export async function saveLocale(locale: 'fr' | 'en'): Promise<{ ok: boolean }> {
  if (locale !== 'fr' && locale !== 'en') return { ok: false }
  const { status } = await partner.setPreferences({ locale })
  if (status !== 200) return { ok: false }
  const jar = await cookies()
  jar.set(LOCALE_COOKIE, locale, { ...cookieOptions(365 * 86_400), httpOnly: false })
  revalidatePath('/', 'layout')
  return { ok: true }
}

export type SettingsAnswer = { ok: true; settings: PartnerSettings } | { ok: false }

const settled = ({ status, body }: { status: number; body: PartnerSettings }): SettingsAnswer =>
  status === 200 && Array.isArray(body.categories) ? { ok: true, settings: body } : { ok: false }

/** A box of the table: `core` answers the whole table as it now stands. */
export async function setChannel(
  category: PartnerCategory,
  channel: 'in_app' | 'email',
  enabled: boolean,
): Promise<SettingsAnswer> {
  if (
    !PARTNER_CATEGORIES.includes(category) ||
    (channel !== 'in_app' && channel !== 'email') ||
    typeof enabled !== 'boolean'
  )
    return { ok: false }
  return settled(await partner.setSetting({ category, channel, enabled }))
}

/** « Résumé quotidien par e-mail »: an hour of the four, or null to stop it. */
export async function setSummaryHour(hour: number | null): Promise<SettingsAnswer> {
  if (hour !== null && !(SUMMARY_HOURS as readonly number[]).includes(hour)) return { ok: false }
  return settled(await partner.setSetting({ dailySummaryHour: hour }))
}
