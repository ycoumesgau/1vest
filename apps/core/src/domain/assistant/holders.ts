import type { Rights } from '../access/authorize'
import type { Database } from '../db/client'
import { type ClientLine, listClients } from '../reads/clients'
import { MAX_PAGE } from '../reads/index'

/**
 * The holders a tool may name: those the session reads, as `GET …/holders` lists them (the
 * whole firm's book the adviser reads, the house's for the staff, her own for an investor).
 * A holder outside this list is not found, whatever its name: the reads behind the tools
 * check every one again with `authorize`.
 */
export async function readableHolders(db: Database, rights: Rights): Promise<ClientLine[]> {
  const lines: ClientLine[] = []
  let cursor: string | null = null
  // The demonstration's books are a few dozen holders; a page past five is not read.
  for (let pages = 0; pages < 5; pages++) {
    const outcome = await listClients(db, rights, {
      limit: MAX_PAGE,
      cursor,
      scope: rights.audience === 'partner' ? 'firm' : undefined,
    })
    if (!outcome.ok) return lines
    lines.push(...outcome.value.items)
    cursor = outcome.value.next
    if (!cursor) break
  }
  return lines
}

/** Lowercase, accents and punctuation dropped: how a name typed by a person is compared. */
export const fold = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

export type Picked =
  | { ok: true; holders: ClientLine[] }
  | { ok: false; error: 'not_found' | 'which_holder'; choices?: string[] }

/**
 * The holder a tool is asked about: by id, or by a name or part of one that names a single
 * holder. Without one, every holder of an investor (her own and her company's), and a choice
 * to make for an adviser or the staff, who read many.
 */
export async function pickHolders(
  db: Database,
  rights: Rights,
  ref: string | undefined,
): Promise<Picked> {
  const all = await readableHolders(db, rights)
  if (!ref?.trim()) {
    if (rights.audience === 'investor') {
      return all.length > 0 ? { ok: true, holders: all } : { ok: false, error: 'not_found' }
    }
    return { ok: false, error: 'which_holder', choices: all.slice(0, 20).map((h) => h.name) }
  }
  const byId = all.find((h) => h.id === ref.trim())
  if (byId) return { ok: true, holders: [byId] }
  const q = fold(ref)
  const exact = all.filter((h) => fold(h.name) === q)
  if (exact.length === 1) return { ok: true, holders: exact }
  const words = q.split(' ').filter(Boolean)
  const partial = all.filter((h) => {
    const name = fold(h.name)
    return words.every((w) => name.includes(w))
  })
  if (partial.length === 1) return { ok: true, holders: partial }
  if (partial.length > 1) {
    return { ok: false, error: 'which_holder', choices: partial.slice(0, 20).map((h) => h.name) }
  }
  return { ok: false, error: 'not_found' }
}
