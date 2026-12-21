import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { catalogue, keys, locales } from '../../packages/i18n/src/index'

describe('interface texts', () => {
  it('has a non-empty value for every key in every language', () => {
    for (const locale of locales) {
      const values = catalogue(locale)
      expect(Object.keys(values).sort(), locale).toEqual([...keys].sort())
      for (const key of keys) expect(values[key].trim(), `${locale} ${key}`).not.toBe('')
    }
  })

  // A key two modules define is silently the last one's: the subscription's attestation read
  // the yearly review's lead, an order's « Fonds de l'ordre » the funds' list's (8 December).
  it('has every key in one module only', async () => {
    const root = join(__dirname, '../../packages/i18n/src')
    for (const locale of locales) {
      const source = readFileSync(join(root, `${locale}.ts`), 'utf8')
      const owner = new Map<string, string>()
      const twice: string[] = []
      const read = new Set<string>()
      for (const [, names = '', module = ''] of source.matchAll(
        /import \{ ([^}]+) \} from '\.\/([^']+)'/g,
      )) {
        const loaded = (await import(join(root, `${module}.ts`))) as Record<string, unknown>
        for (const name of names.split(',').map((n) => n.trim())) {
          const values = loaded[name]
          if (!source.includes(`...${name}`) || typeof values !== 'object' || !values) continue
          read.add(name)
          for (const key of Object.keys(values)) {
            const first = owner.get(key)
            if (first && first !== module) twice.push(`${key}: ${first}, ${module}`)
            owner.set(key, module)
          }
        }
      }
      // Every module the catalogue spreads was read (an import this test cannot parse, aliased
      // or on several lines, turns it red rather than leaving its keys unchecked).
      const spread = [...source.matchAll(/\.\.\.([A-Za-z0-9_]+)/g)].map((m) => m[1])
      expect(spread.length, locale).toBeGreaterThan(0)
      expect(
        spread.filter((name) => !read.has(name ?? '')),
        locale,
      ).toEqual([])
      expect(twice, locale).toEqual([])
    }
  })
})
