import type { Request, Subscription, TimelineLine } from './core'
import { changeAsked } from './lines'

/**
 * Whether PAR-32 may write. A partner cannot remove a document it filed, and `core` lets an adviser
 * file one on any order of the firm, so the report is filed only while the order offers `attest`
 * (not cancelled, not sent back meanwhile).
 */
export const mayAttest = (order: Pick<Subscription, 'actions'> | null) =>
  Boolean(order?.actions.includes('attest'))

/**
 * Whether PAR-32 may attest now: `attest` offered, and no change the client asked left unanswered
 * (D2 v116, PAR-32 state 5), the page having been drawn before it (another tab). A timeline that
 * could not be read (`null`) refuses at `awaiting_adviser`: the lock never fails open.
 */
export const mayAttestNow = (
  order: Pick<Subscription, 'actions' | 'status'> | null,
  lines: TimelineLine[] | null,
) =>
  mayAttest(order) &&
  !(order?.status === 'awaiting_adviser' && (lines === null || changeAsked(order.status, lines)))

/**
 * Whether PAR-34 may write: a request of this order, made to the client and still open. The piece
 * is filed before the answer, so nothing is filed for a request answered or closed meanwhile.
 */
export const mayAnswerForClient = (
  request: Pick<Request, 'status' | 'subscriptionId' | 'addresseeRole'> | null,
  orderId: string,
) =>
  request?.status === 'open' &&
  request.subscriptionId === orderId &&
  request.addresseeRole === 'investor'
