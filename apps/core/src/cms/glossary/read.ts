import type { Payload } from 'payload'
import type { GlossaryAudience, GlossaryLocale } from './entries'
import { SLUG } from './entries'

/** An entry as a portal reads it: in one language, without who it opens to or its review flag. */
export type GlossaryEntry = {
  slug: string
  term: string
  aliases: string[]
  short: string
  long: string | null
  related: string[]
  source: { title: string; url: string | null; date: string } | null
}

/**
 * The entries an audience sees (foundations 3.1, #92), in the language asked, French where a
 * text is missing in English; sorted by term as that language sorts. A related term the audience
 * does not see is left out of the links.
 */
export async function readGlossary(
  payload: Payload,
  audience: GlossaryAudience,
  locale: GlossaryLocale,
): Promise<GlossaryEntry[]> {
  const { docs } = await payload.find({
    collection: 'glossary',
    where: { audiences: { in: [audience] } },
    locale,
    fallbackLocale: 'fr',
    pagination: false,
    depth: 0,
    overrideAccess: true,
  })
  const slugs = new Map(docs.map((d) => [d.id, d.slug]))
  const collator = new Intl.Collator(locale, { sensitivity: 'base', numeric: true })
  return docs
    .map((d) => ({
      slug: d.slug,
      term: d.term,
      aliases: (d.aliases ?? []).map((a) => a.form),
      short: d.short,
      long: d.long || null,
      related: (d.related ?? []).flatMap((r) => {
        const slug = slugs.get(typeof r === 'object' ? r.id : r)
        return slug ? [slug] : []
      }),
      source: d.source?.title
        ? {
            title: d.source.title,
            // A link leaves only as a secure one, whatever was written in the table.
            url: d.source.url?.startsWith('https://') ? d.source.url : null,
            date: (d.source.date ?? '').slice(0, 10),
          }
        : null,
    }))
    .sort((a, b) => collator.compare(a.term, b.term))
}

/** One entry the audience sees, or null: unknown, malformed, or not open to it. */
export async function readGlossaryEntry(
  payload: Payload,
  audience: GlossaryAudience,
  locale: GlossaryLocale,
  slug: string,
): Promise<GlossaryEntry | null> {
  if (!SLUG.test(slug)) return null
  const entries = await readGlossary(payload, audience, locale)
  return entries.find((e) => e.slug === slug) ?? null
}

/** Payload with the config, loaded only when a route reads the lexicon. */
export async function cmsPayload(): Promise<Payload> {
  const [{ getPayload }, { default: config }] = await Promise.all([
    import('payload'),
    import('../../payload.config'),
  ])
  return getPayload({ config })
}

/**
 * The language a read is in: `?locale=fr|en`, else the account's. Anything else is refused, so a
 * portal that asks for a language never silently gets another one.
 */
export function askedLocale(
  asked: string | null,
  account: string | null | undefined,
): GlossaryLocale | 'invalid' {
  if (asked === null) return account === 'en' ? 'en' : 'fr'
  return asked === 'fr' || asked === 'en' ? asked : 'invalid'
}
