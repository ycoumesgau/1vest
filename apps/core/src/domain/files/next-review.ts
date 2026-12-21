import { eq } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type { Tx } from '../write'

/** The years between two reviews, by vigilance level (`compliance.review_period_years`). */
export async function reviewPeriods(
  tx: Tx | Pick<Database, 'select'>,
): Promise<{ enhanced: number; standard: number; simplified: number }> {
  const [row] = await tx
    .select({ value: t.parameter.value })
    .from(t.parameter)
    .where(eq(t.parameter.key, 'compliance.review_period_years'))
  const periods = (row?.value ?? {}) as Record<string, number>
  return {
    enhanced: periods.enhanced ?? 3,
    standard: periods.standard ?? 3,
    simplified: periods.simplified ?? 3,
  }
}

/**
 * The next review date of a file approved at `now`: the review period of its vigilance level
 * (foundations 8.4; `compliance.review_period_years`, BO-94), three years by default.
 */
export async function nextReview(
  tx: Tx | Pick<Database, 'select'>,
  file: { vigilanceLevel: string | null },
  now: Date,
): Promise<string> {
  const periods = await reviewPeriods(tx)
  const years = periods[(file.vigilanceLevel ?? 'standard') as keyof typeof periods] ?? 3
  const next = new Date(now)
  next.setUTCFullYear(next.getUTCFullYear() + years)
  return next.toISOString().slice(0, 10)
}
