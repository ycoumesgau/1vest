/**
 * BO-41, who may take the decision now (#897, D3 v205 `BO-41-regard-etats`): `self` for the
 * compliance person who took the first decision, whose second look is another's (the form
 * closed, with its reason); `staff` for who is not of compliance (one sentence atop the box);
 * `open` otherwise. `core` refuses the same (`approveFile`, forbidden).
 */
export function decisionFor(
  file: { status: string; approvedBy: string | null },
  me: { id: string | null | undefined; roles: readonly string[] | undefined },
): 'open' | 'self' | 'staff' | null {
  if (!['in_review', 'info_requested'].includes(file.status)) return null
  if (!me.roles?.includes('compliance')) return 'staff'
  return file.approvedBy !== null && file.approvedBy === me.id ? 'self' : 'open'
}
