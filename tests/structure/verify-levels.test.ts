import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readJson, root } from './helpers'

type Step = { name: string; run: string }
type Levels = { fast: Step[]; full: Step[] }

// A Vitest project that no level of verify.mjs names never runs, in a session or in CI.
const projects = [
  ...readFileSync(join(root, 'vitest.config.ts'), 'utf8').matchAll(/\bname: '([\w-]+)'/g),
].map((m) => m[1] as string)
const levels = readJson<Levels>('verify.config.json')
const named = (steps: Step[]) =>
  steps.flatMap((step) => [...step.run.matchAll(/--project ([\w-]+)/g)].map((m) => m[1]))

describe('the levels of verify.mjs', () => {
  it('run every Vitest project: the database one in the full level, every other in the fast one', () => {
    expect(projects.length).toBeGreaterThan(4)
    const fast = named(levels.fast)
    const full = named(levels.full)
    expect(projects.filter((name) => name !== 'core-db' && !fast.includes(name))).toEqual([])
    expect(full.includes('core-db')).toBe(true)
    expect([...fast, ...full].filter((name) => !projects.includes(name as string))).toEqual([])
  })
})
