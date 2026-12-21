/** The calendar day of an instant in Paris, where the house counts its days: `YYYY-MM-DD`. */
export function parisDay(at: Date): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(at)
  const part = (type: string) => parts.find((p) => p.type === type)?.value
  return `${part('year')}-${part('month')}-${part('day')}`
}

/**
 * The day `count` business days after `day`. Business days are Monday to Friday; public
 * holidays are not counted in the demonstration.
 */
export function addBusinessDays(day: string, count: number): string {
  const date = new Date(`${day}T00:00:00Z`)
  let left = count
  while (left > 0) {
    date.setUTCDate(date.getUTCDate() + 1)
    const weekday = date.getUTCDay()
    if (weekday !== 0 && weekday !== 6) left -= 1
  }
  return date.toISOString().slice(0, 10)
}
