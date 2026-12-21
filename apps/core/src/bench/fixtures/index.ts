/**
 * The bench's fixtures as committed (`data.json`), and the check that they still match the seed.
 * `data.json` is written by `buildFixtures()` (`pnpm --filter @1vest/core bench
 * --write-fixtures`); the runner refuses to run when the seed has moved since, so that a score
 * is never measured against figures the seed no longer holds.
 */
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildFixtures } from './build'
import type { Fixtures } from './types'

export const FIXTURES_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'data.json')

export const serialiseFixtures = (f: Fixtures) => `${JSON.stringify(f, null, 2)}\n`

export const loadFixtures = (): Fixtures =>
  JSON.parse(readFileSync(FIXTURES_FILE, 'utf8')) as Fixtures

/** The parts of the committed fixtures that differ from what the seed builds today. */
export function fixtureDrift(committed: Fixtures = loadFixtures()): string[] {
  const fresh = buildFixtures()
  return (Object.keys(fresh) as (keyof Fixtures)[]).filter(
    (k) => JSON.stringify(fresh[k]) !== JSON.stringify(committed[k]),
  )
}

/** Lays JSON files out as the repository's formatter does, so that a commit of them stays green. */
export const formatJson = (files: string[]) =>
  execFileSync('pnpm', ['exec', 'biome', 'format', '--write', ...files], { stdio: 'ignore' })

/** Writes `data.json`, then lets Biome lay it out. */
export function writeFixtures(): void {
  writeFileSync(FIXTURES_FILE, serialiseFixtures(buildFixtures()))
  formatJson([FIXTURES_FILE])
}
