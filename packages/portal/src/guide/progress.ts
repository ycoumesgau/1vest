import type { CatalogueJourney } from './api'

/** « Le fil rouge complet »: J1 played from each of its entries. */
const THREAD = 'J1'

export type Collection = { id: 'spaces' | 'professions' | 'thread'; done: number; of: number }

/**
 * DL-12's progress book from the offered catalogue: the journeys finished, and three collections,
 * each counted on what was finished (« Terminé »), never on a start. A journey played again still
 * counts, and what a browser finished is kept by a reset (PRD 4.4). Every count is computed from
 * the journeys offered (PRD 3 [D]).
 */
export function progressOf(catalogue: readonly CatalogueJourney[]) {
  const done = catalogue.filter((j) => j.ended)
  const of = (
    pick: (j: CatalogueJourney) => readonly string[],
    from: readonly CatalogueJourney[],
  ) => new Set(from.flatMap(pick)).size
  const collections: Collection[] = [
    { id: 'spaces', done: of((j) => j.spaces, done), of: of((j) => j.spaces, catalogue) },
    {
      id: 'professions',
      done: of((j) => j.professions, done),
      of: of((j) => j.professions, catalogue),
    },
  ]
  const thread = catalogue.find((j) => j.id === THREAD)
  if (thread)
    collections.push({
      id: 'thread',
      done: thread.endedEntries.length,
      of: thread.entries.length,
    })
  return { done: done.length, total: catalogue.length, collections }
}
