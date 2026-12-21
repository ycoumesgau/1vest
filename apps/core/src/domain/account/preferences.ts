import { and, eq, inArray, isNull } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { plainAddress } from '../outbox/mailbox'
import { atomically, forbidden, invalid, notFound, type Outcome, ok } from '../outcome'
import { record, type Writer } from '../write'
import {
  CATEGORIES,
  PARTNER_CATEGORY_LIST,
  type PartnerCategory,
  type PreferenceCategory,
  SUMMARY_HOURS,
} from './categories'
import { isDemoProfile } from './demo-profile'
import { staffAccount } from './staff-preferences'

const APPEARANCES = ['light', 'dark', 'auto'] as const
const LOCALES = ['fr', 'en'] as const
const CHANNELS = ['email', 'push'] as const

export type Preferences = {
  locale: 'fr' | 'en'
  appearance: (typeof APPEARANCES)[number]
  detailedPortfolio: boolean
  /** PAR-80 « Coordonnées vues par vos clients »: an adviser's; null for anyone else. */
  contactPhone: string | null
  contactEmail: string | null
}

/** A phone as an adviser types it: digits, spaces, dots, a leading +; 6 to 20 characters. */
const PHONE = /^\+?[0-9][0-9 .]{4,18}[0-9]$/

const CONTACT_KEYS = ['contactPhone', 'contactEmail']

async function readPreferences(db: Pick<Database, 'select'>, userId: string) {
  const [row] = await db
    .select({
      locale: t.appUser.locale,
      appearance: t.appUser.appearance,
      detailedPortfolio: t.appUser.detailedPortfolio,
      contactPhone: t.appUser.contactPhone,
      contactEmail: t.appUser.contactEmail,
    })
    .from(t.appUser)
    .where(eq(t.appUser.id, userId))
  return row ? (row as Preferences) : null
}

/**
 * INV-103, PAR-80: the account's language, appearance and portfolio view, and whether it is a
 * demo profile any visitor opens (D1 v224 `ProfilDemo`, `SecuritePreferencesDemo`: no change of
 * address, its own device only).
 */
export async function getPreferences(
  db: Database,
  w: Writer,
): Promise<Outcome<Preferences & { demoProfile: boolean; account?: PartnerAccount }>> {
  const found = await readPreferences(db, w.rights.userId)
  if (!found) return notFound()
  const demoProfile = await isDemoProfile(db, w.rights.userId)
  if (w.rights.audience !== 'partner') {
    // The contact details clients see are an adviser's (PAR-80): an investor's answer is as before.
    const { contactPhone: _p, contactEmail: _e, ...own } = found
    // BO-10 « Profil » (D3 v238): a staff member's address, and who in the administration holds it.
    const staff = w.rights.audience === 'backoffice' ? { staff: await staffAccount(db, w) } : {}
    return ok({ ...own, demoProfile, ...staff } as Preferences & { demoProfile: boolean })
  }
  return ok({ ...found, demoProfile, account: await partnerAccount(db, w) })
}

/**
 * PAR-80 « Profil »: the address the adviser signs in with, the firm and its town, and who holds
 * the name, the role and that address (« tenus par Nadia Ferrand, responsable du cabinet »): the
 * firm's head, `self` when it is the adviser, null when the firm has none.
 */
export type PartnerAccount = {
  email: string
  firm: { name: string; city: string | null; role: 'adviser' | 'firm_admin' } | null
  head: string | 'self' | null
}

async function partnerAccount(db: Database, w: Writer): Promise<PartnerAccount> {
  const [me] = await db
    .select({ email: t.appUser.email })
    .from(t.appUser)
    .where(eq(t.appUser.id, w.rights.userId))
  const membership = w.rights.firms[0]
  if (!membership) return { email: me?.email ?? '', firm: null, head: null }
  const [firm] = await db
    .select({ name: t.organisation.legalName, address: t.organisation.address })
    .from(t.organisation)
    .where(eq(t.organisation.id, membership.adviserFirmId))
  const heads = await db
    .select({ id: t.appUser.id, name: t.appUser.displayName })
    .from(t.firmMembership)
    .innerJoin(t.appUser, eq(t.appUser.id, t.firmMembership.userId))
    .where(
      and(
        eq(t.firmMembership.adviserFirmId, membership.adviserFirmId),
        eq(t.firmMembership.role, 'firm_admin'),
        isNull(t.firmMembership.revokedAt),
        isNull(t.appUser.disabledAt),
      ),
    )
    .orderBy(t.firmMembership.createdAt)
  const head =
    membership.role === 'firm_admin'
      ? 'self'
      : (heads.find((h) => h.id !== w.rights.userId)?.name ?? null)
  return {
    email: me?.email ?? '',
    firm: firm
      ? { name: firm.name, city: firm.address?.city ?? null, role: membership.role }
      : null,
    head,
  }
}

