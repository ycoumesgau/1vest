import type { Locale, MessageKey } from '@1vest/i18n'
import type { IconName } from '@1vest/ui'
import type { DeviceSession, PartnerCategory, PartnerNotification, PartnerSettings } from './core'
import { clock, day, parisDay, say, sayMaybe } from './format'

/**
 * PAR-80 « Profil et préférences » and PAR-11 « Notifications » (D2 v144): what the two pages
 * write from `core`'s answers. Nothing is decided here: the lines, the groups, the sentences.
 */

/** « Navigateur sur Windows », « Application sur iPhone »: `core` keeps no browser nor town. */
export function deviceTitle(s: DeviceSession, locale: Locale) {
  if (s.kind === 'app' && s.device)
    return say('partner.acc.device.app', locale, { device: s.device })
  return s.device
    ? say('partner.acc.device.web', locale, { device: s.device })
    : say('partner.acc.device.web.unknown', locale)
}

/** A phone or a tablet takes the phone's icon, a computer D2's screen. */
export const deviceIcon = (s: DeviceSession): IconName =>
  s.device === 'iPhone' || s.device === 'Android' || s.device === 'iPad'
    ? 'smartphone'
    : 'dashboard'

/** « Cet appareil · session en cours » or « Dernière activité le 21/11/2026 à 09:02 ». */
export const deviceMeta = (s: DeviceSession, locale: Locale) =>
  s.current
    ? say('partner.acc.device.this', locale)
    : say('partner.acc.device.last', locale, {
        date: day(s.lastSeenAt, locale),
        time: clock(s.lastSeenAt, locale),
      })

/** This device first, then the others as `core` orders them (the latest activity first). */
export const devicesInOrder = (sessions: readonly DeviceSession[]) => [
  ...sessions.filter((s) => s.current),
  ...sessions.filter((s) => !s.current),
]

/**
 * A notification's sentence (PAR-11): the code's text with the client and the fund `core`
 * named. A line whose client is no longer named (a client who left the firm) takes the code's
 * text without a name, as the bell writes it; a fund not named is left out of the sentence.
 */
export function notificationText(n: PartnerNotification, locale: Locale): string {
  // D2 v214 states 7 and 7 b: an entity's message names it, and a team member who wrote.
  const company = n.code === 'CLIENT_MESSAGE' ? n.params?.company : undefined
  const writer = company ? n.params?.writer : undefined
  const key =
    n.code === 'N10' && !n.client && n.fund
      ? 'partner.notif.N10.fund'
      : company
        ? `partner.notif.CLIENT_MESSAGE.${writer ? 'member' : 'for'}`
        : null
  let template = sayMaybe(key ?? `partner.notif.${n.code}`, locale)
  if (template === null || (template.includes('{{client}}') && !n.client))
    return (
      (n.subjectType ? sayMaybe(`portal.notif.${n.code}.${n.subjectType}`, locale) : null) ??
      sayMaybe(`portal.notif.${n.code}`, locale) ??
      say('portal.notif.other', locale)
    )
  if (!n.fund) template = template.replace(/[,:]?\s*\{\{fund\}\}/, '')
  // French elides « de » before a vowel: « la souscription d’Albane Ravier ».
  if (locale === 'fr' && n.client && /^[AEIOUYÂÉÈÊÎÔ]/i.test(n.client))
    template = template.replace(/\bde \{\{client\}\}/, 'd’{{client}}')
  // D2 v214 state 3: a client's message names the subject she chose, never her text.
  const subject = n.params?.subject
    ? (sayMaybe(`adviser_message.subject.${n.params.subject}`, locale) ?? '')
    : ''
  return template
    .replace('{{client}}', n.client ?? '')
    .replace('{{fund}}', n.fund ?? '')
    .replace('{{subject}}', subject)
    .replace('{{company}}', company ?? '')
    .replace('{{writer}}', writer ?? '')
}

export type Period = 'today' | 'week' | 'earlier'

/** « Aujourd'hui », « Les 7 derniers jours », « Plus tôt », by the day in Paris. */
export function periodOf(iso: string, now: Date): Period {
  if (parisDay(new Date(iso)) === parisDay(now)) return 'today'
  return now.getTime() - new Date(iso).getTime() < 7 * 86_400_000 ? 'week' : 'earlier'
}

/** « Aujourd'hui à 10:05 », « Le 28/11/2026 à 18:40 », and earlier « Le 22/11/2026 ». */
export function notificationWhen(iso: string, locale: Locale, now: Date) {
  const period = periodOf(iso, now)
  if (period === 'today') return say('partner.notif.at.today', locale, { time: clock(iso, locale) })
  if (period === 'week')
    return say('partner.notif.at.day', locale, { date: day(iso, locale), time: clock(iso, locale) })
  return say('partner.notif.at.date', locale, { date: day(iso, locale) })
}

/** The line under a notification: its category, then when. */
export function notificationLine(n: PartnerNotification, locale: Locale, now: Date) {
  const when = notificationWhen(n.createdAt, locale, now)
  return n.group
    ? say('partner.notif.line', locale, {
        group: say(`partner.notif.group.${n.group}` as MessageKey, locale),
        when,
      })
    : when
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

/** PAR-11's filters: « Non lues » and one category. */
export function filtered(
  items: readonly PartnerNotification[],
  filter: { unread: boolean; category: PartnerCategory | null },
) {
  return items.filter(
    (n) => (!filter.unread || !n.readAt) && (!filter.category || n.group === filter.category),
  )
}

/** PAR-11 « Ce que vous recevez »: the three lines of the side box. */
export function received(settings: PartnerSettings, locale: Locale) {
  const inApp = settings.categories.filter((c) => c.inApp).length
  const total = settings.categories.length
  const email = settings.categories.filter((c) => c.email)
  const names = email.map((c, i) => {
    const name = say(`partner.notif.group.${c.category}` as MessageKey, locale)
    return i === 0 ? name : lowerFirst(name, locale)
  })
  return {
    inApp:
      inApp === total
        ? say('partner.notif.receive.inapp.all', locale)
        : inApp === 0
          ? say('partner.notif.receive.none', locale)
          : say('partner.notif.receive.inapp.some', locale, { n: inApp }),
    email:
      names.length === 0
        ? say('partner.notif.receive.none', locale)
        : new Intl.ListFormat(locale, { type: 'conjunction' }).format(names),
    daily:
      settings.dailySummaryHour === null
        ? say('partner.notif.receive.daily.off', locale)
        : say('partner.notif.receive.daily', locale, { hour: settings.dailySummaryHour }),
  }
}

/** « Demandes de 1vest » in the middle of a French list: its first letter only; English keeps its capitals for « 1vest ». */
const lowerFirst = (text: string, locale: Locale) =>
  text.charAt(0).toLocaleLowerCase(locale) + text.slice(1)

/**
 * PAR-80 state 1: when the sample summary says it left, « Lun. 30/11/2026, 08:00 », on the day
 * in Paris if it is a working day, else the next Monday: the summary leaves on working days only.
 */
export function sampleTime(now: Date, hour: number, locale: Locale): string {
  const weekday = (d: Date) =>
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', weekday: 'short' }).format(d)
  let at = now
  while (['Sat', 'Sun'].includes(weekday(at))) at = new Date(at.getTime() + 86_400_000)
  const name = new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    timeZone: 'Europe/Paris',
    weekday: 'short',
  }).format(at)
  const label = name.charAt(0).toUpperCase() + name.slice(1)
  return `${label} ${day(at.toISOString(), locale)}, ${String(hour).padStart(2, '0')}:00`
}
