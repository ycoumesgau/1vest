import { callCore, caller } from '@1vest/portal/server'

/**
 * BO-10 « Profil », « Sécurité et préférences » and « Notifications » (D3 v238, #1244): the
 * back office's reads and writes of the account in `core`, from the portal's server with the
 * caller's session. Kept apart from `core.ts`, which every branch edits.
 */

/** The five categories of D3 v238's table, in its order. */
export const STAFF_CATEGORIES = [
  'tasks',
  'reminders',
  'responses',
  'operations',
  'security',
] as const
export type StaffCategory = (typeof STAFF_CATEGORIES)[number]

export type StaffSetting = {
  category: StaffCategory
  inApp: boolean
  email: boolean
  locked: boolean
}
export type StaffSettings = { categories: StaffSetting[] }

/** `me/preferences` for a staff member: the language, and who holds the name and the address. */
export type StaffPreferences = {
  locale: 'fr' | 'en'
  demoProfile: boolean
  staff?: { email: string; admin: string | 'self' | null }
}

/** A device signed in to the account. */
export type DeviceSession = {
  id: string
  kind: 'web' | 'app'
  device: 'iPhone' | 'iPad' | 'Android' | 'Mac' | 'Windows' | 'Linux' | null
  city: string | null
  current: boolean
  firstSeenAt: string
  lastSeenAt: string
}

/** A line of the staff member's notifications, with what `core` names on it (BO-10). */
export type StaffNotification = {
  id: string
  code: string
  subjectType?: string | null
  target: string | null
  params: Record<string, string>
  readAt: string | null
  createdAt: string
  group: StaffCategory | null
  client: string | null
  fund: string | null
}

type Answer<T> = { status: number; body: T }

async function ask<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT'
    body?: unknown
    query?: Record<string, string>
  } = {},
): Promise<Answer<T>> {
  const response = await callCore(`backoffice/${path}`, { ...(await caller()), ...options })
  const text = await response.text()
  let body: unknown = {}
  try {
    body = text ? JSON.parse(text) : {}
  } catch {
    body = {}
  }
  return { status: response.status, body: body as T }
}

/** A read: its body, or null when `core` refuses it or fails. */
async function read<T>(path: string, query?: Record<string, string>): Promise<T | null> {
  const answer = await ask<T>(path, { query })
  return answer.status === 200 ? answer.body : null
}

export const account = {
  preferences: () => read<StaffPreferences>('me/preferences'),
  setLocale: (locale: 'fr' | 'en') =>
    ask<StaffPreferences>('me/preferences', { method: 'PATCH', body: { locale } }),
  settings: () => read<StaffSettings>('me/notification-preferences'),
  setSetting: (body: { category: StaffCategory; channel: 'in_app' | 'email'; enabled: boolean }) =>
    ask<StaffSettings>('me/notification-preferences', { method: 'PUT', body }),
  sessions: () => read<{ demoProfile: boolean; sessions: DeviceSession[] }>('me/sessions'),
  /** One page of the notifications, newest first, with the cursor of the next; null on failure. */
  notifications: (cursor?: string | null) =>
    read<{ items: StaffNotification[]; next: string | null }>('notifications', {
      limit: '50',
      ...(cursor ? { cursor } : {}),
    }),
  markRead: (ids: string[]) => ask<object>('notifications/read', { method: 'POST', body: { ids } }),
  /** The bell's count: every unread notification, beyond the pages read. */
  unread: async () => (await read<{ unread: number }>('counts'))?.unread ?? 0,
}
