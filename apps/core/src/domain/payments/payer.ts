import { eq } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type { Tx } from '../write'

/**
 * The tolerance on the payer's name (BO-94, « Paiements »), a house parameter: `same_words` (the
 * default, the owner's choice of 29 November 2026, « Les mêmes mots, dans tout ordre ») when the
 * same words, whatever their case, accents, punctuation and order, name the holder, so that
 * « VASSEUR Camille » pays as Camille Vasseur; `exact` when only the name as the file writes it
 * does. Any other name is another payer, for compliance (BO-80).
 */
export const PAYER_NAME_PARAMETER = 'payments.payer_name_tolerance'
export const PAYER_TOLERANCES = ['same_words', 'exact'] as const
export type PayerTolerance = (typeof PAYER_TOLERANCES)[number]

export async function payerTolerance(tx: Tx | Database): Promise<PayerTolerance> {
  const [row] = await tx
    .select({ value: t.parameter.value })
    .from(t.parameter)
    .where(eq(t.parameter.key, PAYER_NAME_PARAMETER))
  return row?.value === 'exact' ? 'exact' : 'same_words'
}

export function samePayer(a: string, b: string, tolerance: PayerTolerance): boolean {
  if (tolerance === 'exact') return a.trim() === b.trim()
  const words = (s: string) =>
    s
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter(Boolean)
      .sort()
      .join(' ')
  return words(a) === words(b)
}
