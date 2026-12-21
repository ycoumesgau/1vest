import { ibanValid } from '@1vest/places'
import type { CompanyAccount } from './company-core'

/**
 * A RIB read that gives no IBAN `core` would accept (none read, or one that fails ISO 13616's
 * check): « Continuer » cannot accept it, and the RIB is not typed over either (`core` takes typed
 * fields only from an unread RIB). Said before the click: remove it, then drop a legible one.
 */
export function ribUnusable(account: CompanyAccount): boolean {
  if (!account.documentId || account.mode !== 'read') return false
  if (account.otherHolder || account.outside) return false
  if (account.accepted.iban) return false
  const iban = account.proposed?.iban
  return !iban || !ibanValid(iban)
}
