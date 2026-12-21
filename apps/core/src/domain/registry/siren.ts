/**
 * A SIREN, the nine digits INSEE gives a company, whose last is a Luhn check digit. The demo's
 * companies carry a « SIREN (fictif) » chosen to fail that check, so that it is no company's
 * (rule 9; `seed/people.ts`): a number that fails it is answered by the demo, one that passes it
 * by the public register, read only.
 */
export const sirenOf = (value: string): string | null => {
  const digits = value.replace(/[\s.  -]/g, '')
  return /^\d{9}$/.test(digits) ? digits : null
}

/** Whether nine digits pass the Luhn check, as every real SIREN does. */
export function luhnValid(digits: string): boolean {
  let sum = 0
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i])
    if (i % 2 === 1) {
      d *= 2
      if (d > 9) d -= 9
    }
    sum += d
  }
  return sum % 10 === 0
}

/** Nine digits no real company can hold: the demo's fictitious numbers. */
export const fictitiousSiren = (siren: string): boolean => !luhnValid(siren)
