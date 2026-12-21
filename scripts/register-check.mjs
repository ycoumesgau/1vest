#!/usr/bin/env node
/**
 * Checks an export of the register (foundations 8.5, docs/adr/2026-11-29-register.md) without
 * the platform: Node alone, no package, no network. For each line it recomputes SHA-256 of the
 * chained content, compares it with the line's hash, checks that the content names the hash of
 * the line before and the line's own number, and that the columns a person reads say what the
 * content says. The file must be the whole chain: from no. 1 and 64 zeros, every number in
 * turn, to the export's own entry, as its « Intégrité » sheet counts them. It prints the last
 * hash, to keep and to compare with a later export.
 *
 *   node scripts/register-check.mjs registre-2026-11-29.xlsx [--witness <seq>:<hash>]
 *
 * A witness is the last number and hash of an earlier export: the line of that number must
 * still carry that hash. Exit status 0 when every check holds, 1 otherwise, 2 on a bad file or
 * a bad argument. A file saved again by LibreOffice was read (compressed, shared strings).
 */
import { createHash } from 'node:crypto'
import { readFileSync, realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { inflateRawSync } from 'node:zlib'

/** The entries of a ZIP archive, by name, read from its central directory. */
export function unzip(buf) {
  let end = buf.length - 22
  while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end--
  if (end < 0) throw new Error('not a spreadsheet file (no ZIP directory)')
  const count = buf.readUInt16LE(end + 10)
  let at = buf.readUInt32LE(end + 16)
  const files = new Map()
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(at) !== 0x02014b50) throw new Error('a broken ZIP directory')
    const method = buf.readUInt16LE(at + 10)
    const size = buf.readUInt32LE(at + 20)
    const nameLength = buf.readUInt16LE(at + 28)
    const extra = buf.readUInt16LE(at + 30)
    const comment = buf.readUInt16LE(at + 32)
    const offset = buf.readUInt32LE(at + 42)
    const name = buf.toString('utf8', at + 46, at + 46 + nameLength)
    const start = offset + 30 + buf.readUInt16LE(offset + 26) + buf.readUInt16LE(offset + 28)
    const data = buf.subarray(start, start + size)
    if (method === 0) files.set(name, data)
    else if (method === 8) files.set(name, inflateRawSync(data))
    else throw new Error(`a ZIP entry compressed by method ${method}`)
    at += 46 + nameLength + extra + comment
  }
  return files
}

const unxml = (s) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(Number.parseInt(n, 16)))
    .replace(/&amp;/g, '&')
    // Office Open XML's escape of a character XML cannot hold: `_x0001_`, `_x005F_` for "_".
    .replace(/_x([0-9A-Fa-f]{4})_/g, (_, n) => String.fromCharCode(Number.parseInt(n, 16)))

/** The text of a run of `<t>` elements, as a string item or an inline string holds it. */
const texts = (xml) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t(?:\s[^>]*)?\/>/g)].map((m) => unxml(m[1] ?? '')).join('')

const columnIndex = (ref) => {
  let n = 0
  for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n - 1
}

/** The rows of a sheet, as arrays of strings (empty cells as ''), by the sheet's name. */
export function sheets(file) {
  const parts = unzip(file)
  const read = (name) => parts.get(name)?.toString('utf8')
  const shared = [...(read('xl/sharedStrings.xml') ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1]))
  const workbook = read('xl/workbook.xml') ?? ''
  const rels = read('xl/_rels/workbook.xml.rels') ?? ''
  const result = new Map()
  for (const m of workbook.matchAll(/<sheet\b([^>]*)\/?>/g)) {
    const name = unxml(/\bname="([^"]*)"/.exec(m[1])?.[1] ?? '')
    const rid = /\br:id="([^"]*)"/.exec(m[1])?.[1]
    const target = new RegExp(`<Relationship\\b[^>]*\\bId="${rid}"[^>]*\\bTarget="([^"]*)"`).exec(rels)?.[1] ?? new RegExp(`<Relationship\\b[^>]*\\bTarget="([^"]*)"[^>]*\\bId="${rid}"`).exec(rels)?.[1]
    const xml = read(`xl/${(target ?? '').replace(/^\/?xl\//, '')}`) ?? ''
    const rows = []
    for (const row of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>|<row\b[^>]*\/>/g)) {
      const cells = []
      for (const c of (row[1] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = /\br="([A-Z]+\d+)"/.exec(c[1])?.[1]
        const type = /\bt="([^"]*)"/.exec(c[1])?.[1]
        const body = c[2] ?? ''
        const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1]
        const value =
          type === 'inlineStr' ? texts(body) : type === 's' ? (shared[Number(v)] ?? '') : unxml(v ?? '')
        cells[ref ? columnIndex(ref) : cells.length] = value
      }
      rows.push(Array.from(cells, (x) => x ?? ''))
    }
    result.set(name, rows)
  }
  return result
}