/**
 * Changes one or more of the account's preferences, kept on the account so that they follow the
 * person to another device. The person's own act, never on behalf.
 */
export async function setPreferences(
  db: Database,
  w: Writer,
  input: Record<string, unknown>,
): Promise<Outcome<Preferences>> {
  if (w.onBehalfOfHolderId) return forbidden()
  const change: Partial<Preferences> = {}
  const fields: Record<string, string> = {}
  for (const key of Object.keys(input)) {
    if (
      !['locale', 'appearance', 'detailedPortfolio', 'contactPhone', 'contactEmail'].includes(key)
    ) {
      fields[key] = 'unknown'
    }
  }
  // PAR-80: an adviser's contact details shown to the clients; blank clears one.
  for (const key of ['contactPhone', 'contactEmail'] as const) {
    if (!(key in input)) continue
    if (w.rights.audience !== 'partner') {
      fields[key] = 'adviser_only'
      continue
    }
    const raw = input[key]
    if (raw === null || (typeof raw === 'string' && raw.trim() === '')) {
      change[key] = null
      continue
    }
    const v = typeof raw === 'string' ? raw.trim() : ''
    if (
      key === 'contactPhone'
        ? PHONE.test(v)
        : plainAddress(v) && v.slice(v.indexOf('@')).includes('.')
    ) {
      change[key] = key === 'contactEmail' ? v.toLowerCase() : v
    } else fields[key] = key === 'contactPhone' ? 'phone' : 'email'
  }
  if ('locale' in input) {
    const v = LOCALES.find((l) => l === input.locale)
    if (v) change.locale = v
    else fields.locale = 'fr_or_en'
  }
  if ('appearance' in input) {
    const v = APPEARANCES.find((a) => a === input.appearance)
    if (v) change.appearance = v
    else fields.appearance = 'light_dark_or_auto'
  }
  if ('detailedPortfolio' in input) {
    if (typeof input.detailedPortfolio === 'boolean') {
      change.detailedPortfolio = input.detailedPortfolio
    } else fields.detailedPortfolio = 'boolean'
  }
  if (Object.keys(fields).length > 0) return invalid(fields)
  if (Object.keys(change).length === 0) return invalid({ body: 'one_preference' })
  return atomically(db, async (tx) => {
    const before = await readPreferences(tx, w.rights.userId)
    if (!before) return notFound()
    await tx
      .update(t.appUser)
      .set({ ...change, updatedAt: w.now })
      .where(eq(t.appUser.id, w.rights.userId))
    await record(tx, w, {
      subjectType: 'user',
      subjectId: w.rights.userId,
      action: 'user.preferences_changed',
      // The contact details are said changed, never written: an address any visitor types stays
      // out of the append-only timeline and its export (demo guards).
      before: Object.fromEntries(
        Object.keys(change).map((k) => [
          k,
          CONTACT_KEYS.includes(k) ? 'kept' : before[k as keyof Preferences],
        ]),
      ),
      after: Object.fromEntries(
        Object.entries(change).map(([k, v]) => [k, CONTACT_KEYS.includes(k) ? 'changed' : v]),
      ),
      staffOnly: true,
    })
    const after = { ...before, ...change }
    if (w.rights.audience === 'partner') return ok(after)
    const { contactPhone: _p, contactEmail: _e, ...own } = after
    return ok(own as Preferences)
  })
}

export type NotificationPreferences = {
  categories: { category: PreferenceCategory; email: boolean; push: boolean; locked: boolean }[]
}

async function readNotificationPreferences(
  db: Pick<Database, 'select'>,
  userId: string,
): Promise<NotificationPreferences> {
  const off = await db
    .select({
      category: t.notificationPreference.category,
      channel: t.notificationPreference.channel,
    })
    .from(t.notificationPreference)
    .where(
      and(
        eq(t.notificationPreference.userId, userId),
        eq(t.notificationPreference.enabled, false),
        inArray(t.notificationPreference.category, CATEGORIES),
      ),
    )
  const on = (category: PreferenceCategory, channel: string) =>
    category === 'security' || !off.some((o) => o.category === category && o.channel === channel)
  return {
    categories: CATEGORIES.map((category) => ({
      category,
      email: on(category, 'email'),
      push: on(category, 'push'),
      locked: category === 'security',
    })),
  }
}

/** INV-103 « Notifications »: an investor's switches, each on until switched off. */
export async function getNotificationPreferences(
  db: Database,
  w: Writer,
): Promise<Outcome<NotificationPreferences>> {
  if (w.rights.audience !== 'investor') return forbidden()
  return ok(await readNotificationPreferences(db, w.rights.userId))
}

