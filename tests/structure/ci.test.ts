import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { root } from './helpers'

type Step = { uses?: string; run?: string }
type Job = {
  'runs-on'?: string
  permissions?: unknown
  steps?: Step[]
  services?: Record<string, { image?: string }>
}
type Workflow = { on?: unknown; permissions?: unknown; jobs?: Record<string, Job> }

const workflows = readdirSync(join(root, '.github/workflows')).map((name) => ({
  name,
  workflow: parse(readFileSync(join(root, '.github/workflows', name), 'utf8')) as Workflow,
}))

const triggers = (on: unknown): string[] =>
  typeof on === 'string' ? [on] : Array.isArray(on) ? on : Object.keys(on ?? {})

describe('CI', () => {
  it('reads the repository only: top-level permissions are exactly contents: read', () => {
    for (const { name, workflow } of workflows) {
      expect(workflow.permissions, name).toEqual({ contents: 'read' })
    }
  })

  it('grants no job a permission of its own', () => {
    for (const { name, workflow } of workflows) {
      for (const [job, definition] of Object.entries(workflow.jobs ?? {})) {
        expect(definition.permissions, `${name}: ${job}`).toBeUndefined()
      }
    }
  })

  it('never runs on triggers that hand secrets to a fork', () => {
    for (const { name, workflow } of workflows) {
      expect(triggers(workflow.on), name).not.toContain('pull_request_target')
      expect(triggers(workflow.on), name).not.toContain('workflow_run')
    }
  })

  it('never interpolates an expression into a shell command (values go through env)', () => {
    for (const { name, workflow } of workflows) {
      for (const [job, definition] of Object.entries(workflow.jobs ?? {})) {
        for (const step of definition.steps ?? []) {
          expect(step.run ?? '', `${name}: ${job}`).not.toMatch(/\$\{\{/)
        }
      }
    }
  })

  it('pins every service image by digest', () => {
    for (const { name, workflow } of workflows) {
      for (const [job, definition] of Object.entries(workflow.jobs ?? {})) {
        for (const service of Object.values(definition.services ?? {})) {
          expect(service.image ?? '', `${name}: ${job}`).toMatch(/@sha256:[0-9a-f]{64}$/)
        }
      }
    }
  })

  it('pins every action by commit', () => {
    for (const { name, workflow } of workflows) {
      for (const definition of Object.values(workflow.jobs ?? {})) {
        for (const step of definition.steps ?? []) {
          if (step.uses) expect(step.uses, name).toMatch(/@[0-9a-f]{40}$/)
        }
      }
    }
  })

  it('runs on a named runner image, never latest', () => {
    for (const { name, workflow } of workflows) {
      for (const [job, definition] of Object.entries(workflow.jobs ?? {})) {
        expect(definition['runs-on'], `${name}: ${job}`).toMatch(/^ubuntu-\d{2}\.\d{2}$/)
      }
    }
  })
})
