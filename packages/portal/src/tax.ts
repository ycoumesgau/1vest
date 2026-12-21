/**
 * A fund whose units may carry a tax regime of favour (FCPR fiscal, FCPI, FIP): the client is
 * asked in their journey (INV-52), and the adviser's « Fiscalité » shows only there (the owner,
 * 15 December 2026). One rule for both portals.
 */
export const taxRegimeOf = (fund: { legalForm: string } | null | undefined) =>
  Boolean(fund && /fiscal|FCPI|FIP/i.test(fund.legalForm))
