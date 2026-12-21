import {
  type ScreeningMatch,
  type ScreeningProvider,
  type ScreeningSubject,
  ScreeningUnavailable,
} from './screening'

/**
 * The live screening provider (foundations 8.2): the hosted OpenSanctions API, asked one subject
 * at a time on its `match` endpoint. Each query costs one of the account's credits; a result
 * the matcher marks as a match is a possible match for compliance, never a decision. Its
 * contract: https://www.opensanctions.org/docs/api/ (request, response, authentication), read
 * on 6 December 2026.
 */
export const OPENSANCTIONS_URL = 'https://api.opensanctions.org'

/** The collection asked: every list OpenSanctions publishes (sanctions, PEPs, crime). */
export const OPENSANCTIONS_DATASET = 'default'

/**
 * The matching algorithm, pinned as the documentation advises (`best` follows the newest), and
 * its default threshold: a candidate under it is not a match.
 */
export const OPENSANCTIONS_ALGORITHM = 'logic-v2'
export const OPENSANCTIONS_THRESHOLD = 0.7
/** The most candidates kept per subject (the API's default). */
export const OPENSANCTIONS_LIMIT = 5

/**
 * How long one query may take. A file is screened inside the transaction that submits it, under
 * the register's lock every write waits on: a query is cut well before the connector's own 30
 * seconds (`PROVIDER_TIMEOUT_MS`), and the failure is kept as such.
 */
export const OPENSANCTIONS_TIMEOUT_MS = 8_000

type Fetch = typeof fetch

type Candidate = {
  id?: unknown
  caption?: unknown
  score?: unknown
  match?: unknown
  properties?: Record<string, unknown>
  /** The lists that hold the entry, by their code (`us_ofac_sdn`, `eu_fsf`). */
  datasets?: unknown
  /** When the entry last changed at the provider. */
  last_change?: unknown
}

/** The first texts of a property, as the API gives each property as a list. */
function values(properties: Record<string, unknown> | undefined, key: string): string[] {
  const list = properties?.[key]
  return Array.isArray(list) ? list.filter((v): v is string => typeof v === 'string') : []
}

/** The query of one subject: a person with their birth date when known, or a company. */
export function queryOf(subject: ScreeningSubject) {
  if (subject.kind === 'person') {
    return {
      schema: 'Person',
      properties: {
        name: [subject.name],
        ...(subject.birthDate ? { birthDate: [subject.birthDate] } : {}),
      },
    }
  }
  return { schema: 'Company', properties: { name: [subject.name] } }
}

/**
 * A candidate as the demo stores it: its id at the provider, its name, its score in basis
 * points, its topics, and what the list says of it for compliance to compare (BO-43).
 */
export function matchOf(candidate: Candidate): ScreeningMatch | null {
  if (candidate.match !== true || typeof candidate.id !== 'string') return null
  const score = typeof candidate.score === 'number' ? candidate.score : 0
  const p = candidate.properties
  const first = (key: string) => values(p, key)[0]
  const details: Record<string, unknown> = {}
  for (const [key, value] of [
    ['birthDate', first('birthDate')],
    ['birthPlace', first('birthPlace')],
    ['nationality', first('nationality') ?? first('citizenship')],
    ['country', first('country') ?? first('jurisdiction')],
    ['position', first('position')],
  ] as const) {
    if (value) details[key] = value
  }
  // BO-43 « Listes » (D3 v188 `BO-43-source-etats`): the codes of the lists that hold it, each
  // named on screen, and its last change at the provider, for compliance to check.
  const lists = Array.isArray(candidate.datasets)
    ? candidate.datasets.filter((d): d is string => typeof d === 'string' && /^[a-z0-9_]+$/.test(d))
    : []
  if (lists.length) details.lists = lists
  if (typeof candidate.last_change === 'string' && /^\d{4}-\d{2}-\d{2}/.test(candidate.last_change))
    details.updatedOn = candidate.last_change.slice(0, 10)
  return {
    providerEntityId: candidate.id,
    name: typeof candidate.caption === 'string' ? candidate.caption : (first('name') ?? ''),
    scoreBp: Math.round(Math.min(Math.max(score, 0), 1) * 10_000),
    topics: values(p, 'topics'),
    details,
  }
}

