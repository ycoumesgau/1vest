import type { ApiDescription } from '../../../../../lib/core'

const PREFIX = '/v1/{audience}'

/** A path as the page writes it (D3 v152): without `/v1/{audience}`, else in full (`/v1/health`). */
export function shownPath(path: string): string {
  return path.startsWith(`${PREFIX}/`) ? path.slice(PREFIX.length) : path
}

/**
 * The families and routes the filters leave: one family, or all; a word of the address, matched
 * without case in the path as written (`payments` finds `/subscriptions/{id}/payments`).
 */
export function filterRoutes(api: ApiDescription, family: string, word: string) {
  const needle = word.trim().toLowerCase()
  return api.families
    .filter((f) => !family || f.key === family)
    .map((f) => ({
      ...f,
      routes: needle ? f.routes.filter((r) => r.path.toLowerCase().includes(needle)) : f.routes,
    }))
    .filter((f) => f.routes.length > 0)
}

/** « Exemple de réponse »: this documentation's answer, cut to its first two routes. */
export function apiExample(api: ApiDescription): string {
  const first = api.families[0]
  const cut = {
    version: api.version,
    total: api.total,
    generatedAt: api.generatedAt,
    families: first ? [{ key: first.key, routes: first.routes.slice(0, 2) }] : [],
  }
  return JSON.stringify(cut, null, 2)
}
