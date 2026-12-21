import type { DocumentRow } from './core'

/**
 * The documents compliance may choose to accept another payer (BO-80, #897): a personal document
 * of the holder's file that is published. A piece the back office filed but holds is refused by
 * `core` (`documentId: unknown`), so it is not offered.
 */
export function payerEvidence(documents: readonly DocumentRow[]): DocumentRow[] {
  return documents.filter((d) => d.class === 'personal' && d.publishedAt !== null)
}

/**
 * Whether a payment's decision waits for its order (#897): `core` accepts, refuses or sends back
 * a transfer only on an approved order, so on one taken back the buttons are inactive, with why.
 */
export function decisionHeld(status: string): boolean {
  return status !== 'approved'
}
