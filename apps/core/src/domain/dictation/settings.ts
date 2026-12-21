import { inArray } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'

/**
 * The dictation's house parameters (investor PRD, section 7; BO-94): « Dictée proposée » and
 * the longest dictation. Without its row, the dictation is not offered (off by default); the
 * seed turns it on, since the product owner's key is of an organisation where zero data
 * retention is active, with no training (29 November 2026), and the route uses a model and an
 * endpoint Mistral's retention page does not exclude (dictation ADR, with what stays to read).
 * It is offered only while `core` holds the key too.
 */
export const DICTATION_OFFERED_PARAMETER = 'dictation.offered'
export const DICTATION_LONGEST_PARAMETER = 'dictation.longest_seconds'
/** Two minutes (investor PRD, section 7). */
export const DICTATION_LONGEST_DEFAULT = 120
/** At most ten minutes: a longer dictation is a recording, not a phrase to write. */
export const DICTATION_LONGEST_MAX = 600

export const validLongest = (v: unknown): v is number =>
  Number.isInteger(v) && (v as number) >= 10 && (v as number) <= DICTATION_LONGEST_MAX

export type DictationSettings = { offered: boolean; longestSeconds: number }

export async function dictationSettings(
  db: Database,
  env: Record<string, string | undefined> = process.env,
): Promise<DictationSettings> {
  const rows = await db
    .select({ key: t.parameter.key, value: t.parameter.value })
    .from(t.parameter)
    .where(inArray(t.parameter.key, [DICTATION_OFFERED_PARAMETER, DICTATION_LONGEST_PARAMETER]))
  const value = (key: string) => rows.find((r) => r.key === key)?.value
  const longest = value(DICTATION_LONGEST_PARAMETER)
  return {
    offered: value(DICTATION_OFFERED_PARAMETER) === true && Boolean(env.MISTRAL_API_KEY?.trim()),
    longestSeconds: validLongest(longest) ? longest : DICTATION_LONGEST_DEFAULT,
  }
}
