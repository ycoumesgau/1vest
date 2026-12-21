import { createHash, randomUUID } from 'node:crypto'
import { adjustFirmColor, type FIRM_TEXT } from '@1vest/ui/firmcolor'
import { and, desc, eq } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { capReached, dailyCap, UPLOAD_PREPARED } from '../demo/caps'
import type { Storage } from '../documents/storage'
import { atomically, forbidden, invalid, notFound, type Outcome, ok } from '../outcome'
import { record, type Writer } from '../write'
import { tooLight } from './logo-contrast'
import { SEEDED_LOGOS } from './seeded-logos'

/**
 * PAR-61 « Personnalisation » (partner PRD, section 6; D2 v165 « PAR-61 · Double marque » and
 * « PAR-61 · États »): the firm's logo and accent colour, kept in `organisation.branding`. The
 * colour is never dropped: the rule of the kit's ColorField (`adjustFirmColor`) keeps it or moves
 * only its lightness until the band's text reads at 4.5:1, and the colour given is kept beside the
 * one used. The logo is a small SVG, PNG or JPEG, kept with the firm (it is never recoloured).
 */

export type LogoType = 'image/svg+xml' | 'image/png' | 'image/jpeg'

/** What `organisation.branding` holds. `logoKey` is the column's older, unused shape. */
export type Branding = {
  logoKey?: string
  /** `accent`: the colour used, already readable; `original`: the colour given. */
  colors?: Record<string, string>
  /**
   * The logo's bytes are in Storage under `key` (security ADR, point 5), or in the code for the
   * seed's (`seed:` keys, `seeded-logos.ts`).
   */
  logo?: {
    key: string
    type: LogoType
    name: string
    hash: string
    /** An SVG's picture as a PNG, drawn by the browser that chose it: what a PDF embeds. */
    rasterKey?: string
    rasterHash?: string
  }
  /**
   * What the reading of the firm's site prepared (PRD: « The space is prepared from it without
   * asking »), each part dropped once the firm head replaces it.
   */
  site?: { logo?: boolean; accent?: boolean; at: string }
  /** The firm head's last save of PAR-61: the home's line « Votre espace a été préparé » ends. */
  savedAt?: string
}

/** The firm's brand as the portals read it; never the logo's bytes. */
export type BrandView = {
  logo: { hash: string; name: string; type: LogoType; fromSite: boolean } | null
  accent: {
    color: string
    original: string
    on: keyof typeof FIRM_TEXT
    adjusted: boolean
    fromSite: boolean
  } | null
  /** The space was prepared from the site and its head has not saved it since (D2 state 5). */
  prepared: boolean
}

/** The most a logo weighs: a logo, not a brochure. */
export const MAX_LOGO_BYTES = 256 * 1024

const MAGIC: Record<'image/png' | 'image/jpeg', number[]> = {
  'image/png': [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  'image/jpeg': [0xff, 0xd8, 0xff],
}

/** The widest and tallest picture taken: a PDF and a browser decode it whole. */
export const MAX_LOGO_SIDE = 4000

/** A PNG's or a JPEG's width and height, read from its header; null when none is found. */
export function imageSize(bytes: Buffer, type: 'image/png' | 'image/jpeg') {
  if (type === 'image/png') {
    if (bytes.length < 24 || bytes.toString('latin1', 12, 16) !== 'IHDR') return null
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
  }
  // JPEG: the first start-of-frame segment (SOF0 to SOF15, but DHT, JPG and DAC).
  let at = 2
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xff) return null
    const marker = bytes[at + 1] ?? 0
    if (marker === 0xff) {
      at += 1
      continue
    }
    const length = bytes.readUInt16BE(at + 2)
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: bytes.readUInt16BE(at + 5), width: bytes.readUInt16BE(at + 7) }
    }
    at += 2 + length
  }
  return null
}

