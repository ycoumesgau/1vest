import { crc32 } from 'node:zlib'

/**
 * A spreadsheet file (Office Open XML) of plain sheets, written with Node alone: text cells as
 * inline strings, numbers as numbers (an operation's units and NAV have decimals), the entries
 * of the archive stored uncompressed. Enough for the register's export
 * (`docs/adr/2026-11-29-register.md`) and the operations' (INV-23), with no dependency.
 */
export type Cell = string | number | null
export type Sheet = { name: string; rows: Cell[][] }

/** Excel's limit for the text of one cell; a longer text would be cut when the file opens. */
export const MAX_CELL = 32_767

/**
 * A character XML 1.0 does not allow, or that a parser would change (a carriage return becomes
 * a line feed): written as Office Open XML's escape `_xHHHH_`, which a spreadsheet application
 * reads back as the character, so that the text of a cell is the text that was hashed.
 */
const escaped = (code: number) =>
  (code < 0x20 && code !== 0x09 && code !== 0x0a) ||
  code === 0xfffe ||
  code === 0xffff ||
  (code >= 0xd800 && code <= 0xdfff)

const xmlText = (s: string) => {
  // One pass, so that no escape written here meets the text around it: an underscore before an
  // « x » is written `_x005F_` (read back as "_"), whatever follows, and a character XML cannot
  // hold as `_xHHHH_`.
  const chars = Array.from(s)
  const out = chars
    .map((ch, i) => {
      if (ch === '_' && chars[i + 1] === 'x') return '_x005F_'
      if (ch.length === 2) return ch
      const code = ch.charCodeAt(0)
      return escaped(code) ? `_x${code.toString(16).toUpperCase().padStart(4, '0')}_` : ch
    })
    .join('')
  return out
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Cuts a text into pieces of at most `max` characters, never inside a pair of surrogates. */
export function pieces(s: string, max = MAX_CELL): string[] {
  const out: string[] = []
  let at = 0
  while (at < s.length) {
    let end = Math.min(at + max, s.length)
    const code = s.charCodeAt(end - 1)
    if (end < s.length && code >= 0xd800 && code <= 0xdbff) end -= 1
    out.push(s.slice(at, end))
    at = end
  }
  return out.length ? out : ['']
}

const column = (index: number): string => {
  let n = index + 1
  let name = ''
  while (n > 0) {
    const r = (n - 1) % 26
    name = String.fromCharCode(65 + r) + name
    n = Math.floor((n - 1) / 26)
  }
  return name
}

const cell = (value: Cell, ref: string): string => {
  if (value === null || value === '') return ''
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(`cell ${ref} is not a number`)
    return `<c r="${ref}"><v>${value}</v></c>`
  }
  if (value.length > MAX_CELL) throw new Error(`cell ${ref} is longer than ${MAX_CELL} characters`)
  return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlText(value)}</t></is></c>`
}

const sheetXml = (rows: Cell[][]) =>
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
  '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' +
  rows
    .map(
      (row, r) =>
        `<row r="${r + 1}">${row.map((v, c) => cell(v, `${column(c)}${r + 1}`)).join('')}</row>`,
    )
    .join('') +
  '</sheetData></worksheet>'

function files(sheets: Sheet[]): [string, string][] {
  const ns = 'http://schemas.openxmlformats.org'
  return [
    [
      '[Content_Types].xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets
        .map(
          (_, i) =>
            `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
        )
        .join('')}</Types>`,
    ],
    [
      '_rels/.rels',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ],
    [
      'xl/workbook.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><sheets>${sheets
        .map((s, i) => `<sheet name="${xmlText(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
        .join('')}</sheets></workbook>`,
    ],
    [
      'xl/_rels/workbook.xml.rels',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="${ns}/package/2006/relationships">${sheets
        .map(
          (_, i) =>
            `<Relationship Id="rId${i + 1}" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
        )
        .join('')}</Relationships>`,
    ],
    ...sheets.map((s, i): [string, string] => [
      `xl/worksheets/sheet${i + 1}.xml`,
      sheetXml(s.rows),
    ]),
  ]
}

/** A ZIP archive of stored entries (method 0), which every spreadsheet application opens. */
function zip(entries: [string, Buffer][]): Buffer {
  const local: Buffer[] = []
  const central: Buffer[] = []
  let offset = 0
  for (const [name, data] of entries) {
    const nameBytes = Buffer.from(name, 'utf8')
    const crc = crc32(data)
    const head = Buffer.alloc(30)
    head.writeUInt32LE(0x04034b50, 0)
    head.writeUInt16LE(20, 4)
    head.writeUInt16LE(0x0800, 6) // names in UTF-8
    head.writeUInt16LE(0, 8) // stored
    head.writeUInt32LE(0, 10) // time and date left at zero: the file depends on its content only
    head.writeUInt32LE(crc, 14)
    head.writeUInt32LE(data.length, 18)
    head.writeUInt32LE(data.length, 22)
    head.writeUInt16LE(nameBytes.length, 26)
    head.writeUInt16LE(0, 28)
    local.push(head, nameBytes, data)
    const dir = Buffer.alloc(46)
    dir.writeUInt32LE(0x02014b50, 0)
    dir.writeUInt16LE(20, 4)
    dir.writeUInt16LE(20, 6)
    dir.writeUInt16LE(0x0800, 8)
    dir.writeUInt16LE(0, 10)
    dir.writeUInt32LE(0, 12)
    dir.writeUInt32LE(crc, 16)
    dir.writeUInt32LE(data.length, 20)
    dir.writeUInt32LE(data.length, 24)
    dir.writeUInt16LE(nameBytes.length, 28)
    dir.writeUInt32LE(offset, 42)
    central.push(dir, nameBytes)
    offset += head.length + nameBytes.length + data.length
  }
  const size = central.reduce((n, b) => n + b.length, 0)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(size, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...local, ...central, end])
}

export const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

export function workbook(sheets: Sheet[]): Buffer {
  return zip(files(sheets).map(([name, xml]) => [name, Buffer.from(xml, 'utf8')]))
}
