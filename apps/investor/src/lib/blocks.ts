import type { Block } from './core'

/** The kinds of a file's blocks the INV-50 card draws (D1 `InfosAJour`). */
const DRAWN = ['identity', 'contact', 'wealth_and_source_of_funds', 'tax_residence', 'bank_details']

/**
 * A block the client sees on the card, so may confirm: « Tout est exact » never attests what the
 * screen did not show (a PEP status, a US person flag kept in another block). Bank details show
 * only with their IBAN.
 */
export const drawn = (b: Pick<Block, 'kind' | 'data'>) =>
  DRAWN.includes(b.kind) && (b.kind !== 'bank_details' || Boolean(b.data.iban))

/** A block entered for the client, drawn, and not confirmed by them yet. */
export const toConfirm = (b: Pick<Block, 'kind' | 'data' | 'confirmedByHolderAt' | 'source'>) =>
  drawn(b) && !b.confirmedByHolderAt && b.source !== 'holder'

/**
 * An account the back office entered on her approved file (D3 v133 BO-21-saisir-banque): she
 * confirms it with a code in her space, never with « Tout est exact » (`core` answers 400
 * `code: required`). `core` says which, an update opened since or not.
 */
export const awaitsCode = (b: Pick<Block, 'awaitsCode'>) => b.awaitsCode === true

/**
 * What « Tout est exact » of INV-50 confirms: a block to confirm, but an account awaiting her own
 * code (D1 v233 `InfosAJourCompteSaisi`: the order goes on, the account waits).
 */
export const confirmedByAllCorrect = (
  b: Pick<Block, 'kind' | 'data' | 'confirmedByHolderAt' | 'source' | 'awaitsCode'>,
) => toConfirm(b) && !awaitsCode(b)
