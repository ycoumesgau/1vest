import type { SiteReader } from '../domain/firm/site'
import { firstChoice, liveSiteReader, mistralChooser } from '../reading/site'

/**
 * PAR-61 « Relire le site »: the live reading of a typed address (`reading/site.ts`), Mistral
 * choosing among what the page offers on `core`'s key (`MISTRAL_API_KEY`), the page's own order
 * without it; a test sets its own.
 */
let reader: SiteReader | null | undefined

export function siteReader(env: Record<string, string | undefined> = process.env): SiteReader {
  if (reader) return reader
  const apiKey = env.MISTRAL_API_KEY?.trim()
  return liveSiteReader(apiKey ? mistralChooser({ apiKey }) : firstChoice)
}
/** For tests: the reader the route uses; `undefined` for the environment's. */
export function useSiteReader(next: SiteReader | undefined) {
  reader = next
}
