/**
 * « Simuler un virement reçu » (BO-80). The transfer is sent to `core` as it would arrive: its
 * amount and its payer's name, each only when typed. `core` decides whether it matches the order,
 * with the tolerance on the payer's name of BO-94; nothing typed is the exact transfer.
 */
export type TransferBody = { scenario: 'exact' } | { amount?: number; payerName?: string }

/**
 * An amount in euros as a person types it (« 20 400 », « 20 400,50 € », « 20400.5 ») in cents;
 * `null` when nothing is typed, `'invalid'` when it is not a positive amount of whole cents.
 */
export function amountCents(typed: string): number | null | 'invalid' {
  const value = typed.replace(/[\s  €]/g, '')
  if (!value) return null
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(value)) return 'invalid'
  const cents = Math.round(Number(value.replace(',', '.')) * 100)
  return cents > 0 ? cents : 'invalid'
}

/** The transfer as it arrives: what was typed, as typed; nothing typed, the exact transfer. */
export function transferBody(input: { payer: string; cents: number | null }): TransferBody {
  const body: { amount?: number; payerName?: string } = {}
  if (input.cents !== null) body.amount = input.cents
  if (input.payer) body.payerName = input.payer
  return Object.keys(body).length > 0 ? body : { scenario: 'exact' }
}

/**
 * Opened from an order (D3 v214 `BO-80-ordre-simuler-fenetre`), the dialog proposes the order's
 * remainder, as a person types it (`amountCents` reads it back): grouped by spaces in French,
 * ungrouped in English, where a comma would be read as the decimal mark.
 */
export function proposedAmount(cents: number, locale: 'fr' | 'en'): string {
  return new Intl.NumberFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    useGrouping: locale === 'fr',
  }).format(cents / 100)
}

/**
 * What the dialog proposed from the order, the remainder and the holder's name, left as proposed,
 * is not typed: `core` then takes its own expected amount and holder's name, never the portal's
 * spelling of them (a name `core` would read as another payer). Another order chosen in the
 * dialog, what it shows is what was typed: it was proposed for the order opened.
 */
export function unproposed(
  typed: { payer: string; cents: number | null },
  proposed: { order: string; payer: string; cents: number | null },
  chosen: string,
): { payer: string; cents: number | null } {
  if (!proposed.order || proposed.order !== chosen) return typed
  return {
    payer: proposed.payer && typed.payer.trim() === proposed.payer ? '' : typed.payer,
    cents: proposed.cents !== null && typed.cents === proposed.cents ? null : typed.cents,
  }
}

/**
 * The dialog's form as `simulateTransfer` reads it (BO-80): the order chosen, the amount and the
 * payer as typed, and what was proposed from the order opened (`proposedFor`, `proposedPayer`,
 * `proposedCents`, D3 v214), into the body sent to `core`; `'invalid'` for an amount it cannot read.
 */
export function transferOfForm(
  field: (name: string) => string,
): { body: TransferBody; cents: number | null } | 'invalid' {
  const cents = amountCents(field('amount'))
  if (cents === 'invalid') return 'invalid'
  const proposed = {
    order: field('proposedFor'),
    payer: field('proposedPayer'),
    cents: Number(field('proposedCents')) || null,
  }
  const typed = unproposed({ payer: field('payerName'), cents }, proposed, field('subscription'))
  return { body: transferBody(typed), cents }
}
