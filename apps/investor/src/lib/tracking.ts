import type { Subscription, TimelineLine } from './core'
import { cancellerOf, changeAskedOf } from './steps'

/** The statuses in which the client goes through the journey (`order.ts`, `IN_JOURNEY`). */
const IN_JOURNEY = ['awaiting_investor', 'awaiting_signature']

/** A direct order not finished: her draft too, which only she reads (`order.ts`). */
const TO_RESUME = ['draft', ...IN_JOURNEY]

/** Who cancelled an order before its signature, when it was not the client (D1 v178). */
export type CancelledBy = 'adviser' | 'onevest'

/**
 * What the tracking of an order shows before its banner and its cards (INV-34), one state each:
 * - a change was asked (D1 v171 `SuiviModification`);
 * - an advised order to read and sign, `awaiting_investor` or `awaiting_signature`, one screen
 *   for the client (v176 `SuiviASigner`, v178);
 * - an advised order the adviser checks, with no change asked (v178 `SuiviConseiller`);
 * - a direct order not finished yet (v178 `SuiviDirect`), or a draft she started, advised too
 *   (v236 `SuiviBrouillon`);
 * - cancelled before the signature, by the client (v174 `SuiviAnnulee`) or by someone else, the
 *   adviser or our team (v178 `SuiviAnnuleeConseiller`), with the reason `core` keeps.
 * The cancel card shows in every state before the signature, where `core` opens it.
 */
export function trackingOf(
  sub: Pick<
    Subscription,
    'channel' | 'status' | 'signedAt' | 'actions' | 'rejectionReasonShared' | 'adviserUserId'
  >,
  timeline: TimelineLine[],
  me: string | null | undefined,
) {
  const changeAsked = changeAskedOf(sub as Subscription, timeline)
  const advised = sub.channel === 'advised'
  const ready = advised && IN_JOURNEY.includes(sub.status)
  const checking = advised && sub.status === 'awaiting_adviser' && !changeAsked
  // Her own draft, direct or advised (D1 v236 `SuiviBrouillon`, built on `SuiviDirect`).
  const resume =
    (sub.channel === 'direct' && TO_RESUME.includes(sub.status)) || sub.status === 'draft'
  // The line that cancelled it; a withdrawal after the signature is not drawn.
  const cancelLine =
    sub.status === 'cancelled' && !sub.signedAt
      ? [...timeline].reverse().find((l) => l.action === 'subscription.cancelled')
      : undefined
  // One rule with the steps and the list (`cancellerOf`): unknown, nothing is said of who.
  const who = cancellerOf(cancelLine, sub, me)
  const cancelledByYou = cancelLine && who === 'you' ? cancelLine : null
  const cancelledByOther =
    cancelLine && (who === 'adviser' || who === 'onevest') ? cancelLine : null
  const cancelledBy: CancelledBy | null = who === 'adviser' || who === 'onevest' ? who : null
  return {
    changeAsked,
    ready,
    checking,
    resume,
    // Offered only where `core` opens it, before the signature (D1 v178).
    canCancel:
      Boolean(changeAsked || ready || checking || resume) && sub.actions.includes('cancel'),
    cancelledByYou,
    cancelledByOther,
    cancelledBy,
    // `core` keeps it on the order, as shared with the client (`rejectionReasonShared`).
    cancelReason: cancelLine ? (sub.rejectionReasonShared ?? cancelLine.reason) : null,
  }
}
