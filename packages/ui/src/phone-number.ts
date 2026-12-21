// The pure part of PhoneField (D0 v114, #620): the countries and their codes, what a typed or
// pasted number means, the number `core` takes (`+` then 6 to 15 digits), the check and its
// message. No 'use client' here: a server action checks a posted number with the same functions
// as the field. Parsing and validation are `libphonenumber-js`, « mobile » data (a mobile number
// is what the field asks for); a national number is never used to guess a country.
import { defaultLocale, type Locale, theCountry } from '@1vest/i18n'
import examples from 'libphonenumber-js/examples.mobile.json'
import {
  type CountryCode,
  getCountries,
  getCountryCallingCode,
  getExampleNumber,
  parsePhoneNumberFromString,
} from 'libphonenumber-js/mobile'
import { type ComboEntry, comboKey, comboMatches } from './combo'
import { fill, ofName, tx } from './core'

/** A country or territory with a code of its own in the list (La Réunion +262, Guadeloupe +590). */
export type PhoneCountry = {
  /** The ISO 3166 code, « FR »: what the button shows and what the field keeps. */
  iso: string
  /** The calling code with its plus, « +33 ». */
  dial: string
  /** The name in the interface's language. */
  name: string
}

/** What the person sees in the field: the chosen country and the number as they wrote it. */
export type PhoneValue = { country: string; text: string }

/** France, the country the field starts on. */
export const PHONE_DEFAULT = 'FR'

/** « Les plus courants » (D0 v114), in this order: the usual neighbours of France. */
export const PHONE_COMMON = ['FR', 'BE', 'CH', 'LU', 'MC', 'DE', 'ES', 'IT', 'GB'] as const

const dialOf = (iso: string): string => getCountryCallingCode(iso as CountryCode)

const made = new Map<Locale, PhoneCountry[]>()
/** Every country and territory with its code, in the alphabetical order of `locale`. */
export function phoneCountries(locale: Locale = defaultLocale): readonly PhoneCountry[] {
  const known = made.get(locale)
  if (known) return known
  const names = new Intl.DisplayNames([locale], { type: 'region' })
  const order = new Intl.Collator(locale, { sensitivity: 'base' })
  const list = getCountries()
    .map((iso) => ({ iso, dial: `+${dialOf(iso)}`, name: names.of(iso) ?? iso }))
    .sort((a, b) => order.compare(a.name, b.name) || a.iso.localeCompare(b.iso))
  made.set(locale, list)
  return list
}

const byCode = new Map<string, string[]>()
/** The countries a calling code serves (« 1 »: Canada, the United States, … ), by ISO code. */
const countriesOf = (code: string): readonly string[] => {
  if (byCode.size === 0) {
    for (const iso of getCountries()) {
      const key = dialOf(iso)
      byCode.set(key, [...(byCode.get(key) ?? []), iso])
    }
  }
  return byCode.get(code) ?? []
}

/** The country of an ISO code, in `locale`; France when the code is unknown. */
export function phoneCountry(iso: string, locale: Locale = defaultLocale): PhoneCountry {
  const list = phoneCountries(locale)
  return (
    list.find((country) => country.iso === iso) ??
    (list.find((country) => country.iso === PHONE_DEFAULT) as PhoneCountry)
  )
}

const digitsOf = (text: string): string => text.replace(/\D/g, '')

/**
 * What a number typed or pasted with its country code says: « +32 475 12 34 56 », « 0032 475… »
 * or « +33 (0)6… » give the code and the rest as written (« 475 12 34 56 », « 6… »). The calling
 * codes are a prefix code, so the first digits name the code with no doubt. Null for a text that
 * does not start with « + » or « 00 », or whose digits are no calling code (yet).
 */
export function readInternational(text: string): { code: string; rest: string } | null {
  const typed = text.trim()
  const body = typed.startsWith('+')
    ? typed.slice(1)
    : typed.startsWith('00')
      ? typed.slice(2)
      : null
  if (body === null) return null
  const digits = digitsOf(body)
  const length = [1, 2, 3].find((size) => countriesOf(digits.slice(0, size)).length > 0)
  if (!length) return null
  // The rest keeps how the person wrote it: the code's digits go, the separators after them too.
  let seen = 0
  let at = 0
  while (at < body.length && seen < length) {
    if (/\d/.test(body[at] as string)) seen++
    at++
  }
  const rest = body
    .slice(at)
    .replace(/^[\s.\-)]*(\(0\))?[\s.-]*/, '')
    .trim()
  return { code: digits.slice(0, length), rest }
}

