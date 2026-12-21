/**
 * The situations INV-51 lists (D1 `BrancheAssistee`), in D1's order; `alone` is the path she
 * follows. Apart from the client component, which a server page cannot read values from.
 */
export const BRANCH_CASES = [
  'alone',
  'joint',
  'minor',
  'protected_adult',
  'dismemberment',
  'company',
  'administered',
] as const
export type BranchCase = (typeof BRANCH_CASES)[number]
