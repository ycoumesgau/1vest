/**
 * The length of an IBAN by its country, as the ISO 13616 registry publishes it: a typed IBAN is
 * whole only at its country's length, and a country the registry does not list has none.
 */
const IBAN_LENGTH: Record<string, number> = Object.fromEntries(
  (
    'AD24 AE23 AL28 AT20 AZ28 BA20 BE16 BG22 BH22 BI27 BR29 BY28 CH21 CR22 CY28 CZ24 DE22 DJ27 ' +
    'DK18 DO28 EE20 EG29 ES24 FI18 FK18 FO18 FR27 GB22 GE22 GI23 GL18 GR27 GT28 HN28 HR21 HU28 ' +
    'IE22 IL23 IQ23 IS26 IT27 JO30 KW30 KZ20 LB28 LC32 LI21 LT20 LU20 LV21 LY25 MC27 MD24 ME22 ' +
    'MK19 MN20 MR27 MT31 MU30 NI28 NL18 NO15 OM23 PK24 PL28 PS29 PT25 QA29 RO24 RS22 RU33 SA24 ' +
    'SC31 SD18 SE24 SI19 SK24 SM27 SO23 ST25 SV28 TL23 TN24 TR26 UA29 VA22 VG24 XK20 YE30'
  )
    .split(' ')
    .map((c) => [c.slice(0, 2), Number(c.slice(2))]),
)

/** An IBAN as it is kept: no spaces, upper case. */
export const compactIban = (value: string) => value.replace(/\s+/g, '').toUpperCase()

/**
 * An IBAN as `core` checks it (`ibanValid`, ISO 13616): two letters, two digits, letters or
 * digits to its country's length, and mod 97 equal to 1; the demonstration's visibly fictitious
 * ones (a country, « 00 », zeros) pass as `core`'s do, at their country's length too. A prefix of
 * a longer IBAN is never whole: its save would end her direct debits.
 */
export function ibanValid(value: string): boolean {
  const iban = compactIban(value)
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false
  if (IBAN_LENGTH[iban.slice(0, 2)] !== iban.length) return false
  if (/^[A-Z]{2}00(0)+$/.test(iban)) return true
  let rest = 0
  for (const c of iban.slice(4) + iban.slice(0, 4)) {
    const n = c >= 'A' ? String(c.charCodeAt(0) - 55) : c
    for (const d of n) rest = (rest * 10 + Number(d)) % 97
  }
  return rest === 1
}

/** A BIC as `core` checks it: 8 or 11 letters and digits, its bank and its country in letters. */
export const BIC = /^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/
