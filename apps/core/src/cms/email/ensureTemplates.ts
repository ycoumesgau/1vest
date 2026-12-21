import { codeCatalogue, fitsText, type MessageKey, t } from '@1vest/i18n'
import type { Payload } from 'payload'
import {
  defaultTemplate,
  EMAIL_TEMPLATE_KEYS,
  type Locale,
  refreshedFooter,
  type Say,
  templateSources,
} from './templates'

const LOCALES: Locale[] = ['fr', 'en']

/**
 * Creates each e-mail template that is missing, in French then English, from the defaults of
 * `packages/i18n`, or from a builder's replacement of one of its keys in `texts` when it fits
 * the code's text: E2 to E9 were worded in `texts` before they had templates (#371), and the
 * seed removes those entries afterwards (`ensureTexts`). A template that exists is left as the
 * builders edited it, but a language a stopped run left unwritten is written, and a footer
 * still at a former default is brought to the current one (`refreshedFooter`), so a second run
 * changes nothing. Returns the keys created and the
 * replacements carried into them (`locale:key`).
 */
export async function ensureEmailTemplates(
  payload: Payload,
): Promise<{ created: string[]; carried: string[] }> {
  const created: string[] = []
  const carried = new Set<string>()
  const former = await formerWords(payload)
  for (const key of EMAIL_TEMPLATE_KEYS) {
    const say =
      (locale: Locale): Say =>
      (k) => {
        const words = former[locale][k]
        if (words === undefined) return t(k as MessageKey, locale)
        carried.add(`${locale}:${k}`)
        return words
      }
    const { docs } = await payload.find({
      collection: 'email-templates',
      where: { key: { equals: key } },
      locale: 'all',
      depth: 0,
      limit: 1,
      overrideAccess: true,
    })
    const stored = docs[0] as unknown as
      | { id: number; subject?: Partial<Record<Locale, string | null>> }
      | undefined
    if (stored) {
      for (const locale of LOCALES.filter((l) => !stored.subject?.[l])) {
        await payload.update({
          collection: 'email-templates',
          id: stored.id,
          data: defaultTemplate(key, locale, say(locale)),
          locale,
          overrideAccess: true,
        })
      }
      await refreshFooters(payload, key)
      continue
    }
    const [first, ...others] = LOCALES as [Locale, ...Locale[]]
    const doc = await payload.create({
      collection: 'email-templates',
      data: defaultTemplate(key, first, say(first)),
      locale: first,
      overrideAccess: true,
    })
    for (const locale of others) {
      await payload.update({
        collection: 'email-templates',
        id: doc.id,
        data: defaultTemplate(key, locale, say(locale)),
        locale,
        overrideAccess: true,
      })
    }
    created.push(key)
  }
  return { created, carried: [...carried].sort() }
}

/** The builders' replacements, in `texts`, of the keys the templates are seeded from, that fit. */
async function formerWords(payload: Payload): Promise<Record<Locale, Record<string, string>>> {
  const sources = [...new Set(EMAIL_TEMPLATE_KEYS.flatMap(templateSources))]
  const { docs } = await payload.find({
    collection: 'texts',
    where: { key: { in: sources } },
    locale: 'all',
    depth: 0,
    limit: sources.length,
    pagination: false,
    overrideAccess: true,
  })
  const words: Record<Locale, Record<string, string>> = { fr: {}, en: {} }
  for (const doc of docs as unknown as { key: string; text?: Partial<Record<Locale, string>> }[]) {
    for (const locale of LOCALES) {
      const base = (codeCatalogue(locale) as Record<string, string | undefined>)[doc.key]
      const text = doc.text?.[locale]
      if (base !== undefined && fitsText(base, text)) words[locale][doc.key] = text
    }
  }
  return words
}

/** A stored template's footers, in each language, when they are still a former default. */
async function refreshFooters(payload: Payload, key: string) {
  for (const locale of LOCALES) {
    const doc = await loadEmailTemplate(payload, key, locale)
    const footer = doc ? refreshedFooter(doc.footer, locale) : null
    if (!doc || footer === null) continue
    await payload.update({
      collection: 'email-templates',
      id: doc.id,
      data: { footer },
      locale,
      overrideAccess: true,
    })
  }
}

/** The template a message is rendered from, in the reader's language, French when missing. */
export async function loadEmailTemplate(payload: Payload, key: string, locale: Locale) {
  const { docs } = await payload.find({
    collection: 'email-templates',
    where: { key: { equals: key } },
    locale,
    fallbackLocale: 'fr',
    limit: 1,
    overrideAccess: true,
  })
  return docs[0] ?? null
}
