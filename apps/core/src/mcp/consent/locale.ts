import type { Locale } from '@1vest/i18n'

/**
 * French by default, as every text of the demonstration; English when the browser's first
 * language is English. The admin around it has no French, so its language is not followed.
 */
export const consentLocale = (headers: Headers | undefined): Locale => {
  const first = headers?.get('Accept-Language')?.split(',')[0]?.trim().toLowerCase() ?? ''
  return first === 'en' || first.startsWith('en-') ? 'en' : 'fr'
}
