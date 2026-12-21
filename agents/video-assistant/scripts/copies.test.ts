import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { render as fixtures, holdingsOf } from './copy-fixtures.mjs'
import { render as texts } from './copy-texts.mjs'

const src = join(import.meta.dirname, '../src')

describe('generated copies', () => {
  it('carries the texts of packages/i18n as they are', async () => {
    expect(readFileSync(join(src, 'texts.generated.ts'), 'utf8')).toBe(await texts())
  })

  it('carries the seed’s funds and client 1’s holdings as they are', () => {
    expect(readFileSync(join(src, 'tools/fixtures.generated.json'), 'utf8')).toBe(fixtures())
  })

  it('refuses a seed it cannot read rather than inventing a holding', () => {
    expect(() => holdingsOf('export const OTHER = []\n')).toThrow('CLIENT_1_HOLDINGS')
    const block = `export const CLIENT_1_HOLDINGS = [\n  {\n    fund: 'a',\n    valueDate: '2020-01-01',\n    units: 1,\n  },\n  {\n    fund: 'b',\n    valueDate: '2021-01-01',\n    note: 'no units',\n  },\n]\n`
    expect(() => holdingsOf(block)).toThrow('unreadable')
  })

  it('reads every holding with its own fields, underscores included', () => {
    const block = `export const CLIENT_1_HOLDINGS = [\n  {\n    fund: 'a',\n    valueDate: '2020-01-01',\n    units: 1_319,\n  },\n  {\n    fund: 'b',\n    valueDate: '2021-01-01',\n    units: 7,\n  },\n]\n`
    expect(holdingsOf(block)).toEqual([
      { fund: 'a', valueDate: '2020-01-01', units: 1319 },
      { fund: 'b', valueDate: '2021-01-01', units: 7 },
    ])
  })
})
