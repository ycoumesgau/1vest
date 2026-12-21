import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Every transaction of `core` takes the chain's lock first (`docs/adr/2026-11-29-register.md`):
 * the trigger alone would take it at the first timeline insert, after a row lock the
 * transaction may already hold, and two writers would then wait on each other.
 */
const domain = join(__dirname, '..')
/** Transactions that never write the timeline, each with its reason. */
const WITHOUT_TIMELINE = new Map([
  ['outbox/delivery.ts', 'claims outbox rows to send; a delivery writes no timeline row'],
  [
    'files/live-screening.ts',
    'counts a paid query in `screening_call` under its own lock, on its own connection; no timeline row',
  ],
])
/**
 * Transactions that may take locks of their own before the chain's, then the chain's before any
 * write. The code request counts its address and IP first (locks 1 and 2), and the demo
 * profiles' door its IP (lock 3), so that a refused burst never holds every writer; no other
 * transaction takes those locks, so no cycle can form.
 */
const LOCKS_BEFORE = new Map([
  ['auth/signIn.ts', 'SELECT pg_advisory_xact_lock(1, hashtext('],
  ['auth/demo.ts', 'SELECT pg_advisory_xact_lock(3, hashtext('],
])

const sources = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return sources(path)
    return name.endsWith('.ts') && !name.endsWith('.test.ts') ? [path] : []
  })

describe('the chain lock', () => {
  it('is the first thing every transaction of the domain does', () => {
    const late: string[] = []
    let seen = 0
    for (const path of sources(domain)) {
      const file = relative(domain, path)
      const text = readFileSync(path, 'utf8')
      for (const m of text.matchAll(/\.transaction\(\s*async\s*\(\s*(\w+)\s*\)\s*=>\s*\{/g)) {
        seen += 1
        if (WITHOUT_TIMELINE.has(file)) continue
        const body = text.slice((m.index ?? 0) + m[0].length)
        const first = body
          .split('\n')
          .map((line) => line.trim())
          .find((line) => line !== '' && !line.startsWith('//'))
        if (first === `await lockRegister(${m[1]})`) continue
        const before = LOCKS_BEFORE.get(file)
        if (before && first?.includes(before)) {
          const end = body.search(/\n {2}\}\)/)
          const block = body.slice(0, end < 0 ? body.length : end)
          const lock = block.indexOf(`await lockRegister(${m[1]})`)
          const write = block.search(/\.(insert|update|delete)\(/)
          if (lock >= 0 && (write < 0 || lock < write)) continue
        }
        late.push(`${file}: ${first}`)
      }
      // A transaction whose callback is not a block cannot take the lock first.
      for (const m of text.matchAll(/\.transaction\(\s*(?!async\s*\(\s*\w+\s*\)\s*=>\s*\{)/g)) {
        late.push(`${file}: a transaction without a block at ${m.index}`)
      }
    }
    expect(seen).toBeGreaterThan(8)
    expect(late).toEqual([])
  })

  it('is held by every insert into the timeline, which runs in a transaction', () => {
    const outside: string[] = []
    for (const path of sources(domain)) {
      const text = readFileSync(path, 'utf8')
      for (const m of text.matchAll(/(\w+)\s*\.insert\(t\.timelineEvent\)/g)) {
        if (m[1] !== 'tx') outside.push(`${relative(domain, path)}: ${m[1]}.insert`)
      }
    }
    expect(outside).toEqual([])
  })
})
