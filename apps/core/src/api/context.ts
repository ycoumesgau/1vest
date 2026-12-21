import { timingSafeEqual } from 'node:crypto'
import type { Audience, AuthConfig } from '../domain/auth/signIn'
import { AUDIENCES } from '../domain/auth/signIn'
import { connect, type Database } from '../domain/db/client'
import { logIdleClose, RUNTIME_POOL, runtimeUrl } from '../domain/db/runtime'
import type { InvitationConfig } from '../domain/invitations/service'

let shared: ReturnType<typeof connect> | undefined

/**
 * The process's pool, opened on first use: importing a route touches no database. On Supabase,
 * through the transaction pooler, small and quick to close its idle connections (`runtime.ts`).
 */
export function database(): Database {
  if (!shared) {
    shared = connect(runtimeUrl(process.env.DATABASE_URL ?? ''), RUNTIME_POOL)
    // A pooler may close an idle connection: without a listener, the process would end.
    shared.pool.on('error', logIdleClose)
  }
  return shared.db
}

/** Closes the process's pool: for a test that drops its database. */
export async function closeDatabase(): Promise<void> {
  await shared?.pool.end()
  shared = undefined
}

/** Read at each call, so a test can set the environment; the boot check has made them present. */
export function authConfig(env: Record<string, string | undefined> = process.env): AuthConfig {
  return {
    secret: env.AUTH_SECRET ?? '',
    portalUrls: {
      investor: env.INVESTOR_URL ?? '',
      partner: env.PARTNER_URL ?? '',
      backoffice: env.BACKOFFICE_URL ?? '',
    },
    mailbox: env.DEMO_MAILBOX ?? '',
  }
}

/** What an invitation needs: the key of its token, the investor portal, the demo mailbox. */
export function invitationConfig(
  env: Record<string, string | undefined> = process.env,
): InvitationConfig {
  return {
    secret: env.AUTH_SECRET ?? '',
    investorUrl: env.INVESTOR_URL ?? '',
    partnerUrl: env.PARTNER_URL ?? '',
    mailbox: env.DEMO_MAILBOX ?? '',
  }
}

export const isAudience = (value: string): value is Audience =>
  (AUDIENCES as readonly string[]).includes(value)

const same = (a: string, b: string) => {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

/** Whether the caller is one of the portals' servers: it presents `PORTAL_KEY` (32 characters at least). */
export function fromPortal(
  request: Request,
  env: Record<string, string | undefined> = process.env,
): boolean {
  const key = env.PORTAL_KEY ?? ''
  return key.length >= 32 && same(request.headers.get('x-portal-key') ?? '', key)
}

/**
 * The IP that the per-IP limit counts. A portal calls `core` from its server, so the address
 * `core` sees is the portal's: the portal forwards its visitor's address in `x-client-ip`, which
 * is believed only with the portals' key (`PORTAL_KEY`). Otherwise the caller's own address, as
 * Vercel sets `x-forwarded-for` and drops what the caller sent.
 */
export function clientIp(request: Request, env: Record<string, string | undefined> = process.env) {
  const forwarded = request.headers.get('x-client-ip')?.trim()
  if (forwarded && fromPortal(request, env)) return forwarded
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
}
