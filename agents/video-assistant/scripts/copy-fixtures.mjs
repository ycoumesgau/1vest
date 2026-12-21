// Writes `src/tools/fixtures.generated.json` from the seed of `core`: the funds' published facts
// (`apps/core/src/domain/seed/data/funds.json`) and client 1's holdings (`CLIENT_1_HOLDINGS` of
// `apps/core/src/domain/seed/people.ts`), for the stub tools the worker uses until lot 4's
// assistant answers (#374). Nothing is typed by hand, so no value is invented (rule 9).
// `--check` fails when the copy is stale.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const seed = join(here, '../../../apps/core/src/domain/seed')
const target = join(here, '../src/tools/fixtures.generated.json')
const biome = join(here, '../../../node_modules/.bin/biome')

/** Client 1's holdings, read from the seed's source text: fund, value date and units. */
export function holdingsOf(peopleSource) {
  const block = peopleSource.match(/export const CLIENT_1_HOLDINGS[\s\S]*?\n\]\n/)
  if (!block) throw new Error('CLIENT_1_HOLDINGS not found in people.ts')
  // One object per holding, each field read inside its own object, so that a row never borrows
  // another's value; a row this reading cannot take whole stops the copy.
  const objects = block[0].split(/\n {2}\{/).slice(1)
  if (objects.length === 0) throw new Error('CLIENT_1_HOLDINGS has no row')
  return objects.map((object) => {
    const fund = object.match(/\bfund: '([^']+)'/)?.[1]
    const valueDate = object.match(/\bvalueDate: '([^']+)'/)?.[1]
    const units = object.match(/\bunits: ([\d_]+),/)?.[1]
    if (!fund || !valueDate || !units) throw new Error('A CLIENT_1_HOLDINGS row is unreadable')
    return { fund, valueDate, units: Number(units.replaceAll('_', '')) }
  })
}

export function render() {
  const { observedOn, funds } = JSON.parse(readFileSync(join(seed, 'data/funds.json'), 'utf8'))
  const holdings = holdingsOf(readFileSync(join(seed, 'people.ts'), 'utf8'))
  const fixtures = {
    source: 'apps/core/src/domain/seed (funds.json, people.ts CLIENT_1_HOLDINGS)',
    observedOn,
    funds: funds.map((f) => ({
      code: f.code,
      name: f.name,
      shortName: f.shortName,
      status: f.status,
      openForSubscription: f.openForSubscription,
    })),
    holdings,
  }
  return execFileSync(biome, ['format', `--stdin-file-path=${target}`], {
    input: JSON.stringify(fixtures),
    encoding: 'utf8',
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const text = render()
  if (process.argv.includes('--check')) {
    if (readFileSync(target, 'utf8') !== text) {
      console.error('src/tools/fixtures.generated.json is stale: run `pnpm fixtures`.')
      process.exit(1)
    }
  } else writeFileSync(target, text)
}
