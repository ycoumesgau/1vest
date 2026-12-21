// Writes `data/nationalities.json` and the professions (`data/professions-fr.json`,
// `data/professions-en.json`) from official lists. Run by hand when a source is updated
// (`pnpm --filter @1vest/places generate`); never in CI, which reads the files.
//
// - Nationalities: the adjectives of Annex A5 of the Interinstitutional Style Guide (Publications
//   Office of the European Union), in French (feminine, and masculine to search by) and in
//   English, for each country and territory of `data/countries.json`. Annex A5 gives some no
//   adjective, only « de la République de Corée »: those are named by the country (Insee's
//   French name, Annex A5's English one, the runtime's for those Annex A5 does not list, such
//   as Kosovo and Palestine).
// - Professions in French: Insee's list of profession labels of the PCS 2020, in its masculine
//   and feminine forms, the list Insee's own surveys offer.
// - Professions in English: the occupations ISCO-08 gives as examples of its unit groups
//   (International Labour Organization), Insee publishing no English list.
import { readFileSync, writeFileSync } from 'node:fs'
import { inflateRawSync } from 'node:zlib'

const SOURCES = {
  a5: (lang) =>
    `https://style-guide.europa.eu/o/opportal-service/isg?resource=${lang}/annex-a5-list-countries-territories-currencies.html`,
  pcs: 'https://www.insee.fr/fr/statistiques/fichier/6450559/G24_Liste_libelles_professions_2027.zip',
  isco: 'https://www.ilo.org/ilostat-files/ISCO/newdocs-08-2021/ISCO-08/ISCO-08%20EN%20Structure%20and%20definitions.xlsx',
}

