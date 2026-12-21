import { callCore } from './core'

/** How long the portal waits on `core` for the store links: past it, the read fails. */
export const APP_LINKS_TIMEOUT_MS = 3_000

export type AppLinks = { ios: string | null; android: string | null }
export type Platform = 'ios' | 'android'

/**
 * The mobile app's store links (#1107), from `core` (`GET /v1/app-links`, the portals' key):
 * TestFlight's public link and Google Play's open test, null where the CMS holds none. `core`
 * checks each against its store's hosts; a link of another shape is read as none here too.
 */
export async function appLinks(env: Record<string, string | undefined> = process.env) {
  const answer = await callCore(
    'app-links',
    { signal: AbortSignal.timeout(APP_LINKS_TIMEOUT_MS) },
    env,
  )
  if (!answer.ok) throw new Error(`app-links: ${answer.status}`)
  const body = (await answer.json()) as { ios?: unknown; android?: unknown }
  // Printable ASCII only, as `core` checks: a link a redirect's header can always hold.
  const https = (v: unknown) =>
    typeof v === 'string' && /^https:\/\/[\x21-\x7e]+$/.test(v) ? v : null
  return { ios: https(body.ios), android: https(body.android) } satisfies AppLinks
}

/**
 * The phone's platform read from its user agent: an iPhone (or an iPod, or an iPad that says so)
 * or an Android device; null for anything else, a computer included. An iPad on iPadOS 13 or
 * later presents itself as a Mac and reads as null.
 */
export function platformOf(userAgent: string | null | undefined): Platform | null {
  const ua = userAgent ?? ''
  if (/\b(iPhone|iPod|iPad)\b/.test(ua)) return 'ios'
  if (/\bAndroid\b/.test(ua)) return 'android'
  return null
}

/** Where `/application` sends a phone: its platform's link, or nowhere (null) without one. */
export function storeFor(links: AppLinks, userAgent: string | null | undefined): string | null {
  const platform = platformOf(userAgent)
  return platform ? links[platform] : null
}

/** One link at least: the app card's QR code may lead to `/application` (D1 suite v41, #1107). */
export const anyLink = (links: AppLinks | null): links is AppLinks =>
  Boolean(links?.ios || links?.android)

export type BuilderLinks = { linkedin: string | null; website: string | null }

const BUILDER_TTL_MS = 60_000
let builderMemo: { at: number; links: BuilderLinks } | undefined

/**
 * The builder's signature links (D0 v167 `BuilderCredit`), from the same route: the LinkedIn page
 * and the personal site the CMS holds, null where none. A footer of every page reads them, so the
 * answer is kept a minute by this server, and a failed read is no link (the name alone), never an
 * error: a signature never stops a page.
 */
export async function builderLinks(
  env: Record<string, string | undefined> = process.env,
  now: number = Date.now(),
): Promise<BuilderLinks> {
  if (builderMemo && now - builderMemo.at < BUILDER_TTL_MS) return builderMemo.links
  try {
    const answer = await callCore(
      'app-links',
      { signal: AbortSignal.timeout(APP_LINKS_TIMEOUT_MS) },
      env,
    )
    if (!answer.ok) throw new Error(`app-links: ${answer.status}`)
    const body = (await answer.json()) as { linkedin?: unknown; website?: unknown }
    const https = (v: unknown) =>
      typeof v === 'string' && /^https:\/\/[\x21-\x7e]+$/.test(v) ? v : null
    builderMemo = {
      at: now,
      links: { linkedin: https(body.linkedin), website: https(body.website) },
    }
    return builderMemo.links
  } catch {
    // Kept for a few seconds so a slow `core` is not asked again by every page.
    builderMemo = { at: now - BUILDER_TTL_MS + 5_000, links: { linkedin: null, website: null } }
    return builderMemo.links
  }
}

/** For a test: forget what the server kept. */
export function forgetBuilderLinks() {
  builderMemo = undefined
}
