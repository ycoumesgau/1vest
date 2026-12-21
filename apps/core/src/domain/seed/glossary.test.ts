import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * The lexicon's entries (foundations 3.1, issue #92), as `core` seeds them into its CMS: one
 * source for the help of a term, the lexicon panel and the assistant's `explain_term`.
 */
type Text = { fr: string; en: string }
type Entry = {
  slug: string
  terms: Text
  aliases: { fr: string[]; en: string[] }
  short: Text
  long: Text | null
  related: string[]
  audiences: string[]
  source: { title: string; url: string | null; date: string } | null
  compliance: boolean
}

const entries = JSON.parse(
  readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), 'data', 'glossary.json'),
    'utf8',
  ),
) as Entry[]
const slugs = entries.map((e) => e.slug)

/** Foundations 3.1, « First entries »: the terms the designs mark, by their slug. */
const FIRST = [
  ...['dpi', 'rvpi', 'multiple', 'valeur-liquidative', 'rendement-annuel-net', 'verse'],
  ...['distribue', 'valeur-restante', 'appel-de-fonds', 'distribution', 'rachat'],
  ...['centralisation', 'date-de-prise-en-compte', 'part', 'frais-d-entree', 'frais-de-gestion'],
  ...['retrocession', 'dic', 'indicateur-de-risque', 'fonds-evergreen', 'fonds-ferme'],
  ...['duree-de-blocage', 'duree-de-placement-recommandee', 'engagement'],
  ...['mandat-de-prelevement', 'beneficiaire-effectif', 'nominatif-pur', 'fcpr', 'eltif'],
]

const filled = (text: Text | null | undefined) =>
  Boolean(text && text.fr.trim() !== '' && text.en.trim() !== '')
/**
 * The sentences of a text: a stop (« . », « ! », « ? », « … »), then a space, a closing quote or
 * its end. « 0,5x », « 1.5x » and « n° » are not stops.
 */
const sentences = (text: string) =>
  text.split(/[.!?…](?:[\s»”’]|$)/u).filter((s) => s.trim() !== '')
/** The words of a sentence: what holds a letter or a digit (« : » after a no-break space is not). */
const words = (sentence: string) => sentence.split(/\s+/u).filter((w) => /[\p{L}\p{N}]/u.test(w))
const isText = (v: unknown) =>
  typeof v === 'object' &&
  v !== null &&
  Object.keys(v).sort().join() === 'en,fr' &&
  Object.values(v).every((x) => typeof x === 'string')
const isStrings = (v: unknown) =>
  Array.isArray(v) && v.every((x) => typeof x === 'string' && x.trim() !== '')
/** A day that exists: « 2026-02-30 » does not survive the round trip. */
const isDay = (day: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(day) &&
  !Number.isNaN(Date.parse(day)) &&
  new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) === day
/** A legal text or a fund's regulations: the entry goes past compliance before a real use (#92). */
const REGULATED = ['Code monétaire', 'Règlement (UE)', 'Règlement délégué', 'Règlement du FCPR']
const KEYS = 'aliases,audiences,compliance,long,related,short,slug,source,terms'

describe('glossary.json', () => {
  it('gives every entry the shape core seeds, no key more or less', () => {
    for (const e of entries as unknown as Record<string, unknown>[]) {
      const slug = String(e.slug)
      expect(Object.keys(e).sort().join(), slug).toBe(KEYS)
      expect(
        [
          typeof e.slug === 'string',
          isText(e.terms),
          typeof e.aliases === 'object' &&
            e.aliases !== null &&
            Object.keys(e.aliases).sort().join() === 'en,fr' &&
            Object.values(e.aliases).every(isStrings),
          isText(e.short),
          e.long === null || isText(e.long),
          isStrings(e.related),
          isStrings(e.audiences),
          typeof e.compliance === 'boolean',
        ],
        slug,
      ).toEqual([true, true, true, true, true, true, true, true])
      const source = e.source as Record<string, unknown> | null
      expect(
        source === null ||
          (Object.keys(source).sort().join() === 'date,title,url' &&
            typeof source.title === 'string' &&
            typeof source.date === 'string' &&
            (source.url === null || typeof source.url === 'string')),
        slug,
      ).toBe(true)
    }
  })

  it('holds every first entry of foundations 3.1, each slug once', () => {
    expect(new Set(slugs).size).toBe(slugs.length)
    expect(FIRST.filter((slug) => !slugs.includes(slug))).toEqual([])
    expect(slugs.filter((slug) => !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug))).toEqual([])
  })

  it('gives each term and its short definition in both languages, in two sentences and 240 characters at most', () => {
    for (const e of entries) {
      expect([filled(e.terms), filled(e.short)], e.slug).toEqual([true, true])
      expect(e.long === null || filled(e.long), e.slug).toBe(true)
      for (const l of ['fr', 'en'] as const) {
        expect(sentences(e.short[l]).length <= 2, `${e.slug} ${l}`).toBe(true)
        // The help of a term holds 240 characters (the kit's TermHelp).
        expect(e.short[l].length <= 240, `${e.slug} ${l} ${e.short[l].length}`).toBe(true)
      }
    }
  })

  it('writes sentences of 20 words at most (brand guide, 2.1)', () => {
    for (const e of entries) {
      for (const text of [e.short, e.long]) {
        if (!text) continue
        for (const l of ['fr', 'en'] as const) {
          const long = sentences(text[l]).filter((s) => words(s).length > 20)
          expect(long, `${e.slug} ${l}`).toEqual([])
        }
      }
    }
  })

  it('names a term or an alias in one entry only, in each language', () => {
    for (const l of ['fr', 'en'] as const) {
      const seen = new Map<string, string>()
      const shared: string[] = []
      for (const e of entries) {
        for (const name of new Set([e.terms[l], ...e.aliases[l]].map((n) => n.toLowerCase()))) {
          const other = seen.get(name)
          if (other) shared.push(`${l} « ${name} »: ${other}, ${e.slug}`)
          seen.set(name, e.slug)
        }
      }
      expect(shared).toEqual([])
    }
  })

  it('links only to its own entries, and opens each to a known audience', () => {
    for (const e of entries) {
      expect(
        e.related.filter((r) => r === e.slug || !slugs.includes(r)),
        e.slug,
      ).toEqual([])
      expect(e.audiences.length > 0, e.slug).toBe(true)
      expect(new Set(e.audiences).size, e.slug).toBe(e.audiences.length)
      expect(
        e.audiences.filter((a) => !['investor', 'partner', 'backoffice'].includes(a)),
        e.slug,
      ).toEqual([])
    }
  })

  it('dates its source, and points to it by a secure link when it has one', () => {
    for (const e of entries) {
      expect('source' in e, e.slug).toBe(true)
      if (!e.source) continue
      expect(e.source.title.trim() !== '', e.slug).toBe(true)
      expect(isDay(e.source.date), `${e.slug} ${e.source.date}`).toBe(true)
      expect(e.source.url === null || e.source.url.startsWith('https://'), e.slug).toBe(true)
    }
  })

  it('marks for compliance exactly the entries that rest on a legal text or a fund’s regulations', () => {
    for (const e of entries) {
      const regulated = Boolean(e.source && REGULATED.some((p) => e.source?.title.startsWith(p)))
      expect(e.compliance, e.slug).toBe(regulated)
    }
  })
})
