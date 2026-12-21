/**
 * How `core`'s server reaches Postgres, apart from the build's migrations and seed.
 *
 * Supabase's pooler answers on one host in two modes. On 5432 (session mode) it gives each
 * client connection a server connection of its own for as long as the client stays connected;
 * on 6543 (transaction mode) it lends one for the length of a transaction. Every instance of
 * every live deployment keeps its pool open, and the merge queue deploys `main` several times in
 * a few minutes: in session mode those idle pools took the pooler's 15 server connections and
 * every read failed. The server therefore uses 6543. The migrations and
 * the seed keep the session connection: their advisory lock lives on one session
 * (data-and-migrations ADR).
 *
 * Transaction mode holds nothing between transactions, so the server keeps to what it allows:
 * no named prepared statement (Drizzle and Payload name none unless a query is prepared by name),
 * transaction-level advisory locks and `SET LOCAL` only. `runtime.test.ts` holds it in `core`'s
own code and in its migrations' functions.
 */

import pg from 'pg'

const SUPABASE_POOLER = /\.pooler\.supabase\.com$/i
// pg connects to 5432 when the address names no port.
const SESSION_PORTS = ['', '5432']
const TRANSACTION_PORT = '6543'

/**
 * The server's address: Supabase's session pooler becomes its transaction pooler (same host,
 * same role, port 6543); any other address, a local or a CI database, is kept as it is. Only
 * the port of the authority is rewritten in the text, so the password is never decoded or
 * re-encoded, and nothing after the authority (path, query) is touched.
 */
export function runtimeUrl(connectionString: string): string {
  let url: URL
  try {
    url = new URL(connectionString)
  } catch {
    return connectionString
  }
  if (!SUPABASE_POOLER.test(url.hostname) || !SESSION_PORTS.includes(url.port)) {
    return connectionString
  }
  // The authority runs from "//" to the first "/", "?" or "#"; its host from its last "@".
  const start = connectionString.indexOf('//') + 2
  const rest = connectionString.slice(start).search(/[/?#]/)
  const end = rest < 0 ? connectionString.length : start + rest
  const authority = connectionString.slice(start, end)
  const at = authority.lastIndexOf('@') + 1
  const hostPort = authority.slice(at)
  const colon = hostPort.lastIndexOf(':')
  const host = colon < 0 ? hostPort : hostPort.slice(0, colon)
  return `${connectionString.slice(0, start + at)}${host}:${TRANSACTION_PORT}${connectionString.slice(end)}`
}

/**
 * Which route the server takes, said in the log at each start (`instrumentation.ts`): the
 * pooler and its port only, never the host, the role or the password. Production's log shows
 * whether `DATABASE_URL` still names the session pooler the runtime is derived from.
 */
export function runtimeRoute(connectionString: string): string {
  let url: URL
  try {
    url = new URL(runtimeUrl(connectionString))
  } catch {
    return "a database outside Supabase's pooler"
  }
  if (!SUPABASE_POOLER.test(url.hostname)) return "a database outside Supabase's pooler"
  if (url.port === TRANSACTION_PORT)
    return `Supabase's transaction pooler (port ${TRANSACTION_PORT})`
  return `Supabase's pooler on port ${url.port || 'unset'}, not its transaction pooler`
}

/**
 * The domain's pool in each server instance. Idle connections close after 5 s (pg's default is
 * 10 s; a frozen instance runs no timer, so the transaction pooler is what frees the server
 * connections, not this); taking a client and connecting wait 10 s at most.
 */
export const RUNTIME_POOL = {
  max: 5,
  idleTimeoutMillis: 5_000,
  connectionTimeoutMillis: 10_000,
} as const

/**
 * Payload's pool in each server instance. It reads an e-mail's template when one is sent and
 * serves the builders' admin, whose screen sends several requests at once, each of which may
 * hold a transaction and read beside it: five, as the domain's.
 */
export const CMS_RUNTIME_POOL = { ...RUNTIME_POOL, max: 5 } as const

/**
 * A pooler may close a connection while it sits idle in a pool: pg then emits `error` on the
 * pool, which ends the process when nothing listens. The pool drops that client and opens
 * another when asked; the log names the code only.
 */
export function logIdleClose(error: Error & { code?: string }): void {
  console.error(`core: an idle database connection closed (${error.code ?? error.name})`)
}

/** pg's pool, listening for an idle connection the pooler closes. */
export class ListenedPool extends pg.Pool {
  constructor(config?: pg.PoolConfig) {
    super(config)
    this.on('error', logIdleClose)
  }
}

/** The pg Payload builds its pool from (its adapter's `pg` option): the same, with that pool. */
export const cmsPg = { ...pg, Pool: ListenedPool } as typeof pg

/**
 * Set by the build's scripts before they load Payload's config: Payload then connects as they
 * do, through the session pooler, beside their advisory lock. `on` (the seed) connects as the
 * server's role; `migrator` (the migrations) as the role that owns the schemas.
 */
export const SESSION_FLAG = 'CORE_DATABASE_SESSION'

/**
 * The address of the role that owns `app` and `cms` and runs the migrations
 * (data-and-migrations ADR): `MIGRATION_DATABASE_URL`, or `DATABASE_URL` while one role does
 * both.
 */
export function migratorUrl(env: Record<string, string | undefined>): string | undefined {
  const own = env.MIGRATION_DATABASE_URL?.trim()
  return own ? own : env.DATABASE_URL
}

/** Payload's pool: the session address for the build's scripts, the runtime's otherwise. */
export function cmsPool(env: Record<string, string | undefined>) {
  if (env[SESSION_FLAG] === 'migrator') return { connectionString: migratorUrl(env) ?? '' }
  const connectionString = env.DATABASE_URL ?? ''
  if (env[SESSION_FLAG] === 'on') return { connectionString }
  return { ...CMS_RUNTIME_POOL, connectionString: runtimeUrl(connectionString) }
}
