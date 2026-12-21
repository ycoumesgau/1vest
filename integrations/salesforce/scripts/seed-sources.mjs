// The platform's seed, read in place (never copied): ids, personas and funds of apps/core.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const seed = new URL('../../../apps/core/src/domain/seed/', import.meta.url)

export async function seedSources() {
  const { seedId } = await import(new URL('ids.ts', seed).href)
  const personas = await import(new URL('personas.ts', seed).href)
  const { funds } = JSON.parse(
    readFileSync(fileURLToPath(new URL('data/funds.json', seed)), 'utf8'),
  )
  return { seedId, personas, funds }
}
