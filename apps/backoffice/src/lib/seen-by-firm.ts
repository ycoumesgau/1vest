import type { DocumentRow } from './core'
import type { HolderOrder } from './records'

/**
 * Whether the referent firm reads a document: the holder's own documents when they are advised,
 * but never one of a direct order, which the firm does not see (#253, D2 v124), nor the notice of
 * a redemption she asked herself (#841). A notice says so as `core` decides it: a subscription's
 * is not the firm's while its balance counts direct units she hides (#919, #253).
 */
export function seenByFirm(d: DocumentRow, advised: boolean, orders: HolderOrder[]) {
  if (!advised) return false
  if (d.redemption) return d.redemption.firmReads === true
  if (d.subscriptionNotice) return d.subscriptionNotice.firmReads === true
  if (!d.subscriptionId) return true
  return orders.find((o) => o.id === d.subscriptionId)?.channel === 'advised'
}