/** Excel's limit for one cell; the export cuts a longer reading column and ends it with « … ». */
const MAX_CELL = 32_767
const ZERO = '0'.repeat(64)

/** The export's cut of a reading column, never inside a pair of surrogates. */
const cut = (s) => {
  let end = MAX_CELL - 1
  const code = s.charCodeAt(end - 1)
  if (code >= 0xd800 && code <= 0xdbff) end -= 1
  return `${s.slice(0, end)}…`
}
/**
 * A spreadsheet application that saves the file again may turn a carriage return into a line
 * feed and drop a control character: the reading columns are compared without them. The
 * content cell keeps them escaped by JSON, so its hash is not touched.
 */
const plain = (s) => s.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
const same = (cell, value) => {
  const shown = plain(cell)
  return shown === plain(value) || (value.length > MAX_CELL && shown === plain(cut(value)))
}

/**
 * The columns, in the export's order: number, date, actor, on behalf of, source, subject,
 * action, before, after, reason, hash before, hash, then the content, which goes on in the
 * cells after it when it is longer than one cell holds.
 */
export function check(file, witnesses = []) {
  const [entries, integrity] = sheets(file).values()
  if (!entries || entries.length < 2) return { ok: false, lines: 0, problems: ['no line in the first sheet'] }
  const problems = []
  let previous = null
  let lastEntry = null
  for (const [i, row] of entries.slice(1).entries()) {
    const at = `line ${i + 2}`
    const seq = Number(row[0])
    const prevHash = row[10] ?? ''
    const hash = row[11] ?? ''
    const content = row.slice(12).join('')
    const computed = createHash('sha256').update(content, 'utf8').digest('hex')
    if (computed !== hash) problems.push(`${at} (no. ${seq}): its content does not give its hash`)
    let body
    try {
      body = JSON.parse(content)
    } catch {
      problems.push(`${at} (no. ${seq}): its content is not the written form`)
      previous = { seq, hash }
      continue
    }
    if (body.seq !== seq) problems.push(`${at}: its content says no. ${body.seq}, the line no. ${seq}`)
    if (body.prev_hash !== prevHash) problems.push(`${at} (no. ${seq}): its content names another hash before`)
    // The columns a person reads say what the content says. The actor's name is not hashed:
    // its id is, and the column shows it in brackets after the name.
    const actor = body.actor_user_id
      ? (row[2] ?? '').endsWith(` (${body.actor_user_id})`)
      : row[2] === (body.actor_service_kind ?? body.source ?? '')
    if (!actor) problems.push(`${at} (no. ${seq}): its actor differs from its content`)
    const shown = [
      ['date', 1, String(body.occurred_at ?? '').slice(0, 19).replace('T', ' ')],
      ['on behalf of', 3, body.on_behalf_of_holder_id ?? ''],
      ['source', 4, body.source ?? ''],
      ['subject', 5, `${body.subject_type} ${body.subject_id}`],
      ['action', 6, body.action ?? ''],
      ['before', 7, body.before === null || body.before === undefined ? '' : JSON.stringify(body.before)],
      ['after', 8, body.after === null || body.after === undefined ? '' : JSON.stringify(body.after)],
      ['reason', 9, body.reason ?? ''],
    ]
    for (const [name, column, value] of shown) {
      if (!same(row[column] ?? '', value)) problems.push(`${at} (no. ${seq}): its ${name} differs from its content`)
    }
    if (previous === null) {
      // The whole chain or nothing: an export is never filtered, and a chain opens at no. 1.
      if (seq !== 1 || prevHash !== ZERO) problems.push(`${at}: the file does not start at no. 1 from 64 zeros`)
    } else if (seq !== previous.seq + 1) {
      problems.push(`${at}: no. ${seq} follows no. ${previous.seq}`)
    } else if (prevHash !== previous.hash) {
      problems.push(`${at} (no. ${seq}): not linked to the line before`)
    }
    previous = { seq, hash }
    lastEntry = { body, prevHash }
  }
  const last = previous
  // The last line is the export itself, naming the chain it saw: every line before it.
  const seen = lastEntry?.body.after ?? {}
  if (
    lastEntry?.body.action !== 'register.exported' ||
    seen.last_seq !== last.seq - 1 ||
    (seen.last_hash ?? ZERO) !== lastEntry.prevHash
  )
    problems.push('the file does not end on its own export entry')
  // The « Intégrité » sheet: its count, last number and last hash are the lines'.
  const said = (r) => integrity?.[r]?.[1] ?? ''
  if (Number(said(1)) !== entries.length - 1) problems.push('the integrity sheet counts another number of lines')
  if (Number(said(2)) !== last.seq || said(3) !== last.hash) problems.push('the integrity sheet names another last line')
  const first = Number(entries[1][0])
  // A demo reset opens a new chain at no. 1: a witness kept before it belongs to the closed
  // chain, which the platform archives, and this file cannot confirm it.
  let opened = null
  try {
    const body = JSON.parse(entries[1].slice(12).join(''))
    if (body.action === 'register.opened' && body.before) opened = body.before
  } catch {}
  const reset = opened
    ? ` (this chain was opened by a demo reset, after chain ${opened.chain} of ${opened.entries} lines ending on ${opened.last_hash}: a witness from before it is checked against the archive)`
    : ''
  for (const w of witnesses) {
    const row = entries.slice(1).find((r) => Number(r[0]) === w.seq)
    if (!row) problems.push(`witness no. ${w.seq}: not in this export${reset}`)
    else if (row[11] !== w.hash) problems.push(`witness no. ${w.seq}: the hash differs from the one kept${reset}`)
  }
  return { ok: problems.length === 0, lines: entries.length - 1, first, last, problems }
}

