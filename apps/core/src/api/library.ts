import type { LibraryEngine } from '../domain/documents/library'
import { mistralLibraryEngine } from '../reading/library'

let engine: LibraryEngine | null | undefined
/**
 * The engine that reads a document dropped in the library (BO-70, BO-71): the automatic
 * reading's, Mistral with the dictation's key. Without a key the reading answers 503; the person
 * fills the fields (D3 v160 state 3).
 */
export function libraryEngine(
  env: Record<string, string | undefined> = process.env,
): LibraryEngine | null {
  if (engine !== undefined) return engine
  const apiKey = env.MISTRAL_API_KEY?.trim()
  return apiKey ? mistralLibraryEngine({ apiKey }) : null
}
/** For tests: the engine the routes use; `null` for none, `undefined` for the environment's. */
export function useLibraryEngine(next: LibraryEngine | null | undefined) {
  engine = next
}