/**
 * When the collection the API matches against was indexed (#808): `GET /catalog`, asked without
 * the key so no credit of the key can be counted, names each dataset's `index_version` (on
 * 7 December 2026, 200 without a key, `default`: `20261207065438-byw`, a UTC time then a tag;
 * `last_change` null). Any failure, or a version of another shape, is null: the run says its own
 * time only.
 */
export async function catalogListsAsOf({
  fetchImpl = fetch,
  baseUrl = OPENSANCTIONS_URL,
  timeoutMs = OPENSANCTIONS_TIMEOUT_MS,
} = {}): Promise<Date | null> {
  try {
    const res = await fetchImpl(new URL(`${baseUrl}/catalog`), {
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!res.ok) return null
    const body = (await res.json()) as {
      datasets?: { name?: unknown; index_version?: unknown }[]
    }
    const version = body.datasets?.find((d) => d.name === OPENSANCTIONS_DATASET)?.index_version
    const m =
      typeof version === 'string'
        ? /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/.exec(version)
        : null
    if (!m) return null
    const [y, mo, d, h, mi, se] = m.slice(1).map(Number) as [number, ...number[]]
    const at = new Date(Date.UTC(y, (mo ?? 1) - 1, d, h, mi, se))
    // A month 13 or a 31 November moves the month: no date.
    return at.getUTCMonth() === (mo ?? 1) - 1 ? at : null
  } catch {
    return null
  }
}

/**
 * The provider, with the account's key. A refused or failed answer throws: the caller keeps the
 * failure and screens nothing (`ScreeningUnavailable`), so a failure is never « Aucune ».
 */
export function openSanctionsProvider(
  apiKey: string,
  {
    fetchImpl = fetch,
    baseUrl = OPENSANCTIONS_URL,
    timeoutMs = OPENSANCTIONS_TIMEOUT_MS,
  }: { fetchImpl?: Fetch; baseUrl?: string; timeoutMs?: number } = {},
): ScreeningProvider {
  return {
    name: 'opensanctions',
    timeoutMs,
    listsAsOf: () => catalogListsAsOf({ fetchImpl, baseUrl, timeoutMs }),
    async match(subject) {
      const url = new URL(`${baseUrl}/match/${OPENSANCTIONS_DATASET}`)
      url.searchParams.set('algorithm', OPENSANCTIONS_ALGORITHM)
      url.searchParams.set('threshold', String(OPENSANCTIONS_THRESHOLD))
      url.searchParams.set('limit', String(OPENSANCTIONS_LIMIT))
      const res = await fetchImpl(url, {
        method: 'POST',
        headers: { authorization: `ApiKey ${apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ queries: { q: queryOf(subject) } }),
        signal: AbortSignal.timeout(timeoutMs),
      }).catch((e: unknown) => {
        // Cut at its time: BO-44's « pas de réponse », not an error of the provider.
        if (e instanceof Error && e.name === 'TimeoutError')
          throw new ScreeningUnavailable('timeout')
        throw e
      })
      // The status alone: the body of a refusal is never kept, as it may repeat the request.
      if (!res.ok) throw new Error(`opensanctions: ${res.status}`)
      // The same signal cuts the body's read: a slow body is a `timeout` too.
      const body = (await res.json().catch((e: unknown) => {
        if (e instanceof Error && e.name === 'TimeoutError')
          throw new ScreeningUnavailable('timeout')
        throw e
      })) as {
        responses?: Record<string, { status?: unknown; results?: unknown }>
      }
      const answer = body.responses?.q
      if (!answer || (answer.status !== undefined && answer.status !== 200)) {
        throw new Error(`opensanctions: query ${String(answer?.status ?? 'missing')}`)
      }
      if (!Array.isArray(answer.results)) throw new Error('opensanctions: no results')
      return answer.results.flatMap((c) => {
        const m = c && typeof c === 'object' ? matchOf(c as Candidate) : null
        return m ? [m] : []
      })
    },
  }
}
