'use server'

import { revalidatePath } from 'next/cache'
import { PARTNER_CATEGORIES, type PartnerCategory, partner } from '../../../lib/core'

/** The pages read at most (of 50 lines), and the ids `core` marks in one call. */
const MAX_PAGES = 40
const CHUNK = 100

export type MarkAllAnswer = { ok: true; count: number } | { ok: false }

/**
 * PAR-11 « Tout marquer comme lu » (state 2): every unread line of the category chosen, or of
 * all, beyond the pages shown, marked by chunks of the most `core` takes at once.
 */
export async function markAllRead(category: string | null): Promise<MarkAllAnswer> {
  const only =
    category === null
      ? null
      : (PARTNER_CATEGORIES.find((c): c is PartnerCategory => c === category) ?? undefined)
  if (only === undefined) return { ok: false }
  const ids: string[] = []
  let next: string | null = null
  for (let i = 0; i < MAX_PAGES; i++) {
    const page = await partner.notifications(next)
    for (const n of page.items) if (!n.readAt && (only === null || n.group === only)) ids.push(n.id)
    next = page.next
    if (!next) break
  }
  for (let i = 0; i < ids.length; i += CHUNK) {
    const { status } = await partner.markRead(ids.slice(i, i + CHUNK))
    if (status >= 300) return { ok: false }
  }
  revalidatePath('/', 'layout')
  return { ok: true, count: ids.length }
}
