import { type Commune, communeNamed, compactIban } from '@1vest/places'

/**
 * What `core` read on the piece of a step of PAR-24 (#933), in the block's shape, turned into the
 * values of the step's fields as the adviser types them (« 22/07/1984 », the IBAN by fours, the
 * birth place as the form posts it). A value the engine was not sure of is not there.
 */
type Read = Record<string, string | null | undefined>

/** A day `YYYY-MM-DD` read, as the fields write it (« 22/07/1984 »). */
export const frenchDayOf = (iso: string | null | undefined) => {
  const m = iso ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso) : null
  return m ? `${m[3]}/${m[2]}/${m[1]}` : undefined
}

/** The birth place as the form posts it, its keys always in one order. */
export const placeText = (v: {
  country?: string | null
  commune?: string | null
  department?: string | null
  city?: string | null
}) =>
  JSON.stringify({
    country: v.country ?? null,
    commune: v.commune ?? null,
    department: v.department ?? null,
    city: v.city ?? '',
  })

const given = <K extends string>(pairs: readonly (readonly [K, string | null | undefined])[]) => {
  const values: Partial<Record<K, string>> = {}
  for (const [k, v] of pairs) if (v) values[k] = v
  return values
}

/** Step 1: the identity piece; in France, the commune whose name was read when one alone bears it. */
export function identityRead(r: Read, communes: readonly Commune[]) {
  const commune = r.birthCountry === 'FR' ? communeNamed(r.birthPlace ?? '', communes) : undefined
  return given([
    ['docType', r.type],
    ['docNumber', r.number],
    ['docCountry', r.issuingCountry],
    ['issuedOn', frenchDayOf(r.issuedOn)],
    ['expiresOn', frenchDayOf(r.expiresOn)],
    ['civility', r.civility],
    ['lastName', r.lastName],
    ['firstNames', r.firstNames],
    ['birthDate', frenchDayOf(r.birthDate)],
    ['nationality', r.nationality],
    [
      'birthPlace',
      // In France, only a commune found: the country alone would mark as read a place half given.
      r.birthCountry && (r.birthCountry !== 'FR' || commune)
        ? placeText({
            country: r.birthCountry,
            commune: commune?.code ?? null,
            department: commune?.department.code ?? null,
            city: r.birthCountry === 'FR' ? '' : (r.birthPlace ?? ''),
          })
        : null,
    ],
  ] as const)
}

/** Step 2: the proof of address; a kind of proof the step does not offer is left to choose. */
export function contactRead(r: Read, proofTypes: readonly string[]) {
  return given([
    ['line1', r.line1],
    ['line2', r.line2],
    ['postalCode', r.postalCode],
    ['city', r.city],
    ['country', r.country],
    ['proofType', r.type && proofTypes.includes(r.type) ? r.type : null],
    ['proofDate', frenchDayOf(r.date)],
  ] as const)
}

/** Step 5: the RIB, its IBAN by fours; the BIC stays `core`'s, derived from the IBAN. */
export function bankRead(r: Read) {
  return given([
    [
      'iban',
      r.iban
        ? compactIban(r.iban)
            .replace(/(.{4})/g, '$1 ')
            .trim()
        : null,
    ],
    ['accountHolder', r.accountHolder],
  ] as const)
}
