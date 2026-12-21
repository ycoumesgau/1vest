/**
 * INV-66's section in BO-41's history (D3 v227 `BO-41-piece-section-revue-etats` 4, #1192):
 * « Section … repassée à revoir », automatic, on the day of its reason, with the reason and the
 * pieces withdrawn from review; « Section … renvoyée par le client », with the pieces back.
 */

import type { Say } from './formats'

export const FUNDS_WITHDRAWN = 'entity_file.funds_section_withdrawn'
export const FUNDS_RETURNED = 'entity_file.funds_section_returned'

type Line = { action: string; occurredAt: string; after: Record<string, unknown> | null }

const text = (v: unknown) => (typeof v === 'string' && v ? v : null)

/** When it happened: the withdrawn section's day is its reason's, not its noting's. */
export function lineAt(l: Line): string {
  const since = l.action === FUNDS_WITHDRAWN ? text(l.after?.since) : null
  return since && !Number.isNaN(Date.parse(since)) ? since : l.occurredAt
}

/** Whether no one wrote the line (« automatique »). */
export const automatic = (l: Line) => l.action === FUNDS_WITHDRAWN

/** The line's detail, or null for another line. */
export function fundsSectionDetail(l: Line, say: Say): string | null {
  const n = typeof l.after?.items === 'number' ? l.after.items : null
  if (n === null || n < 1) return null
  const count = n === 1 ? 'one' : 'many'
  if (l.action === FUNDS_RETURNED) return say(`bo.event.funds_section.returned.${count}`, { n })
  if (l.action !== FUNDS_WITHDRAWN) return null
  const kind = l.after?.kind
  const payer = text(l.after?.payer)
  if ((kind !== 'left' && kind !== 'unvalidated') || !payer) return null
  return say(`bo.event.funds_section.${kind}.${count}`, {
    n,
    payer,
    entity: text(l.after?.entity) ?? '',
  })
}
