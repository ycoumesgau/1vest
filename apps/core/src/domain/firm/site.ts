import { randomUUID } from 'node:crypto'
import { isIP } from 'node:net'
import { adjustFirmColor, type FIRM_TEXT } from '@1vest/ui/firmcolor'
import { eq } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { capReached, dailyCap } from '../demo/caps'
import type { Storage } from '../documents/storage'
import { invalid, type Outcome, ok } from '../outcome'
import { record, type Writer, write } from '../write'
import {
  headOf,
  keyPrefix,
  type LogoType,
  lastReading,
  logoType,
  SITE_READ,
  SITE_RESULT,
} from './brand'
import { SEEDED_LOGOS } from './seeded-logos'

/**
 * PAR-61 « Relire le site » (PRD `brand.website`; D2 v201 « PAR-61 · États » 6, 9 and 10; the
 * owner's choice of 13 December 2026): the firm head asks for the site to be read again, at the
 * firm record's address or one typed for this reading only. A typed address is really read
 * (`reading/site.ts`); the seed's firm, whose site is a reserved domain, gets what its space was
 * prepared with. The answer replaces the logo and the colour on the form; nothing is saved
 * before « Enregistrer », which marks a part « repris de votre site » only when it is the last
 * reading's (`updateBrand`, `SITE_RESULT`). A live reading counts in the day's cap before its
 * first request (`SITE_READ`); every reading leaves a staff-only line of what it gave.
 */

/** What a reading found: a logo's bytes as served, a colour as given. */
export type SiteFound = {
  logo: { bytes: Buffer; mimeType: string; name: string; key?: string; rasterKey?: string } | null
  color: string | null
  /**
   * The file name of the logo passed over as too light for white (D2 v211 PAR-61-logo-clair):
   * `logo` is then its darker version found on the site, or null when none was.
   */
  light?: string | null
}
/** Reads a site; null when it cannot be read at all. */
export type SiteReader = (site: URL) => Promise<SiteFound | null>

const HOST_NAME = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/i

/**
 * An address a reading may request: http or https, a host name with a dot (never an address in
 * figures, never `localhost`), no user or password, a default port (or a test server's).
 */