/** One switch of INV-103's table; security cannot be switched off. Answers the whole table. */
export async function setNotificationPreference(
  db: Database,
  w: Writer,
  input: Record<string, unknown>,
): Promise<Outcome<NotificationPreferences>> {
  if (w.rights.audience !== 'investor' || w.onBehalfOfHolderId) return forbidden()
  const category = CATEGORIES.find((c) => c === input.category)
  const channel = CHANNELS.find((c) => c === input.channel)
  const fields: Record<string, string> = {}
  if (!category) fields.category = 'unknown'
  if (!channel) fields.channel = 'email_or_push'
  if (typeof input.enabled !== 'boolean') fields.enabled = 'boolean'
  if (category === 'security') fields.category = 'locked'
  if (Object.keys(fields).length > 0 || !category || !channel) return invalid(fields)
  const enabled = input.enabled as boolean
  return atomically(db, async (tx) => {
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
    return ok(await readNotificationPreferences(tx, w.rights.userId))
  })
}

/**
 * PAR-80 « Notifications » (D2 v144): an adviser's seven categories (v214: « Messages de clients »), each « Dans l'espace » and
 * « Par e-mail », on until switched off, security always on; and the daily summary's hour.
 */
export type PartnerNotificationPreferences = {
  categories: { category: PartnerCategory; inApp: boolean; email: boolean; locked: boolean }[]
  dailySummaryHour: number | null
}

const PARTNER_CHANNELS = ['in_app', 'email'] as const

/** PAR-80's table for the adviser who reads it. */
export async function getPartnerPreferences(
  db: Database,
  w: Writer,
): Promise<Outcome<PartnerNotificationPreferences>> {
  if (w.rights.audience !== 'partner') return forbidden()
  return ok(await readPartnerPreferences(db, w.rights.userId))
}

async function readPartnerPreferences(
  db: Pick<Database, 'select'>,
  userId: string,
): Promise<PartnerNotificationPreferences> {
  const off = await db
    .select({
      category: t.notificationPreference.category,
      channel: t.notificationPreference.channel,
    })
    .from(t.notificationPreference)
    .where(
      and(
        eq(t.notificationPreference.userId, userId),
        eq(t.notificationPreference.enabled, false),
        inArray(t.notificationPreference.category, PARTNER_CATEGORY_LIST),
      ),
    )
  const [user] = await db
    .select({ hour: t.appUser.dailySummaryHour })
    .from(t.appUser)
    .where(eq(t.appUser.id, userId))
  const on = (category: PartnerCategory, channel: string) =>
    category === 'security' || !off.some((o) => o.category === category && o.channel === channel)
  return {
    categories: PARTNER_CATEGORY_LIST.map((category) => ({
      category,
      inApp: on(category, 'in_app'),
      email: on(category, 'email'),
      locked: category === 'security',
    })),
    dailySummaryHour: user?.hour ?? null,
  }
}

/**
 * One switch of PAR-80's table (`category`, `channel` `in_app` or `email`, `enabled`), or the
 * daily summary (`dailySummaryHour`: 7, 8, 12, 18, or null to stop it). Answers the whole table.
 */
export async function setPartnerPreference(
  db: Database,
  w: Writer,
  input: Record<string, unknown>,
): Promise<Outcome<PartnerNotificationPreferences>> {
  if (w.rights.audience !== 'partner') return forbidden()
  if ('dailySummaryHour' in input) {
    const hour = input.dailySummaryHour
    if (hour !== null && !SUMMARY_HOURS.some((h) => h === hour)) {
      return invalid({ dailySummaryHour: 'hour_7_8_12_18_or_null' })
    }
    if (Object.keys(input).length > 1) return invalid({ body: 'summary_alone' })
    return atomically(db, async (tx) => {
      const before = await readPartnerPreferences(tx, w.rights.userId)
      await tx
        .update(t.appUser)
        .set({ dailySummaryHour: hour as number | null, updatedAt: w.now })
        .where(eq(t.appUser.id, w.rights.userId))
      await record(tx, w, {
        subjectType: 'user',
        subjectId: w.rights.userId,
        action: 'user.preferences_changed',
        before: { dailySummaryHour: before.dailySummaryHour },
        after: { dailySummaryHour: hour },
        staffOnly: true,
      })
      return ok(await readPartnerPreferences(tx, w.rights.userId))
    })
  }
  const category = PARTNER_CATEGORY_LIST.find((c) => c === input.category)
  const channel = PARTNER_CHANNELS.find((c) => c === input.channel)
  const fields: Record<string, string> = {}
  if (!category) fields.category = 'unknown'
  if (!channel) fields.channel = 'in_app_or_email'
  if (typeof input.enabled !== 'boolean') fields.enabled = 'boolean'
  if (category === 'security') fields.category = 'locked'
  if (Object.keys(fields).length > 0 || !category || !channel) return invalid(fields)
  const enabled = input.enabled as boolean
  return atomically(db, async (tx) => {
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
    return ok(await readPartnerPreferences(tx, w.rights.userId))
  })
}
