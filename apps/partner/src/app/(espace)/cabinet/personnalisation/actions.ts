'use server'

import { revalidatePath } from 'next/cache'
import { type BrandChange, partner, type SiteReading } from '../../../../lib/core'

/** The types `core` takes for a logo (`domain/firm/brand.ts`). */
const TYPES = ['image/svg+xml', 'image/png', 'image/jpeg']
const KEY = /^firms\/[0-9a-f-]{36}\/brand\/[0-9a-f-]{36}$/i
/** The seed's logos, which a reading of its reserved site gives back (`domain/firm/site.ts`). */
const SEED_KEY = /^seed:[\w.-]{1,60}$/
const keyOk = (key: unknown) => KEY.test(String(key)) || SEED_KEY.test(String(key))

export type BrandAnswer =
  | { ok: true }
  | { ok: false; status?: number; field?: 'logo' | 'accent'; error?: string }

/**
 * PAR-61, step 1 of a logo (or of an SVG's PNG for the PDFs): `core`'s signed URL under the
 * firm's brand key; the browser sends the bytes there (security ADR, point 5).
 */
export async function prepareBrandUpload(
  _place: null,
  file: { mimeType: string; sizeBytes: number },
): Promise<{ key: string; url: string } | { error: string }> {
  if (!TYPES.includes(file.mimeType)) return { error: 'type' }
  const upload = await partner.brandUpload(file)
  if (upload.status === 429 && upload.body.error === 'daily_cap') return { error: 'daily_cap' }
  if (upload.status === 400) return { error: upload.body.fields?.sizeBytes ? 'too_large' : 'type' }
  if (upload.status !== 201 || !upload.body.key || !upload.body.url) return { error: 'unavailable' }
  return { key: upload.body.key, url: upload.body.url }
}

/**
 * PAR-61 « Enregistrer »: one call of `core` with the session, which checks that the caller heads
 * the firm, reads the logo from its key and makes the colour readable again. The shell's logo
 * changes on every page.
 */
export async function saveBrand(change: BrandChange): Promise<BrandAnswer> {
  const body: BrandChange = {}
  if (change.accent === null || typeof change.accent === 'string') {
    if (typeof change.accent === 'string' && change.accent.length > 7)
      return { ok: false, field: 'accent' }
    body.accent = change.accent
  }
  if (change.logo === null) body.logo = null
  else if (change.logo) {
    const { key, name, mimeType, rasterKey } = change.logo
    if (typeof name !== 'string' || !TYPES.includes(mimeType) || !keyOk(key))
      return { ok: false, field: 'logo' }
    body.logo = { key, name: name.slice(0, 120), mimeType }
    if (typeof rasterKey === 'string' && keyOk(rasterKey)) body.logo.rasterKey = rasterKey
  }
  const { status, body: answer } = await partner.updateBrand(body)
  if (status === 200) {
    revalidatePath('/', 'layout')
    return { ok: true }
  }
  const fields = answer.fields ?? {}
  const field = fields.logo ? 'logo' : fields.accent ? 'accent' : undefined
  return { ok: false, status, field, error: field ? fields[field] : undefined }
}

export type SiteAnswer =
  | { ok: true; reading: SiteReading }
  | { ok: false; error: 'invalid' | 'daily_cap' | 'unavailable' }

/**
 * PAR-61 « Relire le site » (D2 v201 states 6, 9, 10): `core` reads the address given, the firm
 * record's or one typed for this reading only; nothing is saved.
 */
export async function readSite(url: string): Promise<SiteAnswer> {
  if (typeof url !== 'string' || url.length > 300) return { ok: false, error: 'invalid' }
  const { status, body } = await partner.readSite(url)
  if (status === 200)
    return {
      ok: true,
      reading: {
        logo: body.logo ?? null,
        accent: body.accent ?? null,
        ...(typeof body.lightLogo === 'string' ? { lightLogo: body.lightLogo } : {}),
      },
    }
  if (status === 400) return { ok: false, error: 'invalid' }
  if (status === 429 && body.error === 'daily_cap') return { ok: false, error: 'daily_cap' }
  return { ok: false, error: 'unavailable' }
}
