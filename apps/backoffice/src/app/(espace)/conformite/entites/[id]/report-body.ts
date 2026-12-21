import { dayOfInput } from '../../../../../lib/events'

const text = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value.trim() : ''
}

/** The lines a report may name, as `core` knows them. */
const REPORT_LINES = [
  'legal_name',
  'legal_form',
  'siren',
  'registered_on',
  'registered_office',
  'activity',
  'share_capital',
  'officers',
  'other',
] as const

/**
 * A capital as typed, in cents: « 2 500 000 », « 2500000,00 », « 2 500 000 € » → 250 000 000.
 * Null when it is not an amount with at most two decimals.
 */
export function capitalCents(typed: string): number | null {
  const text = typed.replace(/[\s  ]/g, '').replace(/€$/, '')
  if (!/^\d{1,13}(?:[.,]\d{1,2})?$/.test(text)) return null
  const [whole, part = ''] = text.split(/[.,]/)
  return Number(whole) * 100 + Number(part.padEnd(2, '0'))
}

/**
 * The body of a report's gesture (D3 v219): « Corriger à la main », a value and a piece per line
 * (the capital in cents, or the text as typed when it is no amount, which `core` refuses under its field);
 * « Le registre fait foi » (and a person's « … fait foi », « Garder la valeur »), the answer. Any
 * other action is none.
 */
export function reportBody(action: string, form: FormData): Record<string, unknown> | null {
  const reportId = text(form, 'reportId')
  if (action === 'retain_registry') return { reportId, answer: text(form, 'answer') }
  // « Corriger à la main » on a person's card (D3 v221 state 3): a date typed JJ/MM/AAAA goes
  // as its ISO day, any other value as typed, which `core` refuses under its field.
  if (action === 'correct_person_report') {
    const field = text(form, 'field')
    const typed = text(form, 'value')
    const day = field === 'birth_date' || field === 'id_expires_on' ? dayOfInput(typed) : null
    return { reportId, field, value: day ?? typed, documentId: text(form, 'documentId') }
  }
  if (action !== 'correct_registry_report') return null
  const lines = text(form, 'lines')
    .split(',')
    .filter((l): l is (typeof REPORT_LINES)[number] =>
      (REPORT_LINES as readonly string[]).includes(l),
    )
  return {
    reportId,
    corrections: lines.map((line) => {
      const typed = text(form, `value.${line}`)
      return {
        line,
        value: line === 'share_capital' ? (capitalCents(typed) ?? typed) : typed,
        documentId: text(form, `piece.${line}`),
      }
    }),
  }
}
