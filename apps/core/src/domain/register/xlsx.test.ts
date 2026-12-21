import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { MAX_CELL, pieces, workbook } from './xlsx'

/**
 * The writer and the reader of the register's file agree on every text: what the export writes,
 * the checker reads back as it was hashed (`docs/adr/2026-11-29-register.md`).
 */
const checker = join(__dirname, '../../../../../scripts/register-check.mjs')
// Pieces that meet at their edges: escapes, near-escapes, underscores, characters XML refuses.
const PARTS = [
  '_',
  'x',
  '_x',
  '0041',
  '005F',
  'FFFF',
  '_x0041_',
  'x0042_',
  '\u0001',
  '\r',
  '\r\n',
  '\n',
  '\t',
  '￿',
  '￾',
  '😀',
  'é',
  '&',
  '<',
  '"',
  'a',
]

/** A small, seeded generator: the same cases on every run. */
function generator(seed: number) {
  let state = seed
  return (n: number) => {
    state = (state * 1103515245 + 12345) % 2 ** 31
    return state % n
  }
}

describe('the register file', () => {
  it('reads back every text it writes, escapes included', async () => {
    const { sheets } = (await import(checker)) as {
      sheets: (file: Buffer) => Map<string, string[][]>
    }
    const next = generator(29)
    const texts = Array.from({ length: 400 }, () =>
      Array.from({ length: 1 + next(12) }, () => PARTS[next(PARTS.length)]).join(''),
    )
    const file = workbook([{ name: 'S', rows: texts.map((text) => [text]) }])
    const [rows] = [...sheets(file).values()]
    expect(rows?.map((row) => row[0])).toEqual(texts)
  })

  it('cuts a text into pieces no longer than a cell, never inside a pair of surrogates', () => {
    const next = generator(11)
    for (let i = 0; i < 200; i++) {
      const text = Array.from({ length: next(40) }, () => PARTS[next(PARTS.length)]).join('')
      const max = 2 + next(5)
      const cut = pieces(text, max)
      expect(cut.join('')).toBe(text)
      for (const piece of cut) {
        expect(piece.length <= max).toBe(true)
        const last = piece.charCodeAt(piece.length - 1)
        expect(last >= 0xd800 && last <= 0xdbff, JSON.stringify(piece)).toBe(false)
      }
    }
    expect(pieces('x'.repeat(MAX_CELL + 1)).map((p) => p.length)).toEqual([MAX_CELL, 1])
  })
})