/**
 * The country such a number is of, when it can be told: the only country of its code, or the one
 * the number's own digits name (« +1 604… » is Canada). Null while a code serves several countries
 * and the number does not tell them apart; `countryOfCode` then chooses.
 */
export function countryOfNumber(code: string, rest: string): string | null {
  const countries = countriesOf(code)
  if (countries.length === 1) return countries[0] as string
  const parsed = parsePhoneNumberFromString(`+${code}${digitsOf(rest)}`)
  return parsed?.country && countries.includes(parsed.country) ? parsed.country : null
}

/**
 * The country for a code that serves several: the one already chosen if it is of that code, else
 * the first in the alphabetical order of `locale`.
 */
export function countryOfCode(
  code: string,
  current: string,
  locale: Locale = defaultLocale,
): string {
  const countries = countriesOf(code)
  if (countries.includes(current)) return current
  return (
    phoneCountries(locale).find((country) => countries.includes(country.iso))?.iso ?? PHONE_DEFAULT
  )
}

/**
 * The value a number gives, from what is known of it: an international number (« +32 475… ») sets
 * its own country and loses its code; a number written nationally keeps `country` and its text.
 * The consumer's initial value, a pasted text, a posted field.
 */
export function phoneValueOf(
  raw: string,
  country: string = PHONE_DEFAULT,
  locale: Locale = defaultLocale,
): PhoneValue {
  const read = readInternational(raw)
  if (!read) return { country, text: raw.trim() }
  const iso = countryOfNumber(read.code, read.rest) ?? countryOfCode(read.code, country, locale)
  // A number as `core` keeps it (« +33627500970 ») comes back spaced as people read it; one
  // written by a person keeps their writing.
  const spaced = /^\+\d+$/.test(raw.trim()) ? phoneDisplay({ country: iso, text: raw.trim() }) : ''
  return { country: iso, text: spaced && !spaced.startsWith('+') ? spaced : read.rest }
}

/** A number for `core`: `+`, the country's code, the digits without the national 0 (or ''). */
export function phoneNumberOf(value: PhoneValue): string {
  const digits = digitsOf(value.text)
  if (!digits) return ''
  const typed = value.text.trim()
  const parsed = parsePhoneNumberFromString(typed, value.country as CountryCode)
  if (parsed?.isPossible()) return parsed.number
  // Too short to be read as a number: what was typed, the national 0 off.
  if (typed.startsWith('+')) return `+${digits}`
  if (typed.startsWith('00')) return `+${digits.slice(2)}`
  return `+${dialOf(value.country)}${digits.replace(/^0/, '')}`
}

/**
 * The number as a read-only field shows it (D0 v114): in the international way, without the code
 * and the national 0 (« 6 27 50 09 70 »); what was typed when it cannot be read as a number.
 */
export function phoneDisplay(value: PhoneValue): string {
  const parsed = parsePhoneNumberFromString(value.text.trim(), value.country as CountryCode)
  if (!parsed?.isPossible()) return value.text.trim()
  return parsed.formatInternational().slice(`+${parsed.countryCallingCode}`.length).trim()
}

/**
 * The French mobiles the demo's invented people have (`06 39 98 xx xx`, the range kept for
 * fiction, `core`'s seed and the design's frames). `libphonenumber-js` places « 639 » in Mayotte
 * (+262), so under France it reads them as invalid: the check lets them through, and only them.
 */
const FICTION = /^\+3363998\d{4}$/

/** What is wrong with a number: nothing typed (when it is required) or not a mobile of the country. */
export type PhoneProblem = 'empty' | 'invalid'

/**
 * Whether the number is one of the country: a mobile number `libphonenumber-js` reads as valid,
 * under the chosen country's code. Empty is fine unless `required`.
 */
