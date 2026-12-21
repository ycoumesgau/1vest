import { callCore, caller } from '@1vest/portal/server'
import type { EventDetail, FundEvent, Preview } from './events'

/**
 * BO-82's reads of `core` (`GET /v1/backoffice/fund-events`, `fund-events/{id}`, `audience`,
 * `preview`), apart from `events.ts`, whose words the client forms load too.
 */

/**
 * Every event of one side of the list, page after page (the house's, a few dozen); `null` when
 * `core` refuses the read, so that the page says so rather than show an empty list.
 */
export async function fundEvents(when: 'coming' | 'past'): Promise<FundEvent[] | null> {
  const items: FundEvent[] = []
  let cursor: string | null = null
  for (let i = 0; i < 20; i++) {
    const query: Record<string, string> = { when, limit: '100' }
    if (cursor) query.cursor = cursor
    const response = await callCore('backoffice/fund-events', { ...(await caller()), query })
    if (response.status >= 500) throw new Error(`core answered ${response.status}`)
    if (response.status !== 200) return null
    const body = (await response.json()) as { items: FundEvent[]; next: string | null }
    items.push(...body.items)
    cursor = body.next
    if (!cursor) break
  }
  return items
}

/** One event, or `null` when it does not exist or the session may not read it. */
export async function fundEvent(id: string): Promise<EventDetail | null> {
  const response = await callCore(`backoffice/fund-events/${encodeURIComponent(id)}`, {
    ...(await caller()),
  })
  if (response.status >= 500) throw new Error(`core answered ${response.status}`)
  return response.status === 200 ? ((await response.json()) as EventDetail) : null
}

/** « Qui verra cette échéance »: `null` when `core` refuses the read. */
export async function eventAudience(
  query: Record<string, string>,
): Promise<{ holders: number; advisers: number; firms: number } | null> {
  const response = await callCore('backoffice/fund-events/audience', {
    ...(await caller()),
    query,
  })
  return response.status === 200 ? await response.json() : null
}

/** BO-82 « Confirmer », its preview, with `core`'s status for the refusal. */
export async function eventPreview(id: string, query: Record<string, string>) {
  const response = await callCore(`backoffice/fund-events/${encodeURIComponent(id)}/preview`, {
    ...(await caller()),
    query,
  })
  const text = await response.text()
  let body: unknown = {}
  try {
    body = text ? JSON.parse(text) : {}
  } catch {
    body = {}
  }
  return { status: response.status, body: body as Preview & { error?: string } }
}
