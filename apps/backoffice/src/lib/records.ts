import { callCore, caller } from '@1vest/portal/server'
import { cache } from 'react'
import { bo, type Subscription } from './core'

/**
 * The reads of the investor records (BO-30, BO-31; issue #213), from the portal's server with
 * the caller's session. The list is `core`'s `GET backoffice/holders`, read whole (the house holds
 * a few dozen holders in the demonstration), then filtered and paged by the page.
 */

/** A line of `GET backoffice/holders`, as `core` serves it to the back office. */
export type HolderLine = {
  id: string
  type: 'person' | 'legal_entity'
  name: string
  referent: { id: string; name: string } | null
  /** The current file, when the session reads files; null otherwise. */
  file: {
    id: string
    status: string
    nextReviewAt: string | null
    dueOn: string | null
    due: string | null
    overdue: boolean
  } | null
  /** The holder's channel now, as her record reads it (BO-30, #370): a direct client with a firm is `advised`. */
  channel?: 'direct' | 'advised' | 'institutional' | string | null
  /** The adviser's firm (#210, first pull request). */
  firm?: { id: string; name: string } | null
  /** An entity's client group (#210, first pull request). */
  clientGroup?: { id: string; name: string } | null
}

type Listing = { items: HolderLine[]; next: string | null; total?: number }

async function readHolders(cursor: string | null): Promise<Listing | null> {
  const who = await caller()
  const query: Record<string, string> = { limit: '100' }
  if (cursor) query.cursor = cursor
  const response = await callCore('backoffice/holders', { ...who, query })
  if (response.status !== 200) return null
  try {
    return (await response.json()) as Listing
  } catch {
    return null
  }
}

/** Every holder the session reads, page after page (at most 500 lines); null when refused. */
export const allHolders = cache(async (): Promise<HolderLine[] | null> => {
  const items: HolderLine[] = []
  let cursor: string | null = null
  for (let n = 0; n < 5; n++) {
    const page = await readHolders(cursor)
    if (!page) return n === 0 ? null : items
    items.push(...page.items)
    cursor = page.next
    if (!cursor) break
  }
  return items
})

/** A line of `GET backoffice/holders/:id/positions`, the fields BO-31 reads. */
export type PositionLine = {
  id: string
  fund: { id: string; name: string; shortName: string | null }
  shareClass: { id: string; code: string; currency: string; unitDecimals: number }
  unitsScaled: number
  currency: string
  nav: { date: string; value: string } | null
  firstInvestedOn: string | null
  paidIn: number
  distributed: number
  value: number
}

export type Positions = {
  positions: PositionLine[]
  totals: { currency: string; funds: number; paidIn: number; distributed: number; value: number }
}

/** The holder's positions (INV-20's read, for whoever reads the holder); null when refused. */
export const positionsOf = cache(async (holderId: string): Promise<Positions | null> => {
  const who = await caller()
  const response = await callCore(
    `backoffice/holders/${encodeURIComponent(holderId)}/positions`,
    who,
  )
  if (response.status !== 200) return null
  try {
    return (await response.json()) as Positions
  } catch {
    return null
  }
})

/** An order of the holder, with the names `core` adds to a list's line. */
export type HolderOrder = Subscription & {
  fund?: { id: string; name: string; shortName: string | null } | null
  shareClass?: { id: string; code: string } | null
  firm?: { id: string; name: string } | null
}

/** The holder's orders, latest first (one page of 100: a holder has a few). Null when refused. */
export const ordersOf = cache(async (holderId: string): Promise<HolderOrder[] | null> => {
  const page = await bo.subscriptions({ holderId })
  return page ? (page.items as HolderOrder[]) : null
})
