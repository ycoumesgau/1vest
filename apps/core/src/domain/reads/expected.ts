import type { Rights } from '../access/authorize'
import { holderScope } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { currentFileId, getFile, listSubscriptionRequests, listSubscriptions } from '.'

/** An identity document expiring within this time is to update (D1 `Accueil`). */
export const ID_EXPIRY_DAYS = 183

/**
 * The actions INV-10 lists under « Ce qui vous attend » (D1 `Accueil`, `apps/investor`'s home),
 * counted the same way, over every holder the investor acts for: the push's badge (investor PRD
 * 11.2 rule 4, #392).
 *
 * - an order to sign (none while the holder's file is restricted, which holds every signature),
 *   or to complete (neither once 1vest refused the file, which takes no signature: #981);
 * - each open request addressed to the investor on an order whose information is asked;
 * - an approved order paid by transfer whose funds have not arrived;
 * - the file's update until it is sent, or else an identity document expiring within six months.
 */
export async function expectedActions(db: Database, rights: Rights, now: Date): Promise<number> {
  if (rights.audience !== 'investor') return 0
  const restricted = new Set<string>()
  const refused = new Set<string>()
  let actions = 0
  const holders = await db
    .select({ id: t.holder.id })
    .from(t.holder)
    .where(holderScope(rights, 'file.read'))
  for (const { id: holderId } of holders) {
    const fileId = await currentFileId(db, rights, holderId)
    if (!fileId.ok) continue
    const file = await getFile(db, rights, fileId.value)
    if (!file.ok) continue
    if (file.value.status === 'restricted') restricted.add(holderId)
    if (file.value.status === 'rejected') refused.add(holderId)
    const update = file.value.update
    if (update) {
      if (!update.sentAt) actions++
      continue
    }
    const identity = file.value.blocks.find((b) => b.kind === 'identity') as
      | { data?: { idDocument?: { expiresOn?: unknown } } }
      | undefined
    const expiresOn = identity?.data?.idDocument?.expiresOn
    if (
      typeof expiresOn === 'string' &&
      Date.parse(expiresOn) - now.getTime() < ID_EXPIRY_DAYS * 86_400_000
    ) {
      actions++
    }
  }
  let cursor: string | null = null
  do {
    const page = await listSubscriptions(db, rights, { cursor, limit: 100 })
    if (!page.ok) break
    for (const sub of page.value.items) {
      switch (sub.status) {
        case 'awaiting_signature':
          if (!restricted.has(sub.holderId ?? '') && !refused.has(sub.holderId ?? '')) actions++
          break
        case 'awaiting_investor':
          if (!refused.has(sub.holderId ?? '')) actions++
          break
        case 'info_requested': {
          const requests = await listSubscriptionRequests(db, rights, sub.id as string)
          if (requests.ok) {
            actions += requests.value.filter(
              (r) => r.status === 'open' && r.addresseeRole === 'investor',
            ).length
          }
          break
        }
        case 'approved':
          if (sub.paymentMethod?.method === 'transfer' && !sub.payment?.receivedAt) actions++
          break
      }
    }
    cursor = page.value.next
  } while (cursor)
  return actions
}
