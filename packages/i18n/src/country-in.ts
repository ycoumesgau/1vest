import { en } from './en'
import { fr, type MessageKey } from './fr'

type Locale = 'fr' | 'en'
const catalogue = (locale: Locale): Readonly<Record<MessageKey, string>> =>
  locale === 'en' ? en : fr

/*
 * « en France », « au Portugal », « aux États-Unis », « à Malte » (D1 INV-44: « Votre numéro fiscal
 * en France », « Pourquoi n'avez-vous pas de numéro fiscal en Belgique ? »). French takes the
 * country's gender, number and article; the default reads the name (a vowel or a final « e »:
 * « en », else « au »), the lists below hold the countries Insee's list names otherwise.
 */

/** Plural names: « aux Pays-Bas ». */
const AUX = new Set([
  'AE',
  'BS',
  'FJ',
  'GI',
  'KI',
  'KM',
  'MV',
  'NL',
  'PH',
  'PW',
  'SC',
  'SH',
  'TO',
  'TV',
  'US',
  'WS',
])
/** Archipelagos Insee names without « îles »: « aux îles Cook ». */
const AUX_ISLES = new Set(['AX', 'CK', 'FO', 'MH', 'PN', 'SB'])
/** Islands and city-states, without an article: « à Malte ». */
const A = new Set([
  'AG',
  'AW',
  'BH',
  'BQ',
  'CU',
  'CW',
  'CY',
  'DJ',
  'HK',
  'KN',
  'LC',
  'MC',
  'MG',
  'MO',
  'MT',
  'MU',
  'NR',
  'NU',
  'OM',
  'SG',
  'SM',
  'ST',
  'SX',
  'TT',
  'TW',
  'VC',
])
/** Islands with their article: « à la Barbade ». */
const A_LA = new Set(['BB', 'DM', 'GD'])
/** Masculine though the name ends in « e »: « au Mexique ». */
const AU = new Set(['BZ', 'KH', 'MX', 'MZ', 'SR', 'ZW'])
/** Feminine though the name does not end in « e », or a mute « h »: « en Corée du Sud ». */
const EN = new Set(['GW', 'HT', 'KP', 'KR'])

/** English names that take « the »: « in the United States », « in the Cook Islands ». */
const THE = /^(United |Central African|Czech Republic)|(Islands|Republic|Territory|Emirates)$/
const THE_NAMES = new Set([
  'Bahamas',
  'Comoros',
  'Gambia',
  'Maldives',
  'Netherlands',
  'Philippines',
  'Seychelles',
])

/** How a country is named in a sentence: its article, from its ISO code and its shown name. */
function kindOf(iso2: string, name: string, locale: Locale): string {
  if (locale === 'en') return THE.test(name) || THE_NAMES.has(name) ? 'the' : 'plain'
  if (AUX.has(iso2)) return 'aux'
  if (AUX_ISLES.has(iso2)) return 'aux_isles'
  if (A.has(iso2)) return 'a'
  if (A_LA.has(iso2)) return 'a_la'
  if (AU.has(iso2)) return 'au'
  if (EN.has(iso2)) return 'en'
  const bare = name.normalize('NFD').replace(/\p{Diacritic}/gu, '')
  return /^[aeiouy]/i.test(bare) || /e$/.test(bare) ? 'en' : 'au'
}

const form = (key: string, name: string, locale: Locale) =>
  catalogue(locale)[key as MessageKey].replace('{{name}}', name)

/** « en Belgique », « in Belgium »: where a country is, from its ISO code and its shown name. */
export function inCountry(iso2: string, name: string, locale: Locale): string {
  return form(`inv.country.in.${kindOf(iso2, name, locale)}`, name, locale)
}

/**
 * « la Belgique », « le Portugal », « l'Italie », « les Pays-Bas », « Malte »; « Belgium », « the
 * Netherlands »: a country named as the subject of a sentence (D1's update, INV-100; D3 v132
 * `BO-21-saisir-fiscal-pays`: « La Belgique n'est pas le pays de son adresse fiscale »).
 */
export function theCountry(iso2: string, name: string, locale: Locale): string {
  const form = (kind: string) =>
    catalogue(locale)[`inv.country.the.${kind}` as MessageKey].replace('{{name}}', name)
  if (locale === 'en') return form(THE.test(name) || THE_NAMES.has(name) ? 'the' : 'plain')
  if (AUX.has(iso2)) return form('les')
  if (AUX_ISLES.has(iso2)) return form('les').replace(name, `îles ${name}`)
  if (A.has(iso2)) return form('bare')
  if (A_LA.has(iso2) || EN.has(iso2)) return form('la')
  const bare = name.normalize('NFD').replace(/\p{Diacritic}/gu, '')
  if (/^[aeiouy]/i.test(bare)) return form('l')
  if (AU.has(iso2)) return form('le')
  return form(/e$/.test(bare) ? 'la' : 'le')
}

/** Whether a country named as a subject takes a plural verb: « les Pays-Bas ne sont pas … ». */
export function pluralCountry(iso2: string, locale: Locale): boolean {
  return locale === 'fr' && (AUX.has(iso2) || AUX_ISLES.has(iso2))
}
