import { texts } from './texts.generated.js'

export type Locale = 'fr' | 'en'
export type TextKey = keyof (typeof texts)['fr']

/** A spoken line, its `{{name}}` slots filled (the kit's `fill` convention). */
export function say(key: TextKey, locale: Locale, values: Record<string, string | number> = {}) {
  return texts[locale][key].replace(/\{\{(\w+)\}\}/g, (slot, name: string) =>
    name in values ? String(values[name]) : slot,
  )
}

/** The participant's locale, French unless English is asked (French first, #374). */
export const localeOf = (value: string | undefined): Locale => (value === 'en' ? 'en' : 'fr')
