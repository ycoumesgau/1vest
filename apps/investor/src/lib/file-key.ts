/** One id of a path, as `lib/core.ts` checks it (this module is also a client component's). */
const ID = /^[A-Za-z0-9_-]+$/

/** `lib/core.ts`'s `at`: an id that is not one segment makes the path unsafe (`!`). */
function at(parts: TemplateStringsArray | readonly string[], ...ids: string[]): string {
  return parts.reduce((path, part, i) => {
    const id = ids[i - 1]
    return path + (i > 0 ? (ID.test(id ?? '') ? id : '!') : '') + part
  }, '')
}

/**
 * Which entity file a dossier page works on (#1176): the one an institutional order reaches
 * (`/engagement/{id}/dossier`, the order's id as it is) or an entity's own, opened from INV-71
 * « Entités » outside any order (`/entites/{holderId}/dossier`, the holder's id behind
 * `entity_`). One string, so the pages and their server actions pass it as they passed the
 * order's id. It only chooses the path: `core` decides, per request, what the caller may read or
 * write on it.
 */
export type FileKey = string

const ENTITY = 'entity_'

/** The key of an entity's own file. */
export const entityKey = (holderId: string): FileKey => `${ENTITY}${holderId}`

/** The holder's id when the key is an entity's, else null. */
export function holderOf(key: FileKey): string | null {
  if (!key.startsWith(ENTITY)) return null
  const holderId = key.slice(ENTITY.length)
  return ID.test(holderId) ? holderId : null
}

/**
 * A path of `core`'s entity file, from the key and the rest of the path
 * (`` fileAt(key)`/people/${personId}/card` ``): an id that is not one segment makes the path
 * unsafe, so the call answers 404 without reaching `core`.
 */
export const fileAt =
  (key: FileKey) =>
  (parts: TemplateStringsArray, ...ids: string[]): string => {
    const holderId = holderOf(key)
    const base = key.startsWith(ENTITY)
      ? at`holders/${holderId ?? '!'}/entity-file`
      : at`subscriptions/${key}/entity-file`
    return base + at(parts, ...ids)
  }

/** The dossier's address in the portal, INV-61's page; its sections are below it. */
export function dossierPath(key: FileKey): string {
  const holderId = holderOf(key)
  if (key.startsWith(ENTITY)) return `/entites/${holderId ?? '!'}/dossier`
  return `/engagement/${ID.test(key) ? key : '!'}/dossier`
}
