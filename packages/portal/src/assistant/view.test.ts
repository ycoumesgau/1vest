// The columns of a generated table (#436): every column `core`'s tools name has its words here, so
// that a table never shows a column's code to a person.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { COLUMNS, FIGURES, formatValue } from './view'

const CORE = join(__dirname, '../../../../apps/core/src/domain/assistant')

/** The files whose datasets are read: the PDF of a view prints datasets, it makes none. */
const datasetFiles = () =>
  readdirSync(CORE).filter((f) => f.endsWith('.ts') && !f.includes('.test.') && f !== 'view-pdf.ts')

function coreFigures(): string[] {
  const names = new Set<string>()
  for (const file of datasetFiles()) {
    const text = readFileSync(join(CORE, file), 'utf8')
    // Every figures dataset is read: one block of items for each `kind: 'figures',` written.
    const written = text.match(/kind: 'figures',/g)?.length ?? 0
    const blocks = [...text.matchAll(/kind: 'figures',\s*items: \[([\s\S]*?)\n\s*\]/g)]
    expect([file, blocks.length]).toEqual([file, written])
    for (const block of blocks) {
      const labels = [...(block[1] ?? '').matchAll(/label: '([^']+)'/g)]
      expect([file, labels.length > 0]).toEqual([file, true])
      for (const name of labels) names.add(name[1] as string)
    }
  }
  return [...names].sort()
}

function coreColumns(): string[] {
  const names = new Set<string>()
  for (const file of datasetFiles()) {
    const text = readFileSync(join(CORE, file), 'utf8')
    for (const list of text.matchAll(/columns: \[([^\]]*)\]/g)) {
      for (const name of (list[1] ?? '').matchAll(/'([a-z_]+)'/g)) names.add(name[1] as string)
    }
  }
  return [...names].sort()
}

describe('the words of a generated view', () => {
  it('names every column core’s tools give', () => {
    const columns = coreColumns()
    expect(columns.length > 10).toBe(true)
    expect(columns.filter((c) => !COLUMNS.has(c))).toEqual([])
  })

  it('names every key figure core’s tools give', () => {
    const figures = coreFigures()
    expect(figures.length > 0).toBe(true)
    expect(figures.filter((f) => !FIGURES.has(f))).toEqual([])
  })

  it('writes a figure in its unit, as the frames do', () => {
    const plain = (v: string) => v.replace(/\s/g, ' ')
    expect(plain(formatValue(6952, 'EUR', 'fr'))).toBe('6 952 €')
    expect(plain(formatValue(1.04, 'multiple', 'fr'))).toBe('1,04x')
    expect(plain(formatValue(3226.023, 'units', 'fr'))).toBe('3 226,023')
  })
})
