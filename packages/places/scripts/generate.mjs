// Writes `data/communes.json` and `data/countries.json` from the official geographic code of
// Insee (« Code officiel géographique », millésime 2026). Run by hand when a new millésime is
// published (`pnpm --filter @1vest/places generate`); never in CI, which reads the files.
import { writeFileSync } from 'node:fs'

const YEAR = '2026'
const BASE = 'https://www.insee.fr/fr/statistiques/fichier/8740222/'
const FILES = {
  communes: `v_commune_${YEAR}.csv`,
  history: 'v_commune_depuis_1943.csv',
  departments: `v_departement_${YEAR}.csv`,
  overseas: `v_comer_${YEAR}.csv`,
  overseasCommunes: `v_commune_comer_${YEAR}.csv`,
  countries: `v_pays_territoire_${YEAR}.csv`,
}

/** One CSV of Insee: quoted fields, a comma between them, a header line. */
function parse(text) {
  const rows = []
  for (const line of text.replace(/^﻿/, '').split(/\r?\n/)) {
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
      else if (c === ',') {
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

const read = async (name) => {
  const response = await fetch(BASE + name)
  if (!response.ok) throw new Error(`${name}: ${response.status}`)
  return parse(await response.text())
}

const [communes, history, departments, overseas, overseasCommunes, countries] = await Promise.all(
  Object.values(FILES).map(read),
)

// The departments, then the overseas collectivities, by code; the departments of a former
// commune that no longer exist are named as they were (Seine, Seine-et-Oise, Corse).
const deps = new Map(departments.map((d) => [d.DEP, d.LIBELLE]))
for (const c of overseas) deps.set(c.COMER, c.LIBELLE)
const GONE = { 75: 'Seine', 78: 'Seine-et-Oise', 20: 'Corse' }
const depList = []
const depIndex = new Map()
const depOf = (code, name) => {
  const key = `${code}|${name}`
  if (!depIndex.has(key)) {
    depIndex.set(key, depList.length)
    depList.push([code, name])
  }
  return depIndex.get(key)
}

const out = []
const codes = new Set()
// Today's communes, and the municipal districts of Paris, Lyon and Marseille, which birth
// certificates name.
for (const c of communes) {
  if (c.TYPECOM !== 'COM' && c.TYPECOM !== 'ARM') continue
  out.push([c.COM, c.LIBELLE, depOf(c.DEP, deps.get(c.DEP))])
  codes.add(c.COM)
}
for (const c of overseasCommunes) {
  if (codes.has(c.COM_COMER)) continue
  out.push([c.COM_COMER, c.LIBELLE, depOf(c.COMER, deps.get(c.COMER))])
  codes.add(c.COM_COMER)
}
// A commune since merged or deleted, under its last name: one entry per code, so that a code
// names one place. A commune renamed keeps its code and only its current name.
const former = new Map()
for (const c of history) {
  if (c.TYPECOM !== 'COM' || codes.has(c.COM) || !c.DATE_FIN) continue
  const seen = former.get(c.COM)
  if (!seen || seen.DATE_FIN < c.DATE_FIN) former.set(c.COM, c)
}
for (const c of former.values()) {
  const prefix = c.COM.startsWith('97') ? c.COM.slice(0, 3) : c.COM.slice(0, 2)
  // Seine and Seine-et-Oise ended on 1 January 1968, Corse was split on 15 September 1976.
  const gone =
    (prefix === '75' || prefix === '78') && c.DATE_FIN <= '1968-01-01'
      ? GONE[prefix]
      : prefix === '20'
        ? GONE[prefix]
        : null
  const name = gone ?? deps.get(prefix)
  if (!name) throw new Error(`no department for ${c.COM} ${c.LIBELLE}`)
  out.push([c.COM, c.LIBELLE, depOf(prefix, name), 1])
}
out.sort((a, b) => (a[0] < b[0] ? -1 : 1))

writeFileSync(
  new URL('../data/communes.json', import.meta.url),
  `${JSON.stringify({
    source: `Insee, Code officiel géographique ${YEAR}: ${FILES.communes}, ${FILES.overseasCommunes}, ${FILES.history}`,
    departments: depList,
    communes: out,
  })}\n`,
)

// Countries that exist today (« ACTUAL » 1), then the territories Insee lists apart that have
// an ISO code of their own (« ACTUAL » 4: Hong Kong, Taïwan, Groenland…), with Insee's code
// (« 99… ») and the French name; the English one comes from the runtime (Intl). Kosovo has no ISO
// code at Insee: it takes « XK », the code the European Union and the ISO's users give it. A
// territory Insee groups under one row with no code of its own (Jersey, the Bermudas, Puerto
// Rico) is not listed.
const KOSOVO = '99157'
const list = []
const listed = new Set()
for (const actual of ['1', '4']) {
  for (const c of countries) {
    const iso2 = c.COG === KOSOVO ? 'XK' : c.CODEISO2
    if (c.ACTUAL !== actual || !iso2 || listed.has(iso2)) continue
    list.push([iso2, c.COG, c.LIBCOG])
    listed.add(iso2)
  }
}
list.sort((a, b) => (a[0] < b[0] ? -1 : 1))
writeFileSync(
  new URL('../data/countries.json', import.meta.url),
  `${JSON.stringify({ source: `Insee, ${FILES.countries}`, countries: list })}\n`,
)
console.log(`${out.length} communes (${former.size} former), ${list.length} countries`)
