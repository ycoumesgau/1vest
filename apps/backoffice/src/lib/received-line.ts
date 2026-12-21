/**
 * A piece received, once classed, as a line of the order's history (BO-21) and of the record's
 * (BO-31): « Document ajouté : Lettre du 10/11/2026 », detailed « Courrier reçu le 12/11/2026.
 * Motif : … » (D3 v136, answer 5), BO-31 with « Correspondance » in the detail. `core` writes
 * `document.received` on the order and on the current file (#385, ADR 2026-12-01-received-piece).
 */

import type { Say } from './formats'

export const RECEIVED = 'document.received'

type Line = {
  action: string
  source: string
  after: Record<string, unknown> | null
  reason: string | null
}

const text = (v: unknown) => (typeof v === 'string' && v ? v : null)

const realDay = (v: string | null) => {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null
  const at = new Date(`${v}T12:00:00.000Z`)
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === v ? v : null
}

/** Its words, or null for another line: the event, the detail, and the source's label. */
export function receivedWords(
  l: Line,
  say: Say,
  date: (at: string) => string,
  /**
   * A file's history (BO-31, BO-41) names the category in the detail (« Correspondance »): the
   * only one core writes the line for (ADR 2026-12-01-received-piece, « The line »).
   */
  withCategory = false,
): { event: string; detail: string; source: string } | null {
  // `core` writes the piece's channel, `email` or `post` (never `in_app`); another is not said.
  const channel = l.source === 'email' || l.source === 'post' ? l.source : null
  if (l.action !== RECEIVED || !channel) return null
  const title = text(l.after?.title)
  // A real day as core writes it (`2026-11-12`), else none: never a page that fails on one line
  // (`2026-13-45` would throw in the formatter, `2026-02-30` roll over), as core's `receivedOn`.
  const day = realDay(text(l.after?.receivedAt))
  const parts = [
    withCategory ? say('bo.event.document_received.category') : '',
    day
      ? say(`bo.event.document_received.${channel}`, { date: date(day) })
      : say(`bo.event.document_received.${channel}.noday`),
    l.reason ? say('bo.event.document_received.reason', { reason: l.reason }) : '',
  ]
  return {
    event: title
      ? say('bo.event.document_received', { title })
      : say('bo.event.document_received.untitled'),
    detail: parts.filter(Boolean).join(' '),
    source: say(`bo.source.backoffice_from_${channel}`),
  }
}

/**
 * BO-31 reads the lines of her files and of her orders: a piece's line is written on both, and
 * said once, the file's kept (the record is hers, the order one of her orders).
 */
export function oncePerPiece<T extends Line & { subject: { type: string } }>(lines: T[]): T[] {
  const onFile = new Set(
    lines
      .filter((l) => l.action === RECEIVED && l.subject.type === 'investor_file')
      .map((l) => text(l.after?.documentId))
      .filter(Boolean),
  )
  // The order's line gives way to the file's; without a file, it stays (one line per subject).
  return lines.filter(
    (l) =>
      l.action !== RECEIVED ||
      l.subject.type === 'investor_file' ||
      !onFile.has(text(l.after?.documentId)),
  )
}
