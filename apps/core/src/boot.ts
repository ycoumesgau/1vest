/**
 * What `core` refuses to start without (security ADR, item 4). Run at server start by
 * `instrumentation.ts`, not at build time: CI builds without secrets.
 *
 * The sign-in needs a secret of its own (auth ADR), the portals' key for the per-IP limit, and
 * the portals' addresses for the e-mail's link.
 */
export const REQUIRED_AT_BOOT = [
  'DATABASE_URL',
  'PAYLOAD_SECRET',
  'CORE_URL',
  'AUTH_SECRET',
  'PORTAL_KEY',
  'INVESTOR_URL',
  'PARTNER_URL',
  'BACKOFFICE_URL',
] as const

/** Secrets too short to be one: a random value of 32 characters or more is asked for. */
const SECRETS = ['AUTH_SECRET', 'PORTAL_KEY'] as const
const MIN_SECRET_LENGTH = 32

export function missingBootEnv(env: Record<string, string | undefined>): string[] {
  return REQUIRED_AT_BOOT.filter((name) => !env[name] || env[name]?.trim() === '')
}

export function weakBootEnv(env: Record<string, string | undefined>): string[] {
  return SECRETS.filter((name) => env[name] && (env[name]?.trim().length ?? 0) < MIN_SECRET_LENGTH)
}

/** The portals' addresses build the e-mail's link: absolute, and https outside a local machine. */
const PORTAL_URLS = ['INVESTOR_URL', 'PARTNER_URL', 'BACKOFFICE_URL'] as const

export function badUrlBootEnv(env: Record<string, string | undefined>): string[] {
  return PORTAL_URLS.filter((name) => {
    const value = env[name]?.trim()
    if (!value) return false
    try {
      const url = new URL(value)
      return !(
        url.protocol === 'https:' ||
        (url.protocol === 'http:' && url.hostname === 'localhost')
      )
    } catch {
      return true
    }
  })
}

export function assertBootEnv(env: Record<string, string | undefined> = process.env): void {
  const missing = missingBootEnv(env)
  // Names only, never values.
  if (missing.length > 0) throw new Error(`core refuses to start: missing ${missing.join(', ')}`)
  const weak = weakBootEnv(env)
  if (weak.length > 0) {
    throw new Error(`core refuses to start: ${weak.join(', ')} shorter than ${MIN_SECRET_LENGTH}`)
  }
  const bad = badUrlBootEnv(env)
  if (bad.length > 0) {
    throw new Error(`core refuses to start: ${bad.join(', ')} not an absolute https address`)
  }
}
