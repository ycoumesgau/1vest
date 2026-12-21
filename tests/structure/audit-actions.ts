import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

/**
 * The action codes `core` writes on the timeline, read from its sources (BO-91 « Journal
 * d'audit » names each one). A code is found where it is written: the value of an `action:`, on
 * its line or the next (a literal, both sides of a choice, a constant), a `const action =` that a
 * `record(…, { action })` writes, a template named in `TEMPLATES`, a subscription's move
 * (`{ action: 'x' }` and the actions of `TRANSITIONS`) and a file's (`setStatus`, `setFile`), the
 * seed's included. It fails closed: a template, a name, a value read from an object or a file's
 * move it cannot read is `unresolved`, and its test is red until the code is written in a way it
 * reads or named in `TEMPLATES`, `ALIASES` or `READS`.
 */
const ROOT = path.join(import.meta.dirname, '../../apps/core/src/domain')

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) return files(full)
    return name.endsWith('.ts') && !name.includes('.test.') ? [full] : []
  })
}

const DOTTED = /'([a-z][a-z_]*(?:\.[a-z][a-z_]*)+)'/g
const SHORT = /'([a-z][a-z_]*)'/g

/**
 * The codes a template writes (`` action: `fund_event.${status}` ``), by the template's text: the
 * values its variable takes, read from the code beside it. A template not named here is
 * `unresolved`, and the test turns red until it is.
 */
export const TEMPLATES: Record<string, string[]> = {
  '`fund_event.${status}`': ['fund_event.paid', 'fund_event.held'],
  '`redemption.${status}`': ['redemption.executed', 'redemption.partly_executed'],
  '`screening.${decision}`': ['screening.cleared', 'screening.confirmed'],
  '`requirement.${status}`': ['requirement.accepted', 'requirement.rejected', 'requirement.waived'],
  // `setStatus` and `setFile`: their calls' fifth argument, read below.
  '`file.${action}`': [],
  // A subscription's move: its `{ action: 'x' }` and the actions of `TRANSITIONS`, read below.
  '`subscription.${how.action}`': [],
}

/** The text of an expression from `i` to the comma or closing bracket that ends it. */
function expressionAt(text: string, i: number): string {
  let depth = 0
  let quote: string | null = null
  let j = i
  for (; j < text.length; j++) {
    const c = text[j] as string
    if (quote) {
      if (c === '\\') j++
      else if (c === quote) quote = null
      continue
    }
    if (c === "'" || c === '"' || c === '`') quote = c
    else if (c === '(' || c === '[' || c === '{') depth++
    else if (c === ')' || c === ']' || c === '}') {
      if (depth === 0) break
      depth--
    } else if ((c === ',' || c === ';' || c === '\n') && depth === 0) {
      // A line ends the expression unless the next one goes on with it (`?`, `:`, `||`, a
      // literal on the line after `action:`).
      if (c !== '\n') break
      const rest = text.slice(j + 1).trimStart()
      if (text.slice(i, j).trim() !== '' && !/^(\?|:|\|\||&&|\?\?)/.test(rest)) break
    }
  }
  return text.slice(i, j).trim()
}

/** The text of a call's arguments from its opening parenthesis, at depth one, split by commas. */
function argumentsAt(text: string, open: number): string[] {
  const args: string[] = []
  let depth = 0
  let start = open + 1
  for (let i = open; i < text.length; i++) {
    const c = text[i]
    if (c === '(' || c === '{' || c === '[') depth++
    else if (c === ')' || c === '}' || c === ']') {
      depth--
      if (depth === 0) {
        args.push(text.slice(start, i))
        return args
      }
    } else if (c === ',' && depth === 1) {
      args.push(text.slice(start, i))
      start = i + 1
    }
  }
  return args
}

/**
 * What the value of an `action:` is: codes, a constant, a template, or something that writes no
 * code (a type, a column read, a value passed on). A lower-case name alone is a value the scanner
 * cannot read, so it is `unresolved`.
 */
