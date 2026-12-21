import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import config from '../../vitest.config'
import { root } from './helpers'

// #593: a shell that exports DEMO_MAILBOX turned core-db's code requests into 429. CI sets no
// mailbox, so only this test holds the setup file that removes it in a session.
const SETUP = 'apps/core/src/test-env.ts'
type Project = { test?: { name?: string; setupFiles?: string | string[] } }
const projects = (config.test?.projects ?? []) as Project[]
const setupOf = (name: string) => {
  const files = projects.find((p) => p.test?.name === name)?.test?.setupFiles ?? []
  return Array.isArray(files) ? files : [files]
}

describe("the core tests' environment", () => {
  it('starts every core test file without the shell’s demo mailbox', () => {
    for (const name of ['core-unit', 'core-db']) {
      expect(setupOf(name).includes(SETUP), name).toBe(true)
    }
    const source = readFileSync(join(root, SETUP), 'utf8')
    expect(/^delete process\.env\.DEMO_MAILBOX$/m.test(source)).toBe(true)
  })

  // Lot 6: the shell may hold the platform's screening key; a test never spends its credits.
  it('starts every core test file without a live screening key', () => {
    const source = readFileSync(join(root, SETUP), 'utf8')
    expect(/^delete process\.env\.OPENSANCTIONS_API_KEY$/m.test(source)).toBe(true)
  })
})
