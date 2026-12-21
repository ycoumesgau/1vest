/**
 * The longest review period of each vigilance level, in years: the EU AML Regulation's longest
 * gaps between two updates of a client's file (Regulation (EU) 2024/1624, art. 26(2): one year
 * for a higher-risk client, five for the others; foundations 8.4). The back office says the same
 * before it sends (`apps/backoffice/src/lib/compliance-params.ts`), and
 * `tests/structure/review-years.test.ts` holds the two equal.
 */
export const REVIEW_YEARS_MAX = { enhanced: 1, standard: 5, simplified: 5 } as const
