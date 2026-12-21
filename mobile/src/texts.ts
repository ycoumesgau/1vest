// The native texts, from the copy of `packages/i18n` (`npm run sync`): French by default,
// English when the phone is set in English. The web view's pages keep the portal's own choice.
import { catalogues, type TextKey } from './generated/texts'

export type Locale = 'fr' | 'en'

/** The phone's language, French unless it is English. */
export const phoneLocale = (tag: string | undefined): Locale =>
  tag?.toLowerCase().startsWith('en') ? 'en' : 'fr'

export const locale: Locale = phoneLocale(Intl.DateTimeFormat().resolvedOptions().locale)

/** A text, its `{{name}}` filled. */
export function say(key: TextKey, values: Record<string, string | number> = {}, at = locale) {
  return catalogues[at][key].replace(/\{\{(\w+)\}\}/g, (all, name: string) =>
    name in values ? String(values[name]) : all,
  )
}

/** « 25/11/2026 » and « 09:57 », as the offline screen shows the last data. */
export function dateAndTime(at: Date, where = locale) {
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(where === 'en' ? 'en-GB' : 'fr-FR', options).format(at)
  return {
    date: format({ day: '2-digit', month: '2-digit', year: 'numeric' }),
    time: format({ hour: '2-digit', minute: '2-digit' }),
  }
}

/**
 * Android says « empreinte ou visage » where the iPhone says Face ID (owner, 2026-12-01, #375):
 * the key the phone's platform shows.
 */
export const ANDROID: Partial<Record<TextKey, TextKey>> = {
  'mob.system.enable': 'mob.android.enable',
  'mob.system.disable': 'mob.android.disable',
  'ui.applock.lock.action': 'mob.android.lock_action',
  'ui.applock.failures.title': 'mob.android.failures_title',
  'ui.applock.faceid.title': 'mob.android.faceid_title',
  'ui.applock.faceid.text': 'mob.android.faceid_text',
  'ui.applock.faceid.action': 'mob.android.faceid_action',
}

export const onPlatform = (key: TextKey, platform: string): TextKey =>
  platform === 'android' ? (ANDROID[key] ?? key) : key
