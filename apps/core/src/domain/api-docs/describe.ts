import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

/**
 * BO-93 « Documentation de l'API » (D3 v152 `BO-93-api`; PRD 30 BO-93, foundations « API
 * documentation »): the domain API described from its own route files, read only. Each route is
 * its path under `/v1`, its methods, and the comment above each handler, in English as the code
 * writes it (the project's documentation language; owner, 25 November 2026). Nothing is
 * maintained by hand: a route added to `src/app/v1` appears at the next deployment.
 */

export type ApiMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
export type ApiRoute = { method: ApiMethod; path: string; what: string | null }
export type ApiFamily = { key: string; routes: ApiRoute[] }
export type ApiDescription = { version: 'v1'; total: number; families: ApiFamily[] }

const METHODS: readonly ApiMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']

/**
 * The families of the page, by the first segment of a path (after `/v1/{audience}`, or after
 * `/v1`): the frame's twelve, and those the API grew since. A segment none names is « other ».
 */
const FAMILIES: Record<string, readonly string[]> = {
  subscriptions: ['subscriptions', 'requirements', 'counts'],
  payments: ['payments', 'centralisations'],
  files: [
    'files',
    'file-reviews',
    'file-choices',
    'blocks',
    'updates-due',
    'spot-check-requests',
    'addresses',
  ],
  holders: [
    'holders',
    'holdings',
    'clients',
    'client-groups',
    'households',
    'grants',
    'firms',
    'firm',
  ],
  funds: [
    'funds',
    'share-classes',
    'navs',
    'fund-events',
    'assemblies',
    'redemption-runs',
    'calendar',
    'calendar-feed',
  ],
  remuneration: ['attributions', 'retro-runs', 'retro-statements', 'agreement-model'],
  documents: ['documents', 'meeting-packs', 'capture-links', 'capture'],
  requests: [
    'requests',
    'contact-requests',
    'adviser-requests',
    'consultations',
    'redemption-requests',
    'refusal-texts',
  ],
  invitations: ['invitations', 'lp-invitations'],
  screening: ['screening', 'screening-hits', 'screening-runs', 'screening-subjects', 'register'],
  work: ['tasks', 'notifications', 'dashboard', 'steering', 'schedule', 'search', 'audit'],
  outbox: ['outbox'],
  assistant: ['assistant', 'dictation', 'glossary'],
  settings: [
    'parameters',
    'demo',
    'staff',
    'staff-accounts',
    'integrations',
    'api-description',
    'me',
    'app-card',
  ],
  access: ['auth', 'health', 'app-version', 'app-links', 'texts', 'machine'],
}
const FAMILY_OF = new Map(
  Object.entries(FAMILIES).flatMap(([key, segments]) => segments.map((s) => [s, key] as const)),
)
export const FAMILY_KEYS = [...Object.keys(FAMILIES), 'other'] as const

/** A folder of the app router as a path segment: `[id]` → `{id}`, a `(group)` dropped. */
function segmentOf(folder: string): string | null {
  if (folder.startsWith('(') && folder.endsWith(')')) return null
  const dynamic = /^\[(?:\.\.\.)?([^\]]+)\]$/.exec(folder)
  return dynamic ? `{${dynamic[1]}}` : folder
}

/** The comment right above an exported handler, as one line; null when there is none. */
function commentAbove(source: string, at: number): string | null {
  const before = source.slice(0, at).trimEnd()
  if (!before.endsWith('*/')) return null
  const start = before.lastIndexOf('/**')
  if (start < 0) return null
  const text = before
    .slice(start + 3, -2)
    .split('\n')
    .map((line) => line.replace(/^\s*\*\s?/, '').trim())
    .join(' ')
    // A name the code quotes (`PORTAL_KEY`) reads as itself: the page sets no markdown.
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
  return text ? forReaders(text) : null
}

/**
 * The project's own references, for its builders, are not the integrator's: an aside naming a
 * design frame (« D2 v184 »), an issue (« #239 »), a state of a frame, or the documents that
 * decided it (PRD, ADR, foundations, the owner) is dropped, and a frame named outside an aside.
 */
const REFERENCE =
  /#\d|\bD[0-3]\b|\bv\d{2,3}\b|\bfoundations\b|\bPRD\b|\bADR\b|\bowner\b|\bstates? \d/