/** An element's name, with or without a namespace prefix (`<x:script>` is a script). */
const element = (names: string) => new RegExp(`<\\s*(?:[\\w.-]+:)?(?:${names})\\b`, 'i')
const FORBIDDEN = element('script|foreignObject|iframe|object|embed|use|image|a|animate\\w*|set')

/**
 * An SVG kept only when it is a picture and nothing else: no script, no imported style sheet, no event
 * attribute, no foreign content, no external reference but a fragment, whatever the prefix. The
 * portals also serve it under a sandboxing policy; this is the first of the two locks.
 */
export function safeSvg(bytes: Buffer): boolean {
  const text = bytes.toString('utf8')
  if (!/^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(text)) return false
  if (FORBIDDEN.test(text)) return false
  // A CSS escape writes `@import` or `url(` that no pattern reads (`@\\69mport`): none is taken.
  if (text.includes('\\')) return false
  if (/\s(?:[\w.-]+:)?on[a-z]+\s*=/i.test(text)) return false
  if (/(javascript|data|vbscript):/i.test(text)) return false
  if (/<!DOCTYPE|<!ENTITY|@import/i.test(text)) return false
  if (/(href|src)\s*=\s*["'](?!#)/i.test(text)) return false
  if (/url\(\s*["']?(?!#)/i.test(text)) return false
  return true
}

/** Why a logo is refused, or its type. */
export function logoType(bytes: Buffer, mimeType: string): LogoType | 'type' | 'size' {
  if (bytes.length === 0 || bytes.length > MAX_LOGO_BYTES) return 'size'
  if (mimeType === 'image/svg+xml') return safeSvg(bytes) ? 'image/svg+xml' : 'type'
  if (mimeType === 'image/png' || mimeType === 'image/jpeg') {
    if (!MAGIC[mimeType].every((b, i) => bytes[i] === b)) return 'type'
    const size = imageSize(bytes, mimeType)
    if (!size || size.width === 0 || size.height === 0) return 'type'
    return size.width > MAX_LOGO_SIDE || size.height > MAX_LOGO_SIDE ? 'size' : mimeType
  }
  return 'type'
}

const isBranding = (value: unknown): value is Branding =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** The view of a stored brand. */
export function brandOf(branding: unknown): BrandView {
  const b = isBranding(branding) ? branding : {}
  const accent = b.colors?.accent ? adjustFirmColor(b.colors.accent) : undefined
  const original = b.colors?.original
  return {
    logo: b.logo?.hash
      ? { hash: b.logo.hash, name: b.logo.name, type: b.logo.type, fromSite: !!b.site?.logo }
      : null,
    accent: accent
      ? {
          color: accent.color,
          original:
            original && /^#[0-9a-f]{6}$/i.test(original) ? original.toLowerCase() : accent.color,
          on: accent.on,
          adjusted: !!original && original.toLowerCase() !== accent.color,
          fromSite: !!b.site?.accent,
        }
      : null,
    prepared: !!b.site && (!!b.site.logo || !!b.site.accent) && !b.savedAt,
  }
}

/** The firm the session names, or its only one; a member's own firm only. */
function firmOf(rights: Rights, firmId?: string | null) {
  if (rights.audience !== 'partner') return null
  if (firmId) return rights.firms.find((f) => f.adviserFirmId === firmId) ?? null
  return rights.firms.length === 1 ? (rights.firms[0] ?? null) : null
}

/** The keys a firm's logos are uploaded under. */
export const keyPrefix = (firmId: string) => `firms/${firmId}/brand/`
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const LOGO_TYPES: string[] = ['image/svg+xml', 'image/png', 'image/jpeg']

/** The firm head of the session's firm, or why not. */
export async function headOf(db: Database, rights: Rights, firmId?: string | null) {
  const membership = firmOf(rights, firmId)
  if (!membership) {
    return firmId || rights.firms.length === 0 ? notFound() : invalid({ firm: 'required' })
  }
  const id = membership.adviserFirmId
  const decision = await authorize(db, rights, 'firm.manage', { kind: 'adviser_firm', id })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  return ok(id)
}

/**
 * `POST /v1/partner/firm/brand/uploads` `{ mimeType, sizeBytes }`: a signed URL under the firm's
 * brand key, for its head only (a logo, or an SVG's PNG); each one counts in the day's uploads
 * (#160, point 4).
 */
export async function prepareBrandUpload(
  db: Database,
  w: Writer,
  storage: Storage,
  input: { firmId?: string | null; mimeType: string; sizeBytes: number },
): Promise<Outcome<{ key: string; url: string; token: string }>> {
  const head = await headOf(db, w.rights, input.firmId)
  if (!head.ok) return head
  if (!LOGO_TYPES.includes(input.mimeType)) return invalid({ mimeType: 'not_accepted' })
  if (
    !Number.isInteger(input.sizeBytes) ||
    input.sizeBytes <= 0 ||
    input.sizeBytes > MAX_LOGO_BYTES
  ) {
    return invalid({ sizeBytes: 'too_large' })
  }
  const prepared = await atomically(db, async (tx) => {
    if (await capReached(tx as unknown as Database, w.rights.userId, 'uploads', w.now)) {
      return dailyCap('uploads')
    }
    await record(tx, w, {
      subjectType: 'adviser_firm',
      subjectId: head.value,
      action: UPLOAD_PREPARED,
      after: { mimeType: input.mimeType, sizeBytes: input.sizeBytes },
      staffOnly: true,
    })
    return ok(`${keyPrefix(head.value)}${randomUUID()}`)
  })
  if (!prepared.ok) return prepared
  return ok({ key: prepared.value, ...(await storage.signedUploadUrl(prepared.value)) })
}

export type BrandChange = {
  firmId?: string | null
  /** `#rrggbb`, or null for « Revenir à la couleur par défaut ». */
  accent?: string | null
  /**
   * A new logo, by the key its bytes were uploaded under (and an SVG's PNG by its own), or null
   * for « Retirer le logo ».
   */
  logo?: { key: string; name: string; mimeType: string; rasterKey?: string } | null
}

const fingerprint = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex').slice(0, 16)

/**
 * The timeline lines of « Relire le site » (`site.ts`): `SITE_READ` when `core` is about to send
 * requests to a site, written before them, which the day's cap counts; `SITE_RESULT` with what
 * any reading gave (the seed's included), which a save is checked against.
 */
export const SITE_READ = 'firm.site_read'
export const SITE_RESULT = 'firm.site_result'

/** What `updateBrand` checks a save against: the last reading's logo keys and colour. */
export type LastReading = { logo: string | null; rasterKey: string | null; accent: string | null }

export async function lastReading(db: Database, firmId: string): Promise<LastReading | null> {
  const [row] = await db
    .select({ after: t.timelineEvent.after })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'adviser_firm'),
        eq(t.timelineEvent.subjectId, firmId),
        eq(t.timelineEvent.action, SITE_RESULT),
      ),
    )
    .orderBy(desc(t.timelineEvent.occurredAt), desc(t.timelineEvent.id))
    .limit(1)
  const after = (row?.after ?? null) as Record<string, unknown> | null
  if (!after || after.outcome !== 'read') return null
  const text = (v: unknown) => (typeof v === 'string' ? v : null)
  return { logo: text(after.logo), rasterKey: text(after.rasterKey), accent: text(after.accent) }
}

/** The firm's own uploaded key, and nothing else. */
const ownKey = (firmId: string, key: unknown): key is string =>
  typeof key === 'string' &&
  key.startsWith(keyPrefix(firmId)) &&
  UUID.test(key.slice(keyPrefix(firmId).length))

/**
 * A logo's bytes: the seed's from the code, any other from Storage. Null when there are none, or
 * no bucket to read them from.
 */
export async function logoBytes(storage: Storage | null, key: string): Promise<Buffer | null> {
  if (key.startsWith('seed:')) return SEEDED_LOGOS[key]?.bytes ?? null
  return storage ? storage.read(key) : null
}

/**
 * `PUT /v1/partner/firm/brand`: the firm head saves PAR-61. A colour that does not read is saved
 * as its proposed shade (« saving without choosing keeps the proposed one »), the colour typed
 * beside it. A new logo is read from Storage and checked (type, weight, magic bytes, size in
 * pixels) before it is kept. The timeline keeps what changed, never the logo's bytes.
 */
export async function updateBrand(
  db: Database,
  w: Writer,
  storage: Storage | null,
  input: BrandChange,
): Promise<Outcome<BrandView>> {
  const head = await headOf(db, w.rights, input.firmId)
  if (!head.ok) return head
  const id = head.value

  const fields: Record<string, string> = {}
  const reading = await lastReading(db, id)
  // A key is the firm's own upload, or the logo the last reading of its site gave (the seed's).
  const taken = (key: unknown, kept: string | null | undefined): key is string =>
    ownKey(id, key) || (typeof key === 'string' && key === kept)
  let accent: { color: string; original: string } | null | undefined
  if (input.accent === null) accent = null
  else if (input.accent !== undefined) {
    const made = typeof input.accent === 'string' ? adjustFirmColor(input.accent) : undefined
    if (made) accent = { color: made.color, original: made.original }
    else fields.accent = 'invalid'
  }
  let logo: Branding['logo'] | null | undefined
  if (input.logo === null) logo = null
  else if (input.logo !== undefined) {
    const given = input.logo
    const name = typeof given?.name === 'string' ? given.name.trim().slice(0, 120) : ''
    if (!taken(given?.key, reading?.logo)) fields.logo = 'invalid'
    else {
      const bytes = (await logoBytes(storage, given.key)) ?? Buffer.alloc(0)
      const type = logoType(bytes, typeof given.mimeType === 'string' ? given.mimeType : '')
      if (bytes.length === 0) fields.logo = 'nothing_uploaded'
      else if (type === 'size' || type === 'type' || tooLight(bytes, type)) {
        // A logo too light for white is refused here too, not only by the page (D2 v211
        // PAR-61-logo-clair): it would not be read on the portal's white.
        fields.logo = type === 'size' ? 'too_large' : type === 'type' ? 'type' : 'too_light'
        // A refused file is not kept: the bucket holds logos only.
        if (ownKey(id, given.key)) await storage?.remove(given.key).catch(() => undefined)
      } else {
        logo = { key: given.key, type, name: name || 'logo', hash: fingerprint(bytes) }
        // An SVG's PNG is kept only when it is one; without it, a PDF writes the firm's name.
        if (type === 'image/svg+xml' && taken(given.rasterKey, reading?.rasterKey)) {
          const raster = await logoBytes(storage, given.rasterKey)
          if (raster && logoType(raster, 'image/png') === 'image/png') {
            logo.rasterKey = given.rasterKey
            logo.rasterHash = fingerprint(raster)
          } else if (raster && ownKey(id, given.rasterKey))
            await storage?.remove(given.rasterKey).catch(() => undefined)
        }
      }
    }
  }
  if (Object.keys(fields).length > 0) return invalid(fields)
  // Saved with nothing changed, the space is the head's own: the home's line ends (state 5).

  return atomically(db, async (tx) => {
    const [before] = await tx
      .select({ branding: t.organisation.branding })
      .from(t.organisation)
      .where(eq(t.organisation.id, id))
      .for('update')
    if (!before) return notFound()
    const was: Branding = isBranding(before.branding) ? before.branding : {}
    const next: Branding = { ...was, savedAt: w.now.toISOString() }
    const site = { ...(was.site ?? { at: w.now.toISOString() }) }
    const changed: Record<string, unknown> = {}
    const prior: Record<string, unknown> = {}
    if (accent !== undefined && (accent?.color ?? null) !== (was.colors?.accent ?? null)) {
      prior.accent = was.colors?.accent ?? null
      changed.accent = accent?.color ?? null
      if (accent) next.colors = { ...was.colors, accent: accent.color, original: accent.original }
      else next.colors = undefined
      // « Repris de votre site » only for the colour the last reading gave.
      site.accent = !!accent && accent.original === reading?.accent
    } else if (accent && accent.original !== was.colors?.original) {
      next.colors = { ...was.colors, accent: accent.color, original: accent.original }
    }
    const same = (a?: Branding['logo'] | null, b?: Branding['logo'] | null) =>
      (a?.hash ?? null) === (b?.hash ?? null) && (a?.rasterHash ?? null) === (b?.rasterHash ?? null)
    if (logo !== undefined && !same(logo, was.logo)) {
      if (!(logo && was.logo && logo.hash === was.logo.hash)) {
        prior.logo = was.logo ? { name: was.logo.name, hash: was.logo.hash } : null
        changed.logo = logo ? { name: logo.name, hash: logo.hash } : null
        site.logo = !!logo && logo.key === reading?.logo
      }
      next.logo = logo ?? undefined
    }
    next.site = was.site || site.logo || site.accent ? site : undefined
    await tx
      .update(t.organisation)
      .set({ branding: next, updatedAt: w.now })
      .where(eq(t.organisation.id, id))
    if (Object.keys(changed).length > 0) {
      // A part the last reading of the site gave is an AI proposal accepted (foundations
      // 11.1.3); a save that takes one is recorded so, whatever else it changes.
      const proposal =
        (changed.logo !== undefined && site.logo) || (changed.accent !== undefined && site.accent)
      await record(tx, proposal ? { ...w, source: 'ai_proposal_accepted' } : w, {
        subjectType: 'adviser_firm',
        subjectId: id,
        action: 'firm.brand_updated',
        before: prior,
        after: changed,
        staffOnly: true,
      })
    }
    return ok(brandOf(next))
  })
}

/**
 * `GET /v1/partner/firm/logo`: the logo's bytes, for a member of the firm (the partner space's
 * head and the documents it prepares).
 */
export async function firmLogo(
  db: Database,
  rights: Rights,
  storage: Storage | null,
  firmId?: string | null,
): Promise<Outcome<{ bytes: Buffer; type: LogoType; hash: string }>> {
  const membership = firmOf(rights, firmId)
  if (!membership) return notFound()
  const [row] = await db
    .select({ branding: t.organisation.branding })
    .from(t.organisation)
    .where(eq(t.organisation.id, membership.adviserFirmId))
  const b = isBranding(row?.branding) ? row.branding : {}
  if (!b.logo?.key) return notFound()
  const bytes = await logoBytes(storage, b.logo.key)
  if (!bytes) return notFound()
  return ok({ bytes, type: b.logo.type, hash: b.logo.hash })
}

/**
 * The logo a PDF embeds (PAR-71's cover): a PNG or a JPEG as given, an SVG's PNG; null when the
 * firm has none, or its bytes cannot be read, so that its name stands in its place.
 */
export async function printedLogo(
  branding: unknown,
  storage: Storage | null,
): Promise<{ type: 'image/png' | 'image/jpeg'; bytes: Uint8Array } | null> {
  const logo = isBranding(branding) ? branding.logo : undefined
  if (!logo?.key) return null
  try {
    if (logo.type === 'image/svg+xml') {
      const raster = logo.rasterKey ? await logoBytes(storage, logo.rasterKey) : null
      return raster ? { type: 'image/png', bytes: raster } : null
    }
    const bytes = await logoBytes(storage, logo.key)
    return bytes ? { type: logo.type, bytes } : null
  } catch {
    return null
  }
}
