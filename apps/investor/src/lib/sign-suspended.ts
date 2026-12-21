import { holderRole, type InvestorFile } from './core'

/**
 * Whether a restricted file suspends the signature (D1 suite v10 `SignatureRestreinte`, #897),
 * as `core` refuses it (`file_restricted`), and by when the update was expected. `core`
 * restricts a file only from an update due, and sending the update takes it out of `restricted`:
 * a restricted file always has its update to make (the drawn « revue par la conformité » state
 * has no counterpart in `core`). Null when the file is not restricted.
 */
export function signSuspended(
  file: Pick<InvestorFile, 'status' | 'update'> | null | undefined,
  /** Whether the caller sends the update herself: `core` takes it from the holder in person. */
  updates: boolean,
): { dueBy: string | null; updates: boolean } | null {
  if (file?.status !== 'restricted') return null
  // The day the update was asked by, never the day it opened: no date rather than a false one.
  return { dueBy: file.update?.answerBy ?? null, updates }
}

/**
 * Whether the session sends the file's update itself: `core` takes it from the holder in person
 * alone (`holderOnly`), so neither a preparer, a viewer nor a signatory of an entity is offered
 * « Faire la mise à jour » (#897).
 */
export function updatesHerself(
  holder: { type: string } | null | undefined,
  role: string | null,
): boolean {
  return role === 'signatory' && holder?.type === 'person'
}

/**
 * On the tracking (D1 suite v10, SuiviASigner, #897): an order to sign, or one her adviser
 * prepared for her to read and sign, offers neither « Signer » nor « Relire et signer » while the
 * file is restricted, but the sentence. A direct order still to complete keeps « Reprendre » : the
 * step before the signature stays open, as `core` refuses only the signature.
 */
export function heldOnTracking(
  held: ReturnType<typeof signSuspended>,
  status: string,
  ready: boolean,
): ReturnType<typeof signSuspended> {
  return status === 'awaiting_signature' || (ready && status === 'awaiting_investor') ? held : null
}

/** `signSuspended` for the session: whether it sends the update itself, from its role (#897). */
export async function signSuspendedFor(
  file: Pick<InvestorFile, 'status' | 'update'> | null | undefined,
  holder: { type: string } | null | undefined,
) {
  return signSuspended(file, updatesHerself(holder, await holderRole()))
}
