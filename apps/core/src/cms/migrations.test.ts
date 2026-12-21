import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const folder = path.join(import.meta.dirname, 'migrations')

describe('Payload migrations', () => {
  it('touch schema cms only, never the domain schema app', () => {
    const files = readdirSync(folder).filter((name) => name.endsWith('.ts') && name !== 'index.ts')
    expect(files.length).toBeGreaterThan(0)
    for (const name of files) {
      const source = readFileSync(path.join(folder, name), 'utf8')
      // Any mention of the schema, quoted or bare, as a name or in a search path.
      expect(/"app"|\bapp\b/.test(source), name).toBe(false)
    }
  })
})
