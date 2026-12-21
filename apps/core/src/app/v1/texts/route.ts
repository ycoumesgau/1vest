import { fromPortal } from '../../../api/context'
import { json, notFound } from '../../../api/handler'
import { cmsPayload } from '../../../cms/glossary/read'
import { readReplacements } from '../../../cms/texts/read'

export const dynamic = 'force-dynamic'
/**
 * Open to an anonymous caller (auth ADR: the named list, `2026-12-01-interface-texts.md`), but
 * answering only a portal's server (`PORTAL_KEY`): the sign-in pages read their texts before any
 * session. A 404 to anyone else, before the CMS is read.
 */
export const anonymous = ['GET'] as const

/**
 * The interface texts the builders replaced in the CMS, both languages (foundations 2): `{ texts:
 * { fr: { key: text }, en: { … } } }`. Only the replacements, never the code's texts, which every
 * portal already holds.
 */
export async function GET(request: Request) {
  if (!fromPortal(request)) return notFound()
  return json(200, { texts: await readReplacements(await cmsPayload()) })
}
