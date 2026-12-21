/** Past a minute, an export stops and says it failed (D3 v168 `BO-91-etats`, state 3). */
export const EXPORT_LIMIT_MS = 60_000

/**
 * The name the export route gives the file (`content-disposition`), or the reader's word for
 * one: never a path, so that the download stays a name.
 */
export function fileNameOf(disposition: string | null, fallback: string): string {
  const quoted = disposition?.match(/filename="([^"]+)"/)?.[1]
  return quoted && !/[\\/]/.test(quoted) ? quoted : fallback
}

export type ExportEnd =
  | { end: 'file'; blob: Blob; name: string }
  /** Signed out: the sign-in the route sends to. */
  | { end: 'sign-in'; url: string }
  | { end: 'failed' }

/**
 * BO-91 « Exporter », what the page does with the route's answer (D3 v168 `BO-91-etats`, states
 * 3 and 4): asked by `POST`, as it writes the export's own entry in the register; the workbook
 * when the answer is one; the sign-in when the route sent there; anything else, the log the route
 * sent back to, a refusal, `core` down or no answer within the minute, a failure.
 */
export async function fetchExport(
  href: string,
  {
    fallback,
    fetcher = fetch,
    limitMs = EXPORT_LIMIT_MS,
    signal,
  }: {
    fallback: string
    fetcher?: typeof fetch
    limitMs?: number
    /** The page left: the export stops. */
    signal?: AbortSignal
  },
): Promise<ExportEnd> {
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), limitMs)
  const leave = () => stop.abort()
  signal?.addEventListener('abort', leave)
  try {
    const answer = await fetcher(href, { method: 'POST', signal: stop.signal, cache: 'no-store' })
    const disposition = answer.headers.get('content-disposition')
    if (answer.ok && disposition?.startsWith('attachment')) {
      return { end: 'file', blob: await answer.blob(), name: fileNameOf(disposition, fallback) }
    }
    if (answer.redirected && !new URL(answer.url).pathname.startsWith(logOf(href))) {
      return { end: 'sign-in', url: answer.url }
    }
    return { end: 'failed' }
  } catch {
    return { end: 'failed' }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', leave)
  }
}

/** The log's own path, the export's without `/export`. */
const logOf = (href: string) => new URL(href, 'http://x').pathname.replace(/\/export$/, '')
