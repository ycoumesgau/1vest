import { formatDate, type IconName } from '@1vest/ui'
import type { DeviceSession, StaffCategory, StaffNotification } from './account'
import type { Say } from './formats'

/**
 * BO-10 « Notifications » (D3 v238, #1244): what the page writes from `core`'s answers. A line
 * says what happened with the client, the firm or the task `core` named; without the name it
 * needs, it says the bell's sentence.
 */

/** The bell's sentence of a code, as the panel writes it. */
const bell = (n: StaffNotification, say: Say) =>
  (n.subjectType ? say(`portal.notif.${n.code}.${n.subjectType}`) : '') ||
  say(`portal.notif.${n.code}`) ||
  say('portal.notif.other')

const PAYMENT_CASES = ['payer', 'short', 'over', 'expected', 'debit'] as const

export function notificationText(n: StaffNotification, say: Say, locale: 'fr' | 'en'): string {
  const p = n.params ?? {}
  const client = n.client
  switch (n.code) {
    case 'TASK':
      return client ? say('bo.notif.text.TASK', { client }) : bell(n, say)
    case 'TASK_LATE': {
      const task = p.kind ? say(`bo.task.${p.kind}`) : ''
      return task ? say('bo.notif.text.TASK_LATE', { task }) : bell(n, say)
    }
    case 'STAFF_CONTACT_CHANGED':
      return client && p.firm
        ? say('bo.notif.text.STAFF_CONTACT_CHANGED', { firm: p.firm, client })
        : bell(n, say)
    case 'STAFF_PIECE_RECEIVED':
      return client ? say('bo.notif.text.STAFF_PIECE_RECEIVED', { client }) : bell(n, say)
    case 'STAFF_PAYMENT_RECEIVED': {
      const known = PAYMENT_CASES.find((c) => c === p.case)
      return client && known
        ? say(`bo.notif.text.STAFF_PAYMENT_RECEIVED.${known}`, { client })
        : bell(n, say)
    }
    case 'STAFF_CENTRALISED':
      return p.cutOffDate
        ? say('bo.notif.text.STAFF_CENTRALISED', { date: formatDate(p.cutOffDate, locale) })
        : bell(n, say)
    case 'STAFF_DOCUMENT_PUBLISHED': {
      const count = Number.parseInt(p.count ?? '', 10)
      if (!Number.isFinite(count) || count < 1) return bell(n, say)
      return count === 1
        ? say('bo.notif.text.STAFF_DOCUMENT_PUBLISHED.one')
        : say('bo.notif.text.STAFF_DOCUMENT_PUBLISHED.many', { count })
    }
    default:
      return bell(n, say)
  }
}

export type Period = 'today' | 'week' | 'earlier'

const parisDay = (d: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(d)

/** « Aujourd'hui », « Les 7 derniers jours », « Plus tôt », by the day in Paris. */
export function periodOf(iso: string, now: Date): Period {
  if (parisDay(new Date(iso)) === parisDay(now)) return 'today'
  return now.getTime() - new Date(iso).getTime() < 7 * 86_400_000 ? 'week' : 'earlier'
}

const clock = (iso: string, locale: 'fr' | 'en') =>
  new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    timeZone: 'Europe/Paris',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso))

/** « 09:31 » today, « Hier à 17:48 » the day before, then « Le 08/11/2026 » (D3 v238). */
export function notificationWhen(iso: string, say: Say, locale: 'fr' | 'en', now: Date) {
  const at = new Date(iso)
  if (parisDay(at) === parisDay(now)) return clock(iso, locale)
  if (parisDay(at) === parisDay(new Date(now.getTime() - 86_400_000)))
    return say('bo.notif.at.yesterday', { time: clock(iso, locale) })
  return say('bo.notif.at.date', { date: formatDate(iso, locale) })
}

/** The line under a notification: its category, then when. */
export function notificationLine(n: StaffNotification, say: Say, locale: 'fr' | 'en', now: Date) {
  const when = notificationWhen(n.createdAt, say, locale, now)
  return n.group ? say('bo.notif.line', { group: say(`bo.notif.group.${n.group}`), when }) : when
}

/** The lines in their periods, in order, the empty periods left out. */
export function byPeriod<T extends { createdAt: string }>(items: readonly T[], now: Date) {
  const periods: { period: Period; items: T[] }[] = []
  for (const item of items) {
    const period = periodOf(item.createdAt, now)
    const last = periods.at(-1)
    if (last?.period === period) last.items.push(item)
    else periods.push({ period, items: [item] })
  }
  return periods
}

/** « Non lues » and one category. */
export function filtered(
  items: readonly StaffNotification[],
  filter: { unread: boolean; category: StaffCategory | null },
) {
  return items.filter(
    (n) => (!filter.unread || !n.readAt) && (!filter.category || n.group === filter.category),
  )
}

/** The icon of a line, by its category (D3 v238). */
export const notificationIcon = (n: StaffNotification): IconName =>
  n.code === 'STAFF_PAYMENT_RECEIVED'
    ? 'bank'
    : n.code === 'STAFF_CENTRALISED'
      ? 'check-circle'
      : n.code === 'STAFF_CONTACT_CHANGED'
        ? 'person'
        : n.group === 'reminders'
          ? 'hourglass'
          : n.group === 'security'
            ? 'shield-check'
            : 'document'

/** « Navigateur sur Mac », « Application sur iPhone ». */
export function deviceTitle(s: DeviceSession, say: Say) {
  if (s.kind === 'app' && s.device) return say('bo.acc.device.app', { device: s.device })
  return s.device
    ? say('bo.acc.device.web', { device: s.device })
    : say('bo.acc.device.web.unknown')
}

/** « Navigateur sur Mac, Paris · actif maintenant ». */
export function deviceMeta(s: DeviceSession, say: Say, locale: 'fr' | 'en') {
  const device = [deviceTitle(s, say), s.city].filter(Boolean).join(', ')
  return s.current
    ? say('bo.acc.device.now', { device })
    : say('bo.acc.device.last', {
        device,
        date: formatDate(s.lastSeenAt, locale),
        time: clock(s.lastSeenAt, locale),
      })
}
