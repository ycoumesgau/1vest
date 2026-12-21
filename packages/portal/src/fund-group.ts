/**
 * Where a fund stands for the back office, in BO-60's groups and words (D3 v160, v208): an LP
 * example, open to subscription, closed, or its liquidation. BO-60 groups its list by it and
 * BO-11 « Recherche » writes its word under a fund's name, so both read this one rule.
 */
export const FUND_GROUPS = [
  'open',
  'closed',
  'pre_liquidation',
  'liquidation',
  'liquidated',
  'institutional',
] as const
export type FundGroup = (typeof FUND_GROUPS)[number]

export function fundGroupOf(f: {
  institutional?: boolean
  status: string
  subscribing?: boolean
}): FundGroup {
  if (f.institutional) return 'institutional'
  if (f.status === 'open') return f.subscribing ? 'open' : 'closed'
  if (f.status === 'pre_liquidation' || f.status === 'liquidation' || f.status === 'liquidated')
    return f.status
  return 'closed'
}
