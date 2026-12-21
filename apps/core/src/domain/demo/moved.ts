import { countryOf } from '@1vest/places'

/**
 * Where the client of J6 « Déclarer un déménagement » moves (S-E): an invented street in a real
 * city of the country they declared, which the guide's proof of address bears (« Déposer
 * l'exemple », D0 v120) and the reading of it proposes. Rule 9: no real address, the street is
 * the demonstration's. A country outside the table: its name as the city, for the visitor to
 * correct.
 */
export type MovedAddress = { line1: string; postalCode: string; city: string; country: string }

const MOVES: Readonly<Record<string, Omit<MovedAddress, 'country'>>> = {
  LU: { line1: '14, rue de la Démonstration', postalCode: 'L-1450', city: 'Luxembourg' },
  BE: { line1: '27, avenue de la Démonstration', postalCode: '1050', city: 'Bruxelles' },
  CH: { line1: '9, chemin de la Démonstration', postalCode: '1205', city: 'Genève' },
  DE: { line1: 'Demonstrationsstraße 12', postalCode: '10115', city: 'Berlin' },
  ES: { line1: 'Calle de la Demostración 8', postalCode: '28001', city: 'Madrid' },
  IT: { line1: 'Via della Dimostrazione 5', postalCode: '20121', city: 'Milano' },
  PT: { line1: 'Rua da Demonstração 21', postalCode: '1200-001', city: 'Lisboa' },
  NL: { line1: 'Demonstratiestraat 3', postalCode: '1012 AB', city: 'Amsterdam' },
  MC: { line1: '6, boulevard de la Démonstration', postalCode: '98000', city: 'Monaco' },
}

export function movedAddress(country: string): MovedAddress {
  const known = MOVES[country]
  if (known) return { ...known, country }
  return {
    line1: '1, rue de la Démonstration',
    postalCode: '',
    city: countryOf(country)?.name ?? country,
    country,
  }
}

/**
 * The tax identification number the guide's example gives in the new country (« Remplir avec un
 * exemple », INV-106's tax block): visibly fictitious, as the IBAN is (rule 9), its zeros saying
 * so. France asks thirteen digits; no other country's format is checked (`files/fields.ts`).
 */
export const movedTin = (country: string) =>
  country === 'FR' ? '0000000000017' : `${country}0000000000017`
