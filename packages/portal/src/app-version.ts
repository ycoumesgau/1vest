import { callCore } from './core'

/** How long the portal waits on `core` for the lowest version: past it, the read fails. */
export const APP_VERSION_TIMEOUT_MS = 3_000

const SEMVER = /^(\d{1,4})\.(\d{1,4})\.(\d{1,4})$/

/**
 * The lowest version of the mobile shell the platform accepts (#403), from `core`
 * (`GET /v1/app-version`, the portals' key). The bridge's message that tells the shell to show
 * its update screen is the mobile track's (#375).
 */
export async function minimumAppVersion(env: Record<string, string | undefined> = process.env) {
  const answer = await callCore(
    'app-version',
    { signal: AbortSignal.timeout(APP_VERSION_TIMEOUT_MS) },
    env,
  )
  if (!answer.ok) throw new Error(`app-version: ${answer.status}`)
  const body = (await answer.json()) as { minimumVersion?: unknown }
  if (typeof body.minimumVersion !== 'string' || !SEMVER.test(body.minimumVersion)) {
    throw new Error('app-version: invalid')
  }
  return body.minimumVersion
}

/** The shell's version read from its user agent (`OnevestDemoApp/1.2.3`); null when absent. */
export function shellVersion(userAgent: string | null | undefined): string | null {
  const found = /OnevestDemoApp\/(\d{1,4}\.\d{1,4}\.\d{1,4})(?![\d.])/.exec(userAgent ?? '')
  return found?.[1] ?? null
}

/** Whether `version` is older than `minimum`, both `major.minor.patch`. */
export function isBelow(version: string, minimum: string): boolean {
  const a = SEMVER.exec(version)
  const b = SEMVER.exec(minimum)
  if (!a || !b) return false
  for (let i = 1; i <= 3; i++) {
    const d = Number(a[i]) - Number(b[i])
    if (d !== 0) return d < 0
  }
  return false
}
