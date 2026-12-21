import type { Locale, MessageKey } from '@1vest/i18n'
import type { RequirementState } from '@1vest/ui'
import type { Request } from './core'
import { clock, day, say, sayMaybe } from './format'

type Ended = Pick<Request, 'status' | 'answeredAt' | 'closedAt' | 'cause' | 'movedTo'>

/**
 * The closing line of a request in the adviser's follow-up. Answered: when the answer went. Closed
 * by the paper form (its signature recorded, or the filing voided) or by the order moving: the
 * back office's own sentence (D3 v121 BO-21-papier-demande-close and BO-21-demande-ordre-change,
 * « Julien Abadie la voit close dans son espace, avec la même phrase »), the order's new status
 * by the adviser's label. Open, cancelled otherwise, or moved to a status `core` cannot tell: no
 * line.
 */
export function closingLine(r: Ended, locale: Locale): string | undefined {
  if (r.status === 'open') return undefined
  if (r.status === 'answered' || r.cause === 'answered') {
    const at = r.answeredAt ?? r.closedAt
    return at ? say('partner.track.thread.closed', locale, { date: day(at, locale) }) : undefined
  }
  if (!r.closedAt) return undefined
  const when = { date: day(r.closedAt, locale), time: clock(r.closedAt, locale) }
  switch (r.cause) {
    case 'signature_recorded':
    case 'filing_voided':
    case 'file_rejected':
      return say(`partner.track.thread.closed.${r.cause}` as MessageKey, locale, when)
    case 'order_moved': {
      const status = r.movedTo ? sayMaybe(`status.partner.${r.movedTo}`, locale) : null
      return status
        ? say('partner.track.thread.closed.order_moved', locale, { ...when, status })
        : undefined
    }
    default:
      return undefined
  }
}

/** A request's line in « Demandes »: still to provide, answered, or no longer asked. */
const REQUEST_STATE: Record<string, RequirementState> = {
  open: 'todo',
  answered: 'received',
  closed: 'accepted',
  // Closed by the paper form or the order (D3 v121): it waits for nothing, « Non requis ».
  cancelled: 'waived',
}

/** What PAR-33 shows of one request: its state in the list, and its thread's closing line. */
export function requestView(r: Ended, locale: Locale) {
  return { state: REQUEST_STATE[r.status] ?? 'todo', closed: closingLine(r, locale) }
}
