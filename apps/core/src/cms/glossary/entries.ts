/** The audiences an entry opens to: the three portals. */
export const GLOSSARY_AUDIENCES = ['investor', 'partner', 'backoffice'] as const
export type GlossaryAudience = (typeof GLOSSARY_AUDIENCES)[number]
export type GlossaryLocale = 'fr' | 'en'

/** An entry's key: lowercase words joined by hyphens. */
export const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/

type Text = { fr: string; en: string }

/** An entry of the seed's file, `domain/seed/data/glossary.json` (foundations 3.1). */
export type SeedEntry = {
  slug: string
  terms: Text
  aliases: { fr: string[]; en: string[] }
  short: Text
  long: Text | null
  related: string[]
  audiences: GlossaryAudience[]
  source: { title: string; url: string | null; date: string } | null
  compliance: boolean
}
