import { type Locale, t } from '@1vest/i18n'

/**
 * PAR-31 step 1: `core` names a refused class `shareClassId`; the form's field is `shareClass`.
 * The other fields pass as they are.
 */
export function startFields(refused: Record<string, string>): Record<string, string> {
  const { shareClassId: why, ...rest } = refused
  return why ? { ...rest, shareClass: why } : rest
}

/** Why the class was refused: none chosen, outside the client's firm's agreement, or another. */
export function classError(code: string | undefined, locale: Locale) {
  if (!code) return undefined
  if (code === 'required') return t('partner.journey.fund.required', locale)
  if (code === 'not_in_agreement') return t('partner.journey.fund.not_in_agreement', locale)
  return t('partner.journey.fund.refused', locale)
}
