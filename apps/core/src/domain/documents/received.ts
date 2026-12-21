/** Today in Paris, as `YYYY-MM-DD`: the house's days are Paris days. */
export const parisDay = (at: Date) => at.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })

/**
 * The day a piece given outside the app arrived (PAR-24 `document.received_on`, a date; #183):
 * `YYYY-MM-DD`, a real day, never after today in Paris. Null when none is given.
 */
export function receivedOn(
  value: string | null | undefined,
  now: Date,
): string | null | 'invalid' | 'future' {
  if (value === null || value === undefined || value === '') return null
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'invalid'
  const at = new Date(`${value}T12:00:00.000Z`)
  if (Number.isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== value) return 'invalid'
  return value > parisDay(now) ? 'future' : value
}

/**
 * The instant a paper form is recorded as arriving, from its Paris day (#243: the day the
 * adviser filed with it): midday, kept between the order's creation and now, so that a form that
 * arrived the day the order was opened, or today, is taken. A day outside them: `null`.
 */
export function arrivalOfDay(day: string, from: Date, now: Date): Date | null {
  if (receivedOn(day, now) !== day || day < parisDay(from)) return null
  const midday = new Date(`${day}T12:00:00.000Z`)
  if (midday < from) return from
  if (midday > now) return now
  return midday
}
