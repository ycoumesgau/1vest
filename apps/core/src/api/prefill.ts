import type { ClientFormEngine } from '../domain/clients/prefill'
import { mistralPaperEngine } from '../reading/mistral'

let engine: ClientFormEngine | null | undefined
/**
 * The engine that reads a client form to pre-fill a new client (PAR-23): the automatic reading's,
 * Mistral with the dictation's key (`2026-11-30-paper-form-from-the-adviser.md`). Without a key
 * the reading answers 503, and the document is removed all the same.
 */
export function clientFormEngine(
  env: Record<string, string | undefined> = process.env,
): ClientFormEngine | null {
  if (engine !== undefined) return engine
  const apiKey = env.MISTRAL_API_KEY?.trim()
  return apiKey ? mistralPaperEngine({ apiKey }) : null
}
/** For tests: the engine the route uses; `null` for none, `undefined` for the environment's. */
export function useClientFormEngine(next: ClientFormEngine | null | undefined) {
  engine = next
}