export function requestable(raw: string | URL, ports: number[] = []): URL | null {
  let url: URL
  try {
    url = typeof raw === 'string' ? new URL(raw) : new URL(raw.toString())
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  if (url.username || url.password) return null
  const host = url.hostname.replace(/\.$/, '')
  if (isIP(host.replace(/^\[|\]$/g, '')) !== 0) return null
  if (!HOST_NAME.test(host)) return null
  if (url.port && !ports.includes(Number(url.port))) return null
  return url
}

/** The firm head's address as typed: `helianthe.fr` reads as `https://helianthe.fr/`. */
export function siteAddress(raw: string): URL | null {
  const typed = raw.trim()
  if (!typed || typed.length > 300 || /\s/.test(typed)) return null
  return requestable(/^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`)
}

/**
 * The seed's sites, reserved domains no reading reaches: what the seed's space was prepared with
 * (`seed/firm-brand.ts`), its logo by its `seed:` keys.
 */
const SEEDED_SITES: Record<string, SiteFound> = {
  'helianthe-patrimoine.example': {
    logo: {
      bytes: SEEDED_LOGOS['seed:helianthe.svg']?.bytes ?? Buffer.alloc(0),
      mimeType: 'image/svg+xml',
      name: 'logo-helianthe-patrimoine.svg',
      key: 'seed:helianthe.svg',
      rasterKey: 'seed:helianthe.png',
    },
    color: '#7a3e12',
  },
}

export type SiteReading = {
  /** The logo read, kept under the firm's key until « Enregistrer » takes it; shown inline. */
  logo: {
    key: string
    rasterKey?: string
    name: string
    type: LogoType
    dataUrl: string
    /** The site's logo was white: this is its darker version, found on the site (state a). */
    darkerThan?: string
  } | null
  /** The site's logo was white and no darker version was found: nothing changes (state b). */
  lightLogo?: string
  accent: {
    color: string
    original: string
    on: keyof typeof FIRM_TEXT
    adjusted: boolean
  } | null
}

/**
 * `POST /v1/partner/firm/brand/site` `{ url }`: reads the site for the firm head. 400 for an
 * address no reading may request, 429 past the day's cap; a site that cannot be read answers
 * both parts null (state 6).
 */
export async function readFirmSite(
  db: Database,
  w: Writer,
  storage: Storage | null,
  input: { firmId?: string | null; url: string },
  reader: SiteReader | null,
): Promise<Outcome<SiteReading>> {
  const head = await headOf(db, w.rights, input.firmId)
  if (!head.ok) return head
  const id = head.value
  const site = siteAddress(typeof input.url === 'string' ? input.url : '')
  if (!site) return invalid({ url: 'invalid' })
  const host = site.hostname.replace(/\.$/, '').toLowerCase()

  // The seed's reserved site answers only the firm whose record carries it; no reserved
  // domain is ever requested, and neither counts in the cap: nothing leaves `core`.
  let found: SiteFound | null = null
  if (host.endsWith('.example')) {
    const [firm] = await db
      .select({ website: t.organisation.website })
      .from(t.organisation)
      .where(eq(t.organisation.id, id))
    const own = firm?.website ? siteAddress(firm.website)?.hostname.toLowerCase() : undefined
    found = own === host ? (SEEDED_SITES[host] ?? null) : null
  } else {
    if (await capReached(db, w.rights.userId, 'site_readings', w.now))
      return dailyCap('site_readings')
    // Counted before the first request: a reading cut short by its deadline is counted all the
    // same.
    await write(db, (tx) =>
      record(tx, w, {
        subjectType: 'adviser_firm',
        subjectId: id,
        action: SITE_READ,
        after: { host },
        staffOnly: true,
      }),
    )
    if (reader) {
      try {
        found = await reader(site)
      } catch (e) {
        console.error('site reading failed', e instanceof Error ? e.name : 'unknown')
        found = null
      }
    }
  }

  let logo: SiteReading['logo'] = null
  if (found?.logo) {
    const type = logoType(found.logo.bytes, found.logo.mimeType)
    if (type !== 'type' && type !== 'size') {
      let key = found.logo.key
      if (!key && storage) {
        key = `${keyPrefix(id)}${randomUUID()}`
        await storage.write(key, found.logo.bytes, type).catch(() => {
          key = undefined
        })
      }
      if (key)
        logo = {
          key,
          rasterKey: found.logo.rasterKey,
          name: found.logo.name.slice(0, 120),
          type,
          dataUrl: `data:${type};base64,${found.logo.bytes.toString('base64')}`,
          ...(found.light ? { darkerThan: found.light.slice(0, 120) } : {}),
        }
    }
  }
  // The site's logo was white and no darker version was found (state b): it is never offered.
  const lightLogo = !logo && found?.light ? found.light.slice(0, 120) : undefined
  const made = found?.color ? adjustFirmColor(found.color) : undefined
  const accent: SiteReading['accent'] = made
    ? { color: made.color, original: made.original, on: made.on, adjusted: made.adjusted }
    : null
  const read = Boolean(logo || accent)

  // The logo the previous reading kept and nobody saved is not kept for ever.
  const before = await lastReading(db, id)
  if (storage && before?.logo?.startsWith(keyPrefix(id)) && before.logo !== logo?.key) {
    const [firm] = await db
      .select({ branding: t.organisation.branding })
      .from(t.organisation)
      .where(eq(t.organisation.id, id))
    const saved = (firm?.branding as { logo?: { key?: string } } | null)?.logo?.key
    if (saved !== before.logo) await storage.remove(before.logo).catch(() => undefined)
  }

  await write(db, (tx) =>
    record(tx, w, {
      subjectType: 'adviser_firm',
      subjectId: id,
      action: SITE_RESULT,
      after: {
        host,
        outcome: read ? 'read' : 'unreadable',
        logo: logo?.key ?? null,
        rasterKey: logo?.rasterKey ?? null,
        accent: accent?.original ?? null,
      },
      staffOnly: true,
    }),
  )
  return ok({ logo, accent, ...(lightLogo ? { lightLogo } : {}) })
}
