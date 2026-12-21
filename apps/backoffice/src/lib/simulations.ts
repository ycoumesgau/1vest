/**
 * BO-80 « Simuler un virement », « Simuler un prélèvement », « Simuler l'envoi »: the payment
 * simulations write what `payment.record` (and, for a send, `fund_event.manage`) allow, rights
 * the middle office alone holds (`core: access/policy.ts`). Another role is not shown them,
 * rather than sent to a 403 after the click (#897).
 */
export const mayRecord = (staffRoles: readonly string[] | undefined): boolean =>
  staffRoles?.includes('middle_office') ?? false

/** What the operations page shows of the simulations for this session and this `?simuler=`. */
export function simulationsShown(
  staffRoles: readonly string[] | undefined,
  simulate: string | undefined,
): { buttons: boolean; transfer: boolean; debit: boolean; sends: boolean } {
  const records = mayRecord(staffRoles)
  return {
    buttons: records,
    transfer: records && simulate === 'virement',
    debit: records && simulate === 'prelevement',
    sends: records,
  }
}
