import { type Locale, locales, type Replacements } from '@1vest/i18n'
import type { Payload } from 'payload'

/**
 * The texts the builders replaced, by language (foundations 2): only those, never the code's,
 * and in each language only its own (an English text not replaced is the code's English, never
 * the French replacement). The screens drop one that does not fit (`setReplacements`).
 */
export async function readReplacements(payload: Payload): Promise<Replacements> {
  const answer: Replacements = {}
  for (const locale of locales) {
    const { docs } = await payload.find({
      collection: 'texts',
      locale: locale as Locale,
      fallbackLocale: false,
      where: { and: [{ text: { exists: true } }, { text: { not_equals: '' } }] },
      select: { key: true, text: true },
      pagination: false,
      depth: 0,
      overrideAccess: true,
    })
    answer[locale] = Object.fromEntries(
      docs.flatMap((d) => (typeof d.text === 'string' && d.text !== '' ? [[d.key, d.text]] : [])),
    )
  }
  return answer
}