export function forReaders(text: string): string {
  return text
    .replace(/\s*\(([^()]*)\)/g, (aside, inner: string) => (REFERENCE.test(inner) ? '' : aside))
    .replace(/\bD[0-3](?: v\d{2,3})?\s+(?=[A-Z]{2,3}-\d)/g, '')
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

/** The comment above a local function (`async function post`), the one a wrapper hands on. */
function commentOfFunction(source: string, name: string): string | null {
  const declared = new RegExp(`^(?:async\\s+)?function\\s+${name}\\b`, 'm').exec(source)
  return declared ? commentAbove(source, declared.index) : null
}

type Handler = { method: ApiMethod; what: string | null }

/**
 * The handlers a route file exports, each with the comment right above it, or above the local
 * function a wrapper takes (`export const POST = inVisitor(post)`); a handler without one shares
 * the previous handler's (one comment for `GET`, `PUT` and `DELETE`). Handlers re-exported from
 * another route file (`export { GET, PUT } from '…'`) are that file's, read through `load`.
 */
export function handlersOf(
  source: string,
  load: (from: string) => string | null = () => null,
): Handler[] {
  const out: Handler[] = []
  const exported =
    /^export\s+(?:const\s+(GET|POST|PUT|PATCH|DELETE)\s*=\s*(?:\w+\((\w+)\)\s*$)?|(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)\b)/gm
  for (const match of source.matchAll(exported)) {
    const method = (match[1] ?? match[3]) as ApiMethod
    const wrapped = match[2] ? commentOfFunction(source, match[2]) : null
    const what = wrapped ?? commentAbove(source, match.index ?? 0) ?? out.at(-1)?.what ?? null
    out.push({ method, what })
  }
  const reexported = /^export\s*\{([^}]*)\}\s*from\s*'([^']+)'/gm
  for (const match of source.matchAll(reexported)) {
    const names = (match[1] ?? '').split(',').map((n) => n.trim())
    const other = load(match[2] ?? '')
    const theirs = other ? handlersOf(other, load) : []
    for (const name of names) {
      if (!(METHODS as readonly string[]).includes(name)) continue
      const own = commentAbove(source, match.index ?? 0)
      out.push({
        method: name as ApiMethod,
        what: theirs.find((h) => h.method === name)?.what ?? own,
      })
    }
  }
  // A handler shared by another export (`export { GET as HEAD }`) is not one of the five.
  return out.sort((a, b) => METHODS.indexOf(a.method) - METHODS.indexOf(b.method))
}

function routeFiles(dir: string, segments: string[] = []): { file: string; path: string[] }[] {
  const out: { file: string; path: string[] }[] = []
  for (const entry of readdirSync(dir).sort()) {
    const full = path.join(dir, entry)
    if (statSync(full).isDirectory()) {
      const segment = segmentOf(entry)
      out.push(...routeFiles(full, segment ? [...segments, segment] : segments))
    } else if (entry === 'route.ts') {
      out.push({ file: full, path: segments })
    }
  }
  return out
}

/** The family of a path: its first segment after the audience, or after `/v1`. */
function familyOf(segments: string[]): string {
  const first = segments[0] === '{audience}' ? segments[1] : segments[0]
  return (first && FAMILY_OF.get(first)) ?? 'other'
}

/** The domain API from the route files under `root` (`src/app/v1`), grouped by family. */
export function describeApi(root: string): ApiDescription {
  const byFamily = new Map<string, ApiRoute[]>()
  for (const { file, path: segments } of routeFiles(root)) {
    const route = `/v1/${segments.join('/')}`.replace(/\/$/, '')
    const key = familyOf(segments)
    const load = (from: string) => {
      const target = path.resolve(path.dirname(file), `${from}.ts`)
      return target.startsWith(root) && existsSync(target) ? readFileSync(target, 'utf8') : null
    }
    for (const h of handlersOf(readFileSync(file, 'utf8'), load)) {
      byFamily.set(key, [
        ...(byFamily.get(key) ?? []),
        { method: h.method, path: route, what: h.what },
      ])
    }
  }
  const families = FAMILY_KEYS.filter((key) => byFamily.has(key)).map((key) => ({
    key,
    routes: (byFamily.get(key) ?? []).sort(
      (a, b) =>
        a.path.localeCompare(b.path) || METHODS.indexOf(a.method) - METHODS.indexOf(b.method),
    ),
  }))
  return {
    version: 'v1',
    total: families.reduce((n, f) => n + f.routes.length, 0),
    families,
  }
}