export function phoneProblem(value: PhoneValue, required = true): PhoneProblem | null {
  if (!digitsOf(value.text)) return required ? 'empty' : null
  if (value.country === 'FR' && FICTION.test(phoneNumberOf(value))) return null
  const parsed = parsePhoneNumberFromString(value.text.trim(), value.country as CountryCode)
  return parsed?.isValid() && parsed.countryCallingCode === dialOf(value.country) ? null : 'invalid'
}

/** The example of a country, written as people write it there (« 06 12 34 56 78 »). */
export function phoneExample(iso: string): string {
  const example = getExampleNumber(iso as CountryCode, examples)
  return example ? example.formatNational() : ''
}

const FR_ARTICLE = /^(Les|Le|La|L[’'])\s?/

/**
 * « de France », « du Portugal », « des Pays-Bas », « d’Italie », « for France », « for the
 * Netherlands »: a country after « un mobile … ».
 */
export function ofCountry(country: PhoneCountry, locale: Locale = defaultLocale): string {
  if (locale === 'en')
    return `for ${theCountry(country.iso, country.name, 'en').replace(/^The\b/, 'the')}`
  // A name that carries its article (« La Réunion »): « de La Réunion », « du … », « des … ».
  const own = FR_ARTICLE.exec(country.name)
  if (own) {
    const article = (own[1] as string).toLowerCase()
    const bare = country.name.slice(own[0].length)
    return article === 'les'
      ? `des ${bare}`
      : article === 'le'
        ? `du ${bare}`
        : `de ${country.name}`
  }
  const the = theCountry(country.iso, country.name, 'fr')
  if (/^les\s/i.test(the)) return `des ${country.name}`
  if (/^le\s/i.test(the)) return `du ${country.name}`
  return ofName(country.name, 'fr')
}

/** The message of a problem, with the example of the chosen country (D0 v114's texts). */
export function phoneMessage(
  problem: PhoneProblem,
  country: string,
  locale: Locale = defaultLocale,
): string {
  if (problem === 'empty') return tx('ui.phone.error.empty', locale)
  const chosen = phoneCountry(country, locale)
  return fill(tx('ui.phone.error.invalid', locale), {
    of: ofCountry(chosen, locale),
    code: chosen.dial,
    example: phoneExample(chosen.iso),
  })
}

/** One line for a country in the list: its name, its code beside. */
export function phoneEntries(
  countries: readonly PhoneCountry[],
): (ComboEntry & { dial: string })[] {
  return countries.map((country) => ({
    value: country.iso,
    label: country.name,
    meta: country.dial,
    dial: country.dial,
  }))
}

/** A proposition of the list: the country, and what to show in bold (the name's start or the code's). */
export type PhoneMatch = { country: PhoneCountry; name: number; dial: number }

/**
 * The countries a search finds. A text that starts with « + », « 00 » or a digit searches the
 * codes (« +32 », « 32 », « 0032 »: the codes that start so, the typed part in bold); any other
 * searches the names, accents and capitals aside, from the start of each word (« reu » finds
 * « La Réunion »). Empty gives `null`: the list is « Les plus courants », then every country.
 */
export function searchPhoneCountries(
  countries: readonly PhoneCountry[],
  text: string,
): PhoneMatch[] | null {
  const typed = text.trim()
  if (!typed) return null
  if (/^(\+|00|\d)/.test(typed)) {
    const digits = digitsOf(typed.replace(/^(\+|00)/, ''))
    if (!digits) return countries.map((country) => ({ country, name: -1, dial: 0 }))
    const shown = 1 + digits.length
    return countries
      .filter((country) => country.dial.slice(1).startsWith(digits))
      .sort((a, b) => a.dial.length - b.dial.length)
      .map((country) => ({ country, name: -1, dial: shown }))
  }
  const found = comboMatches(phoneEntries(countries), typed)
  return found.map((match) => ({
    country: countries.find((country) => country.iso === match.entry.value) as PhoneCountry,
    name: match.at,
    dial: 0,
  }))
}

/** The length of the typed part in a name, for the bold: letters only, as the search keys it. */
export const typedLength = (text: string): number => comboKey(text.trim()).length
