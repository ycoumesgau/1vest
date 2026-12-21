import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readJson, root } from './helpers'

// Every term a screen marks has its entry in the lexicon, in French and English, with its short
// definition (#92, point 6): the help of a term, the lexicon panel and the assistant read the
// same entries of `core`'s seed, so a mark with no entry would show a help with nothing in it.

type Entry = { slug: string; terms: { fr: string; en: string }; short: { fr: string; en: string } }

const SOURCES = ['apps/investor/src', 'apps/partner/src', 'apps/backoffice/src', 'packages']

/** The source files of the screens, tests and fixtures left out. */
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (name === 'node_modules' || name === 'dist' || name === '.next') return []
    // A lint probe of another structure test (`helpers.ts`, `lint`) comes and goes meanwhile.
    if (name.startsWith('probe-')) return []
    if (statSync(path).isDirectory()) return files(path)
    return /\.tsx?$/.test(name) && !/\.(test|fixture)\.tsx?$/.test(name) ? [path] : []
  })
}

/** A fund page's facts name their term as `term: '…'`, which the page gives `Term` (INV-30, 31). */
const LISTS = ['apps/investor/src/lib/fund-page.ts']

/** The slugs a screen marks: `<Term slug="…">`; in a list of `LISTS`, `term: '…'` too. */
function markedSlugs(source: string, list = false): string[] {
  const found = [
    ...source.matchAll(/<Term\b[^>]*\bslug="([a-z0-9-]+)"/g),
    ...(list ? source.matchAll(/\bterm: '([a-z0-9-]+)'/g) : []),
  ]
  return found.map((m) => m[1] as string)
}

describe('the lexicon', () => {
  const entries = readJson<Entry[]>('apps/core/src/domain/seed/data/glossary.json')
  const bySlug = new Map(entries.map((e) => [e.slug, e]))

  it('reads the marks of a screen', () => {
    const source = '<Term slug="dpi" locale={l}>DPI</Term> { term: \'part\', label }'
    expect(markedSlugs(source)).toEqual(['dpi'])
    expect(markedSlugs(source, true)).toEqual(['dpi', 'part'])
  })

  it('has an entry, in both languages, for every term a screen marks', () => {
    const marked = new Map<string, string>()
    for (const dir of SOURCES)
      for (const file of files(join(root, dir)))
        for (const slug of markedSlugs(
          readFileSync(file, 'utf8'),
          LISTS.includes(relative(root, file)),
        ))
          marked.set(slug, relative(root, file))
    // The screens mark terms: an empty list would make this test vacuous.
    expect(marked.size).toBeGreaterThan(3)
    for (const [slug, file] of marked) {
      const entry = bySlug.get(slug)
      expect(entry !== undefined, `${slug} (${file}) has no entry`).toBe(true)
      for (const lang of ['fr', 'en'] as const) {
        expect(entry?.terms[lang].trim() !== '', `${slug}: term in ${lang}`).toBe(true)
        expect(entry?.short[lang].trim() !== '', `${slug}: short in ${lang}`).toBe(true)
      }
    }
  })
})