function readExpression(e: string) {
  if (e.includes('`')) return { templates: [...e.matchAll(/`[^`]*`/g)].map((m) => m[0]) }
  const codes = [...e.matchAll(DOTTED)].map((m) => m[1] as string)
  const bare = e.replace(/'[^']*'/g, "''")
  const names = [...bare.matchAll(/\b([A-Z][A-Z0-9_]{2,})\b/g)].map((m) => m[1] as string)
  // A value read from an object (`X.y`, `how.action`) is not a code the scanner sees, unless it
  // is one of the reads below, which write nothing.
  const member = /[A-Za-z_]\.[A-Za-z_]/.test(bare) && !READS.includes(e.replace(/\s+/g, ' '))
  const opaque =
    codes.length === 0 && names.length === 0 && (member || /^[a-z][A-Za-z0-9]*$/.test(e))
  return { codes, names, opaque }
}

/** The `action:` values that read a column or pass a value on, and write no code of their own. */
const READS = [
  't.timelineEvent.action',
  'e.action',
  'r.action',
  'line.action',
  'extra.action ?? action',
  'actions.get(h.holderId) ?? null',
]

/** Upper-case names an `action:` holds that are not codes (a status a move compares with). */
const NOT_CODES = ['CLIENT_CANCEL_UNTIL']

/** Constants not set to a literal, with the code they hold (`= CAPS.video_sessions.action`). */
const ALIASES: Record<string, string[]> = {
  VIDEO_SESSION_OPENED: ['assistant.video_session_opened'],
}

export function scanActions() {
  const found = new Set<string>()
  const constants = new Map<string, Set<string>>()
  const named = new Map<string, string>()
  const unresolved: string[] = []
  for (const file of files(ROOT)) {
    const text = readFileSync(file, 'utf8')
    const where = path.relative(ROOT, file)
    for (const m of text.matchAll(/(?:export )?const ([A-Z][A-Z0-9_]*) = '([a-z_]+\.[a-z_.]+)'/g)) {
      const codes = constants.get(m[1] as string) ?? new Set<string>()
      constants.set(m[1] as string, codes.add(m[2] as string))
    }
    for (const m of text.matchAll(/\baction:\s*/g)) {
      const e = expressionAt(text, (m.index as number) + m[0].length)
      const read = readExpression(e)
      if ('templates' in read) {
        for (const template of read.templates ?? []) {
          const codes = TEMPLATES[template]
          if (codes) for (const c of codes) found.add(c)
          else unresolved.push(`${where}: ${template}`)
        }
        continue
      }
      for (const c of read.codes) found.add(c)
      for (const n of read.names) named.set(n, where)
      if (read.opaque && e !== 'string' && e !== 'action') unresolved.push(`${where}: ${e}`)
    }
    // `record(tx, w, { …, action, … })`: the code of a `const action =` of the same file.
    for (const m of text.matchAll(/\brecord\(/g)) {
      const object = argumentsAt(text, (m.index as number) + m[0].length - 1)[2] ?? ''
      if (!/[{,]\s*action\s*[,}]/.test(object)) continue
      for (const c of text.matchAll(/\bconst action = /g)) {
        const read = readExpression(expressionAt(text, (c.index as number) + c[0].length))
        if ('codes' in read) for (const code of read.codes ?? []) found.add(code)
      }
    }
    // A subscription's move: `{ action: 'x' }` written as `subscription.x`.
    if (/subscription/.test(path.basename(path.dirname(file))) || /move\(/.test(text)) {
      for (const m of text.matchAll(/\baction:\s*'([a-z_]+)'/g)) found.add(`subscription.${m[1]}`)
    }
    for (const m of text.matchAll(/(?<!function )\bset(?:Status|File)\(/g)) {
      const args = argumentsAt(text, (m.index as number) + m[0].length - 1)
      const codes = [...(args[4] ?? '').matchAll(SHORT)].map((c) => `file.${c[1]}`)
      if (codes.length === 0) unresolved.push(`${where}: set…(…, ${args[4]?.trim()})`)
      for (const c of codes) found.add(c)
    }
  }
  for (const [name, where] of named) {
    const codes = constants.get(name) ?? ALIASES[name]
    if (codes) for (const code of codes) found.add(code)
    else if (!NOT_CODES.includes(name)) unresolved.push(`${where}: ${name}`)
  }
  const machine = readFileSync(path.join(ROOT, 'subscriptions/machine.ts'), 'utf8')
  const transitions = machine.slice(machine.indexOf('export const TRANSITIONS'))
  for (const m of transitions
    .slice(0, transitions.indexOf('\n}\n'))
    .matchAll(/^ {2}([a-z_]+): \{/gm)) {
    found.add(`subscription.${m[1]}`)
  }
  return {
    codes: [...found].filter((a) => !a.startsWith('register.')).sort(),
    unresolved,
  }
}

export const writtenActions = () => scanActions().codes
