import type { HoldingsEngine } from '../domain/holdings/import'
import type { Translator } from '../domain/holdings/translation'
import { mistralHoldingsEngine } from '../reading/holdings'
import { mistralTranslator } from '../reading/translation'

/**
 * BO-63's engines (#437 step 2c, #533): the automatic reading of a report and the machine
 * translation of an activity, both Mistral on `core`'s key (`MISTRAL_API_KEY`); null without it,
 * and a test sets its own.
 */
let reader: HoldingsEngine | null | undefined
let translating: Translator | null | undefined

const keyOf = (env: Record<string, string | undefined>) => env.MISTRAL_API_KEY?.trim() || null

export function holdingsReader(
  env: Record<string, string | undefined> = process.env,
): HoldingsEngine | null {
  if (reader !== undefined) return reader
  const apiKey = keyOf(env)
  return apiKey ? mistralHoldingsEngine({ apiKey }) : null
}
/** For tests: the reading routes use; `null` for none, `undefined` for the environment's. */
export function useHoldingsReader(next: HoldingsEngine | null | undefined) {
  reader = next
}

export function translator(
  env: Record<string, string | undefined> = process.env,
): Translator | null {
  if (translating !== undefined) return translating
  const apiKey = keyOf(env)
  return apiKey ? mistralTranslator({ apiKey }) : null
}
/** For tests: the translator routes use; `null` for none, `undefined` for the environment's. */
export function useTranslator(next: Translator | null | undefined) {
  translating = next
}