const get = async (url) => {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url}: ${response.status}`)
  return Buffer.from(await response.arrayBuffer())
}

/** The files of a zip archive (an .xlsx is one), by name. */
function unzip(buffer) {
  let end = buffer.length - 22
  while (end >= 0 && buffer.readUInt32LE(end) !== 0x06054b50) end--
  if (end < 0) throw new Error('not a zip archive')
  const count = buffer.readUInt16LE(end + 10)
  let at = buffer.readUInt32LE(end + 16)
  const files = new Map()
  for (let i = 0; i < count; i++) {
    const method = buffer.readUInt16LE(at + 10)
    const size = buffer.readUInt32LE(at + 20)
    const nameLength = buffer.readUInt16LE(at + 28)
    const extra = buffer.readUInt16LE(at + 30)
    const comment = buffer.readUInt16LE(at + 32)
    const local = buffer.readUInt32LE(at + 42)
    const name = buffer.subarray(at + 46, at + 46 + nameLength).toString('latin1')
    const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28)
    const data = buffer.subarray(start, start + size)
    files.set(name, method === 0 ? data : inflateRawSync(data))
    at += 46 + nameLength + extra + comment
  }
  return files
}

const decode = (s) =>
  s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(Number.parseInt(n, 16)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
const text = (html) =>
  decode(html.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()

/** The rows of Annex A5 that carry a country code, by code (« EL » and « UK » made ISO). */
async function annexA5(lang, codeColumn) {
  const html = (await get(SOURCES.a5(lang))).toString('utf8')
  const rows = new Map()
  for (const [, row] of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const cells = [...row.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map(([, c]) => text(c))
    const code = cells[codeColumn]
    if (!code || !/^[A-Z]{2}$/.test(code)) continue
    rows.set({ EL: 'GR', UK: 'GB' }[code] ?? code, cells)
  }
  return rows
}

/** Without the source's notes: « ( 98 ) », « (invariable) ». */
const noNotes = (s) => s.replace(/\s*\([^)]*\)\s*$|\s*\(\s*\d+\s*\)/g, '').trim()
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1)
const LOCUTION = /^(de |du |des |d’|d'|of )/

/**
 * « des États-Unis, américain(s)/ américaine(s) » → « Américaine » and « Américain », the
 * feminine for « nationalité » and the masculine to search by; a locution only → null.
 */
function frenchAdjective(cell) {
  const words = noNotes(cell)
    .split(', ')
    .map((a) => a.trim())
    .filter((a) => a && !LOCUTION.test(a))
  const last = words.at(-1)
  if (!last) return null
  const [masculine, feminine = masculine] = last
    .split('/')
    .map((form) => capital(form.trim().replace('(s)', '')))
  return { feminine, masculine }
}

/** « American; of the United States » → « American »; a locution only → null. */
function englishAdjective(cell) {
  const words = cell
    .split(/[;,]/)
    .map(noNotes)
    .filter((a) => a && !LOCUTION.test(a))
  return words[0] ?? null
}

/** Annex A5's short name, its first form: « the Holy See/ Vatican City State » → « Holy See ». */
const englishName = (cell) => capital(noNotes(cell).split('/')[0].trim().replace(/^the /i, ''))

/** One CSV of Insee, a separator between fields, quoted or not, a header line. */
function csv(content, separator) {
  const rows = []
  for (const line of content.replace(/^﻿/, '').split(/\r?\n/)) {
    if (!line) continue
    const fields = []
    let field = ''
    let quoted = false
    for (let i = 0; i < line.length; i++) {
      const c = line[i]
      if (quoted) {
        if (c === '"' && line[i + 1] === '"') {
          field += '"'
          i++
        } else if (c === '"') quoted = false
        else field += c
      } else if (c === '"') quoted = true
      else if (c === separator) {
        fields.push(field)
        field = ''
      } else field += c
    }
    fields.push(field)
    rows.push(fields)
  }
  const [head, ...body] = rows
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])))
}

// Nationalities: one per country or territory the core takes for one (`data/countries.json`,
// which `scripts/generate.mjs` writes first): INV-41's « one or more countries ».
const states = JSON.parse(
  readFileSync(new URL('../data/countries.json', import.meta.url), 'utf8'),
).countries.map(([iso2, , name]) => ({ iso2, name }))
const [fr, en] = [await annexA5('fr', 3), await annexA5('en', 2)]
const english = new Intl.DisplayNames(['en'], { type: 'region', style: 'short' })
const nationalities = states
  .map(({ iso2, name }) => {
    const f = fr.get(iso2)
    const e = en.get(iso2)
    const french = (f && frenchAdjective(f[6])) ?? { feminine: name, masculine: name }
    const row = [
      iso2,
      french.feminine,
      (e && (englishAdjective(e[5]) ?? englishName(e[0]))) ?? english.of(iso2) ?? name,
    ]
    return french.masculine === french.feminine ? row : [...row, french.masculine]
  })
  .sort((a, b) => (a[0] < b[0] ? -1 : 1))
writeFileSync(
  new URL('../data/nationalities.json', import.meta.url),
  `${JSON.stringify({
    source:
      'Publications Office of the European Union, Interinstitutional Style Guide, Annex A5 (fr, en); Insee, v_pays_territoire_2026.csv (data/countries.json)',
    nationalities,
  })}\n`,
)

// Professions in French: the same label in the masculine and the feminine, paired by Insee's
// id; the first line of each file is the list's year, not a profession.
const pcs = unzip(await get(SOURCES.pcs))
const pick = (part) => {
  const [, data] = [...pcs].find(([name]) => name.includes(part)) ?? []
  if (!data) throw new Error(`no file « ${part} » in the PCS archive`)
  return new Map(csv(data.toString('utf8'), ';').map((r) => [r.id, r.libm ?? r.libf]))
}
const men = pick('hommes')
const women = pick('femmes')
const french = [...men]
  .filter(([id, label]) => women.has(id) && !/^\d{4}$/.test(label))
  .map(([id, label]) => (women.get(id) === label ? [label] : [label, women.get(id)]))
  .sort((a, b) => a[0].localeCompare(b[0], 'fr'))
writeFileSync(
  new URL('../data/professions-fr.json', import.meta.url),
  `${JSON.stringify({ source: 'Insee, PCS 2020, liste des libellés de professions 2027', professions: french })}\n`,
)

// Professions in English: the unit groups' example occupations of ISCO-08.
const book = unzip(await get(SOURCES.isco))
const strings = [
  ...book
    .get('xl/sharedStrings.xml')
    .toString('utf8')
    .matchAll(/<si>([\s\S]*?)<\/si>/g),
].map(([, si]) => decode([...si.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(([, t]) => t).join('')))
// An empty cell is written « <c …/> », with no value: left out before the rows are read.
const sheet = book
  .get('xl/worksheets/sheet1.xml')
  .toString('utf8')
  .replace(/<c [^>]*\/>/g, '')
const occupations = new Set()
for (const [, row] of sheet.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
  const cells = new Map()
  for (const [, ref, attrs, body] of row.matchAll(/<c r="([A-Z]+)\d+"([^>]*)>([\s\S]*?)<\/c>/g)) {
    const v = body.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? body.match(/<t[^>]*>([\s\S]*?)<\/t>/)?.[1]
    if (v === undefined) continue
    cells.set(ref, /t="s"/.test(attrs) ? strings[Number(v)] : decode(v))
  }
  // Column A: the level (4, a unit group); F: « Examples of the occupations classified here ».
  if (cells.get('A') !== '4') continue
  for (const line of (cells.get('F') ?? '').split('\n')) {
    const occupation = line
      .replace(/^[\s\-•]+/, '')
      .replace(/[\s,;]+$/, '')
      .trim()
    // The headings of the column (« Example(s) of the occupations classified here: »).
    if (occupation && !/^(examples?\b|occupations|some |note)|:$/i.test(occupation)) {
      occupations.add(occupation)
    }
  }
}
const englishProfessions = [...occupations].sort((a, b) => a.localeCompare(b, 'en'))
writeFileSync(
  new URL('../data/professions-en.json', import.meta.url),
  `${JSON.stringify({ source: 'International Labour Organization, ISCO-08, structure and definitions (examples of the unit groups)', professions: englishProfessions })}\n`,
)
console.log(
  `${nationalities.length} nationalities, ${french.length} professions in French, ${englishProfessions.length} in English`,
)
