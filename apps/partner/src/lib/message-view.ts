import { type Locale, t } from '@1vest/i18n'
import type { ClientMessage } from './core'
import { day, say } from './format'

/**
 * What a message is about: the order the writer chose, with its date, or the file (D2 v214
 * state 1). The list names the fund short (« VCE 3, part A »), the message in full.
 */
export function concernOf(m: ClientMessage, locale: Locale, short = false) {
  if (m.subscription) {
    const fund = (short ? m.subscription.fundShort : null) ?? m.subscription.fund ?? ''
    const order = m.subscription.shareClass
      ? say('partner.msg.order', locale, { fund, code: m.subscription.shareClass })
      : fund
    return say('partner.msg.order.on', locale, {
      order,
      date: day(m.subscription.createdAt, locale),
    })
  }
  return m.subject === 'investor_file' ? t('partner.msg.file', locale) : null
}

/**
 * The reader's mark (D2 v214): « Lu à l'instant » once core has marked it on opening (`?lu=1`),
 * then « Lu »; « Nouveau » while it is unread.
 */
export function markOf(m: ClientMessage, justRead: boolean, locale: Locale) {
  if (!m.recipient) return undefined
  if (justRead && !m.unread)
    return { tone: 'info' as const, label: t('partner.msg.read_now', locale) }
  return m.unread
    ? { tone: 'info' as const, label: t('partner.msg.new', locale) }
    : { tone: 'neutral' as const, label: t('partner.msg.read', locale) }
}

/** « 240 Ko », « 1,2 Mo ». */
export function sizeOf(bytes: number, locale: Locale) {
  if (bytes >= 1024 * 1024)
    return say('partner.msg.size.mb', locale, {
      n: (bytes / (1024 * 1024)).toLocaleString(locale === 'en' ? 'en-GB' : 'fr-FR', {
        maximumFractionDigits: 1,
      }),
    })
  return say('partner.msg.size.kb', locale, { n: String(Math.max(1, Math.round(bytes / 1024))) })
}

/**
 * Who wrote an entity's message, and on what basis (D2 v217 state 1): « De Lou Ferrazane,
 * membre de l'équipe de la société », « De Étienne Rouvière, représentant légal ».
 */
export function writerOf(m: ClientMessage, locale: Locale) {
  return say(
    m.author.role === 'legal_representative'
      ? 'partner.em.by.legal_representative'
      : 'partner.em.by.member',
    locale,
    { name: m.author.name ?? '' },
  )
}

/** « au titre de la présidence »: a company's signatory's office, never gendered (#756). */
export function officeOf(
  type: 'legal_representative' | 'authorised_signatory',
  legalForm: string | null,
) {
  if (type === 'authorised_signatory') return 'partner.em.role.signatory' as const
  const form = (legalForm ?? '').toUpperCase()
  return /\bSAS/.test(form) || form === 'SA'
    ? ('partner.em.role.president' as const)
    : /SARL|EURL|SCI|SC\b/.test(form)
      ? ('partner.em.role.manager' as const)
      : ('partner.em.role.legal' as const)
}
