import countriesFile from '../data/countries.json'
import nationalitiesFile from '../data/nationalities.json'

export { BIC, compactIban, ibanValid } from './iban'

/**
 * Places of the official geographic code of Insee (« Code officiel géographique », millésime
 * 2026; investor PRD 1.14, issue #124): the countries and the nationalities here, the communes in
 * `./communes`, which a portal loads only on the step that asks for a place of birth
 * (`loadCommunes`). Beside them, the professions a portal offers for an occupation (INV-43),
 * loaded apart too (`loadProfessions`).
 */

/** A commune of the official geographic code, the shape the kit's `BirthPlace` lists. */
export type Commune = {
  /** The official code of the commune (« 69215 »), what the record keeps. */
  code: string
  name: string
  department: { code: string; name: string }
  /** A commune since merged or deleted: its name is still on the papers of people born there. */
  former?: boolean
}

const fold = (v: string) =>
  v
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .toLowerCase()

/**
 * The commune a name read on a document designates, when one alone bears it (a current one before
 * a former), accents, case and dashes aside; none when the name is shared or unknown.
 */
export function communeNamed(name: string, communes: readonly Commune[]): Commune | undefined {
  const named = name.trim() ? communes.filter((c) => fold(c.name) === fold(name)) : []
  const current = named.filter((c) => !c.former)
  return current.length === 1 ? current[0] : named.length === 1 ? named[0] : undefined
}

/**
 * A country, or a territory with an ISO code of its own (Kosovo: « XK »): its ISO code, Insee's
 * code and its French name.
 */
export type Country = { iso2: string; insee: string; name: string }

export const COUNTRIES: readonly Country[] = (
  countriesFile.countries as [string, string, string][]
).map(([iso2, insee, name]) => ({ iso2, insee, name }))

const byIso = new Map(COUNTRIES.map((c) => [c.iso2, c]))

/** The country of an ISO code (« FR »), or undefined when the list holds none. */
export const countryOf = (iso2: string): Country | undefined => byIso.get(iso2)

/** The communes, loaded apart: about a megabyte the other pages never fetch. */
export const loadCommunes = async (): Promise<readonly Commune[]> =>
  (await import('./communes')).COMMUNES

/**
 * The nationality of a country or territory the core takes (INV-41, « one or more countries »),
 * as a list offers it: the adjective of Annex A5 of the European Union's Interinstitutional
 * Style Guide, in the feminine in French (« nationalité française ») with the masculine to search
 * by (« Français »), or the country's name where Annex A5 gives no adjective (« Corée du Sud »).
 * The record keeps the ISO code (`scripts/lists.mjs`).
 */
export type Nationality = { iso2: string; fr: string; frMasculine: string; en: string }

export const NATIONALITIES: readonly Nationality[] = (
  nationalitiesFile.nationalities as [string, string, string, string?][]
).map(([iso2, fr, en, frMasculine]) => ({ iso2, fr, frMasculine: frMasculine ?? fr, en }))

const nationalityByIso = new Map(NATIONALITIES.map((n) => [n.iso2, n]))

/** The nationality of an ISO code (« FR »), or undefined for a code the list does not hold. */
export const nationalityOf = (iso2: string): Nationality | undefined => nationalityByIso.get(iso2)

/**
 * A profession as a list offers it for the occupation (INV-43): in French, Insee's label of the
 * PCS 2020 in the masculine and the feminine (one form when both are the same); in English, an
 * occupation of ISCO-08. The field stays free text: a list only suggests.
 */
export type Profession = { masculine: string; feminine: string }

/** The professions in one language, loaded apart: about 330 KB in French, 45 KB in English. */
export async function loadProfessions(language: 'fr'): Promise<readonly Profession[]>
export async function loadProfessions(language: 'en'): Promise<readonly string[]>
export async function loadProfessions(
  language: 'fr' | 'en',
): Promise<readonly Profession[] | readonly string[]> {
  const lists = await import('./professions')
  return language === 'fr' ? lists.PROFESSIONS_FR : lists.PROFESSIONS_EN
}
export { EU_HIGH_RISK } from './eu-high-risk'
