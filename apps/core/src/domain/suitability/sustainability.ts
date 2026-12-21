import type * as t from '../db/schema'
import {
  type Answers,
  type Commitments,
  NOTHING_PUBLISHED,
  preferencesOf,
  sustainabilityGaps,
} from './appropriateness'

/**
 * What a fund commits to on sustainability, read from its published pre-contractual information
 * (#35, rule 6). The project does not read those documents yet: every fund publishes nothing
 * here, so a criterion chosen is « Ne correspond pas », and no value is invented.
 */
export const commitmentsOf = (_fundId: string): Commitments => NOTHING_PUBLISHED

/**
 * The sustainability of a result (#35): her preferences (null for « Non », or a test from before
 * the question), the criteria the fund does not meet, and when she adapted her preferences for
 * this order.
 */
export function sustainabilityOf(row: typeof t.suitability.$inferSelect, fundId: string) {
  const answers = (row.answers ?? {}) as Answers
  if (answers.S1 === undefined) return null
  const commitments = commitmentsOf(fundId)
  return {
    preferences: preferencesOf(answers),
    gaps: sustainabilityGaps(answers, commitments),
    commitments,
    adaptedAt: row.sustainabilityAdaptedAt,
  }
}
