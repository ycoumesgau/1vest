'use server'

import { type FoundAddress, foundAddresses } from '@1vest/portal/address'
import { partner } from '../../../../../lib/core'

/**
 * PAR-24 « Coordonnées », « Adresse » (#709 point 6, as INV-42 rule 1): the addresses in France
 * that start with what the adviser typed, five at most, as `core` finds them for her session;
 * none on a refusal or a failure, and the field stays free.
 */
export async function searchAddress(text: string): Promise<FoundAddress[]> {
  if (typeof text !== 'string') return []
  const q = text.trim().slice(0, 200)
  if (q.length < 3) return []
  try {
    return foundAddresses(await partner.addresses(q))
  } catch {
    return []
  }
}
