import { type Locale, type MessageKey, t } from '@1vest/i18n'
import type { StepExample } from './api'

/**
 * An example's text in the visitor's language: `core` names it by its key (`t:<key>`, `steps.ts`)
 * so that no text is typed in one language (AGENTS rule 1); other values pass as they are.
 */
export function examplesSaid(
  examples: readonly StepExample[] | undefined,
  locale: Locale,
): StepExample[] | undefined {
  return examples?.map((e) =>
    e.fields
      ? {
          ...e,
          fields: Object.fromEntries(
            Object.entries(e.fields).map(([k, v]) => [
              k,
              typeof v === 'string' && v.startsWith('t:')
                ? (t(v.slice(2) as MessageKey, locale) ?? '')
                : v,
            ]),
          ),
        }
      : e,
  )
}
