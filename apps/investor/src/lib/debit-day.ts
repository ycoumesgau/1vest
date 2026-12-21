/**
 * The day a direct debit is planned if its mandate is signed now, as `core` plans it
 * (`apps/core/src/domain/payments/expected.ts`, `DEBIT_PLANNED_AFTER`): two business days after
 * today in Paris, Monday to Friday, public holidays not counted in the demonstration. Shown in the
 * mandate's sheet before the signature (D1 v239 `MReglementMandatFaceId`); once signed, the day is
 * the one `core` gives.
 */
export const DEBIT_PLANNED_AFTER = 2

export function plannedDebitDay(now: Date): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const part = (type: string) => parts.find((p) => p.type === type)?.value
  const date = new Date(`${part('year')}-${part('month')}-${part('day')}T00:00:00Z`)
  let left = DEBIT_PLANNED_AFTER
  while (left > 0) {
    date.setUTCDate(date.getUTCDate() + 1)
    const weekday = date.getUTCDay()
    if (weekday !== 0 && weekday !== 6) left -= 1
  }
  return date.toISOString().slice(0, 10)
}
