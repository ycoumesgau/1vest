/**
 * Whether an IBAN is visibly fictitious, as `core`'s seed test reads it: check digits « 00 »,
 * which no IBAN can carry, the word « DEMO », or check digits that do not hold (mod 97). Only
 * such an IBAN is labelled « (fictif) »; one the investor typed is shown as it is.
 */
export const isDemoIban = (iban: string) => {
  const compact = iban.replace(/\s+/g, '').toUpperCase()
  if (compact === '') return false
  if (/^[A-Z]{2}00/.test(compact) || compact.includes('DEMO')) return true
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{8,30}$/.test(compact)) return true
  const digits = `${compact.slice(4)}${compact.slice(0, 4)}`.replace(/[A-Z]/g, (c) =>
    String(c.charCodeAt(0) - 55),
  )
  return BigInt(digits) % 97n !== 1n
}
