import type { MessageKey } from '@1vest/i18n'
import type { Notification } from './core'
import type { Texts } from './text'

/**
 * A notice's line in INV-11: its text by its code and subject first (#561: N1 for a redemption
 * her adviser prepared), then by its code, then the generic line. Never an amount or a fund.
 */
export function noticeText(
  n: Pick<Notification, 'code' | 'subjectType'> & { params?: Record<string, string> },
  x: Pick<Texts, 'say'>,
) {
  // D1 (suite) v70 3 a: who answered his report, by name (never in the push).
  if (n.code === 'COMPANY_FILE_ANSWERED' && n.params?.adviser)
    return x.say('portal.panel.company_answered', { adviser: n.params.adviser })
  return (
    (n.subjectType ? x.say(`portal.notif.${n.code}.${n.subjectType}` as MessageKey) : '') ||
    x.say(`portal.notif.${n.code}` as MessageKey) ||
    x.say('portal.notif.other')
  )
}
