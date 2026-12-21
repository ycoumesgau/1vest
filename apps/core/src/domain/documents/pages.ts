import { inflateSync } from 'node:zlib'

/** More pages than this is no piece a person received: the count is not kept. */
export const MAX_PAGES = 2_000
/** What the object streams may inflate to, all together, while the page tree is looked for. */
export const INFLATE_BUDGET = 8 * 1024 * 1024
/** How many object streams are inflated at most. */
export const MAX_OBJECT_STREAMS = 200
/** How deep dictionaries are followed; deeper ones are skipped whole. */
const MAX_DEPTH = 64

const WS = '[ \\t\\r\\n\\f\\0]'
/**
 * The tokens the scan needs, nothing else: a dictionary's bounds, its `/Type` when it is a page
 * tree node or an object stream, its `/Parent`, a direct `/Count`, and a stream's keyword.
 * Every quantifier is bounded and none is nested: one pass, no backtracking.
 */
const TOKENS = new RegExp(
  [
    '<<',
    '>>',
    `\\/Type${WS}{0,32}\\/(Pages|ObjStm)(?![A-Za-z])`,
    `\\/Count${WS}{1,32}(\\d{1,9})(?!\\d)(?!${WS}{1,32}\\d{1,9}${WS}{1,32}R)`,
    '\\/Parent(?![A-Za-z])',
    '\\bstream(?=\\r|\\n)',
  ].join('|'),
  'g',
)

type Dict = { type: 'Pages' | 'ObjStm' | null; parent: boolean; count: number | null }

/** What the scan keeps: the last root's count, and what is left to inflate. */
type Scan = { root: number | null; budget: number; streams: number }

/**
 * One pass over a part of the file. A dictionary of `/Type /Pages` with no `/Parent` is a page
 * tree's root: the last one met wins, as an incremental update appends the new root after the
 * old. A stream's bytes are skipped, but an object stream's, inflated within what is left of
 * the budget and scanned in its place.
 */
function scan(text: string, bytes: Buffer | null, state: Scan) {
  const open: Dict[] = []
  let skipped = 0
  let closed: Dict | null = null
  const re = new RegExp(TOKENS)
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const token = m[0]
    const top = skipped === 0 ? open[open.length - 1] : undefined
    if (token === '<<') {
      if (skipped > 0 || open.length >= MAX_DEPTH) skipped++
      else open.push({ type: null, parent: false, count: null })
    } else if (token === '>>') {
      if (skipped > 0) skipped--
      else {
        const dict = open.pop()
        if (dict?.type === 'Pages' && !dict.parent && dict.count !== null) state.root = dict.count
        closed = open.length === 0 ? (dict ?? null) : null
      }
    } else if (m[1]) {
      if (top) top.type = m[1] as Dict['type']
    } else if (m[2]) {
      if (top) top.count = Number(m[2])
    } else if (token === '/Parent') {
      if (top) top.parent = true
    } else {
      // A stream: its bytes are not read as objects, but an object stream's, inflated.
      let start = m.index + 6
      if (text[start] === '\r') start++
      if (text[start] === '\n') start++
      const end = text.indexOf('endstream', start)
      const stop = end < 0 ? text.length : end
      if (bytes && closed?.type === 'ObjStm') inflated(bytes.subarray(start, stop), state)
      closed = null
      re.lastIndex = stop
    }
  }
}

/** An object stream's content, scanned when what is left of the budget allows it. */
function inflated(stream: Buffer, state: Scan) {
  if (state.budget <= 0 || state.streams >= MAX_OBJECT_STREAMS) return
  state.streams++
  let out: Buffer
  try {
    out = inflateSync(stream, { maxOutputLength: state.budget })
  } catch {
    // Not deflated, encrypted, damaged, or past the budget: what it may have cost is spent,
    // and nothing more is inflated.
    state.budget = 0
    return
  }
  state.budget -= out.length
  scan(out.toString('latin1'), null, state)
}

/**
 * How many pages a PDF says it has: the `/Count` of its page tree's root (`/Type /Pages`, no
 * `/Parent`), in plain objects or in object streams. The file is not parsed as a whole: a
 * hostile PDF (a page tree whose nodes share their children, a stream that inflates to
 * gigabytes, dictionaries left open) costs one pass over its bytes and a bounded inflation.
 * Null when no root is read, or its count is 0 or more than `MAX_PAGES`. A count the file
 * states falsely is shown as stated: it is the filer's own piece.
 */
export function pdfPageCount(bytes: Buffer): number | null {
  const state: Scan = { root: null, budget: INFLATE_BUDGET, streams: 0 }
  scan(bytes.toString('latin1'), bytes, state)
  const { root } = state
  return root !== null && root >= 1 && root <= MAX_PAGES ? root : null
}

/** How many pages a filed piece has (BO-21): a PDF's count, 1 for an image. */
export const pageCountOf = (bytes: Buffer, mimeType: string): number | null =>
  mimeType === 'application/pdf' ? pdfPageCount(bytes) : 1
