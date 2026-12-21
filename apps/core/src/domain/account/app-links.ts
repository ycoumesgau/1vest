import { sql } from 'drizzle-orm'
import type { Database } from '../db/client'

/**
 * The store links of the mobile app (#1107): TestFlight's public link for an iPhone, Google
 * Play's open test for an Android phone. A builder writes them in the CMS (collection `app-links`,
 * `cms/collections/AppLinks.ts`, one entry per platform), not in BO-94: the back office is open to every visitor through the
 * administrator's persona, and its reset empties schema `app`, never schema `cms`. The investor
 * portal's `/application` sends a phone to its platform's link, and its app card offers that
 * address once one link exists.
 */
export type AppLinks = {
  ios: string | null
  android: string | null
  /** The builder's signature (D0 v167 BuilderCredit): their LinkedIn page and personal site. */
  linkedin: string | null
  website: string | null
}

/** The hosts each platform's link may name: a typo never sends a visitor anywhere else. */
export const APP_LINK_HOSTS = {
  ios: ['testflight.apple.com', 'apps.apple.com'],
  android: ['play.google.com'],
  linkedin: ['linkedin.com', 'www.linkedin.com'],
  // Any host: a personal site is wherever its owner put it.
  website: null,
} as const

export type Platform = keyof typeof APP_LINK_HOSTS

/**
 * An `https` address on one of the platform's hosts, without credentials, port, or any character
 * outside printable ASCII, at most 500 signs.
 */
export function validAppLink(platform: Platform, value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 500) return false
  // Printable ASCII only: `URL` drops a tab or a line break and accepts a character `Location`
  // cannot hold, which the address keeps as typed. A store's link is plain ASCII.
  if (/[^\x21-\x7e]/.test(value)) return false
  try {
    const url = new URL(value)
    return (
      url.protocol === 'https:' &&
      url.username === '' &&
      url.password === '' &&
      url.port === '' &&
      (APP_LINK_HOSTS[platform] === null ||
        (APP_LINK_HOSTS[platform] as readonly string[]).includes(url.hostname))
    )
  } catch {
    return false
  }
}

/** What the rows say, a missing, empty or invalid link read as none. */
export function appLinksFrom(rows: { platform: unknown; url: unknown }[]): AppLinks {
  const link = (platform: Platform) => {
    const url = rows.find((r) => r.platform === platform)?.url
    return validAppLink(platform, url) ? url : null
  }
  return {
    ios: link('ios'),
    android: link('android'),
    linkedin: link('linkedin'),
    website: link('website'),
  }
}

/**
 * The links as the CMS holds them: a statement on `cms.app_links`, whose two columns `platform`
 * and `url` the collection fixes, as `limitOf` reads `cms.demo_caps`.
 */
export async function appLinks(db: Pick<Database, 'execute'>): Promise<AppLinks> {
  const result = await db.execute<{ platform: string; url: string | null }>(
    sql`SELECT "platform", "url" FROM "cms"."app_links"`,
  )
  return appLinksFrom(result.rows)
}
