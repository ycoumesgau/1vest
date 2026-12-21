import fixtures from './fixtures.generated.json' with { type: 'json' }

/**
 * Stub tools, until lot 4 (#144) fixes the real ones: the names of foundations 11.2, the
 * smallest arguments (provisional), backed by fixtures copied from the seed by
 * `scripts/copy-fixtures.mjs`. They serve the stub brain only; with the `core` brain, the tools
 * run in `core`, under the user's rights.
 */
export type FundFacts = (typeof fixtures.funds)[number]
export type Holding = (typeof fixtures.holdings)[number] & { fundName: string; shortName: string }

const byCode = new Map(fixtures.funds.map((fund) => [fund.code, fund]))

export const stubTools = {
  /** The day the seed's fund facts were read: the source an answer cites. */
  observedOn: fixtures.observedOn,
  /** `list_funds`: the funds, optionally only those open for subscription. */
  list_funds(args: { open?: boolean } = {}): FundFacts[] {
    return fixtures.funds.filter((fund) => !args.open || fund.openForSubscription)
  },
  /** `get_portfolio`: the holdings of the signed-in investor (client 1 of the seed). */
  get_portfolio(): Holding[] {
    return fixtures.holdings.map((holding) => {
      const fund = byCode.get(holding.fund)
      if (!fund) throw new Error(`No fund ${holding.fund} in the fixtures`)
      return { ...holding, fundName: fund.name, shortName: fund.shortName }
    })
  },
} as const
