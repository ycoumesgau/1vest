import { callCore, caller } from '@1vest/portal/server'
import type { HolderChoice, LibraryFilters, LibraryLine } from './library'

/**
 * BO-70's reads of `core` (`GET /v1/backoffice/documents/library`, `library/holders`), apart from
 * `core.ts`, which every screen appends to.
 */

/** The library with the list's filters; `null` when `core` refuses or does not serve it. */
export async function libraryLines(f: LibraryFilters): Promise<LibraryLine[] | null> {
  const query: Record<string, string> = {}
  if (f.classe) query.class = f.classe
  if (f.categorie) query.category = f.categorie
  if (f.fonds) query.fundId = f.fonds
  if (f.porteur) query.holder = f.porteur
  if (f.publie) query.published = f.publie
  if (f.etat) query.state = f.etat === 'retires' ? 'withdrawn' : 'all'
  const response = await callCore('backoffice/documents/library', { ...(await caller()), query })
  if (response.status >= 500) throw new Error(`core answered ${response.status}`)
  if (response.status !== 200) return null
  return ((await response.json()) as { lines: LibraryLine[] }).lines
}

/** Every holder « Porteur » offers, with their subscriptions; `[]` when `core` refuses. */
export async function libraryHolders(): Promise<HolderChoice[]> {
  const response = await callCore('backoffice/documents/library/holders', { ...(await caller()) })
  return response.status === 200 ? ((await response.json()) as HolderChoice[]) : []
}
