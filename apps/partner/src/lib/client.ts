import { cache } from 'react'
import { partner } from './core'
import { isDirect } from './direct'

/**
 * A client's record (PAR-21): the holder, its file and its orders, read once per request. Her
 * own subscriptions, served while she shows them (D2 v133), stand apart in `direct`: they are
 * never the firm's to act on, so no « Ce qui est attendu » and no tab dot counts them.
 */
export const clientRecord = cache(async (id: string) => {
  const holder = await partner.holder(id)
  if (!holder) return null
  const [file, orders] = await Promise.all([
    holder.file ? partner.file(holder.file.id) : Promise.resolve(null),
    partner.subscriptions({ holderId: id }),
  ])
  return {
    holder,
    file,
    subscriptions: orders.filter((s) => !isDirect(s)),
    direct: orders.filter(isDirect),
  }
})

/** The statuses in which an order is still in progress (the tab's dot, « Ce qui est attendu »). */
export const IN_PROGRESS = [
  'draft',
  'awaiting_investor',
  'awaiting_adviser',
  'awaiting_signature',
  'under_review',
  'info_requested',
  'approved',
  'funded',
]
