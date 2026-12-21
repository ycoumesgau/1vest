// The pure part of Combobox (D0 v77): the search key, the order of the propositions and the
// communes as entries. No 'use client' here, so a server component can call them; the client
// module imports them from this file.
import type { Locale } from '@1vest/i18n'
import { fill, tx } from './core'

/** One entry of a Combobox's list (D0 v77). */
export type ComboEntry = {
  /** What the form keeps: a country's code, a commune's official code. */
  value: string
  /** What the list shows, and what is searched. */
  label: string
  /** The secondary text: a commune's department. */
  meta?: string
  /** What the field shows once chosen (« Saint-Julien (69) »); the label by default. */
  display?: string
  /** Common names that find it too: « USA » finds « États-Unis ». */
  aliases?: readonly string[]
  /** Its group in the « recherche » presentation (D0 v117): one of `search.groups`' keys. */
  group?: string
}

/**
 * The key a Combobox searches: no accents, lower case, a hyphen or an apostrophe read as a space,
 * one character for each of the text's, so a match's place in the key is its place in the text.
 */
export const comboKey = (text: string): string =>
  text
    .normalize('NFC')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[-'’]/g, ' ')

/**
 * Where a word of `label` starts with `query` (a key), or -1: « genev » in
 * « Saint-Julien-en-Genevois ».
 */
export function wordAt(label: string, query: string): number {
  const key = keyOf(label)
  for (let at = 0; at + query.length <= key.length; at++) {
    if ((at === 0 || key[at - 1] === ' ') && key.startsWith(query, at)) return at
  }
  return -1
}

// The keys of the labels already searched: a list of 35 000 communes is keyed once, not at each
// key pressed or each time the field is left. Bounded by the distinct labels the screens give.
const keys = new Map<string, string>()
/** `comboKey` of a label, kept once computed. */
export const keyOf = (label: string): string => {
  let key = keys.get(label)
  if (key === undefined) {
    key = comboKey(label)
    keys.set(label, key)
  }
  return key
}

/** A proposition: its entry and where the typed part starts in its label (-1: nothing bold). */
export type ComboMatch = { entry: ComboEntry; at: number }

/**
 * The propositions for a text, from a list in alphabetical order: the labels that start with it,
 * then those with another word that does, then those found by a common name. An empty text gives
 * the whole list, `first` on top (« Française », « France »).
 */
export function comboMatches(
  sorted: readonly ComboEntry[],
  text: string,
  first: readonly string[] = [],
): ComboMatch[] {
  const query = comboKey(text.trim())
  if (!query) {
    const top = first.flatMap((value) => sorted.filter((entry) => entry.value === value))
    return [...top, ...sorted.filter((entry) => !first.includes(entry.value))].map((entry) => ({
      entry,
      at: -1,
    }))
  }
  const starts: ComboMatch[] = []
  const words: ComboMatch[] = []
  const known: ComboMatch[] = []
  for (const entry of sorted) {
    const at = wordAt(entry.label, query)
    if (at === 0) starts.push({ entry, at })
    else if (at > 0) words.push({ entry, at })
    else if (entry.aliases?.some((alias) => wordAt(alias, query) >= 0))
      known.push({ entry, at: -1 })
  }
  return [...starts, ...words, ...known]
}

export const shownOf = (entry: ComboEntry): string => entry.display ?? entry.label

/** A commune of the official geographic code (Insee), as BirthPlace lists it. */
export type Commune = {
  /** The official code of the commune (« 69215 »), what the record keeps. */
  code: string
  name: string
  department: { code: string; name: string }
  /** A commune since merged: its name is still on the papers of people born before. */
  former?: boolean
}

export type BirthPlaceValue = {
  /** The country's value in `countries`. */
  country: string | null
  /** The commune's official code, in France. */
  commune: string | null
  /** The commune's department code, filled from the commune. */
  department: string | null
  /** The city, written freely, outside France. */
  city: string
}

/** « Rhône (69) »: a commune's department, as the list and the help say it. */
export const communeDepartment = (commune: Commune): string =>
  `${commune.department.name} (${commune.department.code})`

/**
 * The communes as a Combobox's entries: the department beside each, « Saint-Julien (69) » once
 * chosen.
 */
export const communeEntries = (communes: readonly Commune[], locale?: Locale): ComboEntry[] => {
  // The same list is made once per language: France chosen again does not remake 35 000 entries.
  const made = entriesMade.get(communes)?.get(locale ?? 'fr')
  if (made) return made
  const entries = communes.map((commune) => ({
    value: commune.code,
    label: commune.name,
    meta: commune.former
      ? fill(tx('ui.birth.former', locale), { department: communeDepartment(commune) })
      : communeDepartment(commune),
    display: `${commune.name} (${commune.department.code})`,
  }))
  const byLocale = entriesMade.get(communes) ?? new Map<string, ComboEntry[]>()
  byLocale.set(locale ?? 'fr', entries)
  entriesMade.set(communes, byLocale)
  return entries
}
const entriesMade = new WeakMap<readonly Commune[], Map<string, ComboEntry[]>>()
