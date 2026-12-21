import { type Locale, t } from '@1vest/i18n'
import type { Request, Subscription } from './core'

const CLIENT_ROLES = ['investor', 'lp_contact', 'lp_preparer', 'lp_signatory']

/**
 * Who an order waits on, in the adviser's words (« Action attendue de »): « Vous », « Votre
 * client » or « 1vest ». An order waiting on a request is the addressee's: the client's or
 * the adviser's.
 */
export function ownerOf(
  sub: Subscription,
  myId: string,
  locale: Locale,
  requests: Pick<Request, 'status' | 'addresseeRole'>[] = [],
) {
  const me = { who: 'me' as const, label: t('partner.client.owner.you', locale) }
  // A paper form filed waits for the middle office (D2 PAR-33 · États state 4).
  if (sub.paperSignature) {
    return { who: 'onevest' as const, label: t('partner.client.owner.onevest', locale) }
  }
  if (sub.ownerUserId === myId) return me
  const open = requests.find((r) => r.status === 'open')
  const role = sub.ownerRole === 'request_addressee' ? open?.addresseeRole : sub.ownerRole
  // The adviser's turn: the session's, unless `core` names another adviser of the firm.
  if (sub.status === 'draft' || role === 'adviser' || role === 'initiator') {
    return sub.ownerUserId
      ? { who: 'adviser' as const, label: t('partner.clients.owner.adviser', locale) }
      : me
  }
  if (CLIENT_ROLES.includes(role ?? '')) {
    return { who: 'client' as const, label: t('partner.client.owner.client', locale) }
  }
  return { who: 'onevest' as const, label: t('partner.client.owner.onevest', locale) }
}
