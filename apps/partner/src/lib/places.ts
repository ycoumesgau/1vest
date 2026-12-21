import type { Locale } from '@1vest/i18n'
import { COUNTRIES } from '@1vest/places'
import type { ComboEntry } from '@1vest/ui'

/**
 * The countries PAR-24 offers: Insee's official geographic code (`@1vest/places`, #124),
 * named in French by Insee and in English by the runtime. The communes are loaded by the step
 * that asks for a place of birth, in the browser (`loadCommunes`).
 */
export function countryEntries(locale: Locale): ComboEntry[] {
  const english = new Intl.DisplayNames(['en-GB'], { type: 'region', fallback: 'none' })
  return COUNTRIES.map((c) => ({
    value: c.iso2,
    label: locale === 'fr' ? c.name : (english.of(c.iso2) ?? c.name),
  })).sort((a, b) => a.label.localeCompare(b.label, locale))
}
