import type { Locale } from '@1vest/i18n'
import { t } from '@1vest/i18n'
import type { SpotAnswerKind } from './core'
import { say } from './format'

/** The rules of the answer to a sampling request (D2 v195, v196 9 e), shared by the form and its tests. */

/** The drop zone's rule (D2 v196 9 e, D0 FileDrop): PDF, JPEG, PNG, 10 MB at most. */
export const SPOT_TYPES = ['application/pdf', 'image/jpeg', 'image/png']
export const SPOT_MAX_BYTES = 10 * 1024 * 1024

export type Dropped =
  | { name: string; state: 'sending'; progress: number }
  | { name: string; state: 'ok' }
  | { name: string; state: 'error'; message: string }

/** Why « Envoyer à 1vest » waits (D2 v195 9 b, 9 b bis; v196 9 e), or null when it may go. */
export function spotWhy(
  kind: SpotAnswerKind,
  body: string,
  file: { state: 'sending' | 'ok' | 'error' } | null,
  recorded: boolean,
): 'any' | 'message' | 'refused' | 'sending' | null {
  if (kind === 'message') return body.trim() ? null : 'message'
  if (kind === 'recorded') return recorded ? null : 'any'
  if (file?.state === 'error') return 'refused'
  if (file?.state === 'sending') return 'sending'
  if (file?.state === 'ok') return null
  // A review recorded with no report: the drop zone and the message, either one is enough.
  return !recorded && body.trim() ? null : 'any'
}

/** A file refused before any sending (D2 v196 9 e): its reason in plain words; else null. */
export function refusedFile(file: { type: string; size: number }, locale: Locale): string | null {
  if (!SPOT_TYPES.includes(file.type)) return t('partner.spot.form.refused.type', locale)
  if (file.size > SPOT_MAX_BYTES) {
    const size = new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
      maximumFractionDigits: 1,
    }).format(file.size / (1024 * 1024))
    return say('partner.spot.form.refused.size', locale, { size })
  }
  return null
}
