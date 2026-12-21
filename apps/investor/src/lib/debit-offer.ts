import { holderRole, type Subscription } from './core'

/** Where « Ajouter un compte bancaire » leads: the bank card of the file (D1 `DossierCompte`). */
export const BANK_CARD = '/profil/dossier#c-bank'

/** Why « Régler par prélèvement » waits, as `core` serves it: in review since a day, reviewed with
 * the file's update, or no account. */
export type DebitOff = { kind: 'review'; since: string } | { kind: 'update' } | { kind: 'none' }

/**
 * The change of method INV-57 offers (D1 `Reglement`, suite v10 `ReglementPrelevementEtats`,
 * #897), read from what `core` serves on the order: to the transfer from a debit, to the debit
 * where `core` offers it, and where it would but the account waits (`debitWaits`, the refusals
 * of `payByDebit`), the debit in place, inactive, with why (`off`), before any code is asked.
 * Nothing for whom does not sign for the holder: `core` refuses them both changes.
 */
export function settlementSwitch(input: {
  role: string | null
  expected: boolean
  debit: boolean
  partial: boolean
  total: number
  method: Subscription['paymentMethod']
}): { to: 'transfer' | 'direct_debit' | null; off: DebitOff | null } {
  const none = { to: null, off: null }
  const { role, expected, debit, partial, total, method } = input
  if (role !== 'signatory' || !expected) return none
  if (debit) return { to: 'transfer', off: null }
  if (partial || total > method.threshold) return none
  if (method.directDebitOffered) return { to: 'direct_debit', off: null }
  const waits = method.debitWaits
  if (!waits) return none
  return {
    to: 'direct_debit',
    off:
      waits.reason === 'account_in_review'
        ? { kind: 'review', since: waits.since }
        : waits.reason === 'account_with_update'
          ? { kind: 'update' }
          : { kind: 'none' },
  }
}

/** `settlementSwitch` for the session, its role on the holder read from `core` (#897). */
export async function settlementSwitchFor(
  input: Omit<Parameters<typeof settlementSwitch>[0], 'role'>,
) {
  return settlementSwitch({ ...input, role: await holderRole() })
}