const usage = 'usage: node scripts/register-check.mjs <export.xlsx> [--witness <seq>:<hash>]...'
const refuse = (why) => {
  console.error(`register-check: ${why}\n${usage}`)
  process.exit(2)
}
const isMain = (() => {
  try {
    return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
  } catch {
    return false
  }
})()
if (isMain) {
  const args = process.argv.slice(2)
  const paths = []
  const witnesses = []
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    let value
    if (a === '--witness') value = args[++i]
    else if (a.startsWith('--witness=')) value = a.slice('--witness='.length)
    else if (a.startsWith('-')) refuse(`unknown option ${a}`)
    else {
      paths.push(a)
      continue
    }
    const m = /^(\d+):([0-9a-f]{64})$/.exec(value ?? '')
    if (!m) refuse(`a witness is <seq>:<hash>, the hash in 64 hexadecimal characters: ${value ?? ''}`)
    witnesses.push({ seq: Number(m[1]), hash: m[2] })
  }
  if (paths.length !== 1) refuse('one export file')
  const path = paths[0]
  let result
  try {
    result = check(readFileSync(path), witnesses)
  } catch (error) {
    console.error(`register-check: ${error.message}`)
    process.exit(2)
  }
  for (const p of result.problems) console.log(`register-check: ${p}`)
  console.log(
    result.ok
      ? `register-check: ${result.lines} lines, no. ${result.first} to ${result.last.seq}, intact. Last hash: ${result.last.hash}`
      : `register-check: ${result.problems.length} problem(s) in ${result.lines} lines.`,
  )
  process.exit(result.ok ? 0 : 1)
}
