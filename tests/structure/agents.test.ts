import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { root } from './helpers'

// Token economy (`docs/agents/token-economy.md`): every agent launched names its model and its
// effort. An agent file without them runs on the model of whoever launches it, and Claude Code
// reads the front matter only when it opens the file.
const dir = join(root, '.claude', 'agents')
const agents = readdirSync(dir).filter((name) => name.endsWith('.md'))
const MODELS = ['haiku', 'sonnet', 'opus', 'fable']
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max']

// The owner's pairs of 14 December 2026.
const PAIRS: Record<string, { name: string; model: string; effort: string }> = {
  'Explore.md': { name: 'Explore', model: 'haiku', effort: 'low' },
  'reviewer-conformity.md': { name: 'reviewer-conformity', model: 'opus', effort: 'high' },
  'reviewer-prototype.md': { name: 'reviewer-prototype', model: 'opus', effort: 'medium' },
  'reviewer-risk.md': { name: 'reviewer-risk', model: 'opus', effort: 'high' },
}

const frontMatter = (file: string) => {
  const head = readFileSync(join(dir, file), 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? ''
  const field = (key: string) => {
    const lines = head.match(new RegExp(`^${key}:.*$`, 'gm')) ?? []
    return lines.length === 1 ? (lines[0].match(/^\w+: *(\S+) *$/)?.[1] ?? '') : ''
  }
  return { name: field('name'), model: field('model'), effort: field('effort') }
}

describe('the agent definitions', () => {
  it('exist', () => {
    expect(agents.length > 0).toBe(true)
  })
  it.each(agents)('%s opens with its front matter, a name, its model and its effort', (file) => {
    const { name, model, effort } = frontMatter(file)
    expect(name.length > 0).toBe(true)
    expect(MODELS.includes(model)).toBe(true)
    expect(EFFORTS.includes(effort)).toBe(true)
  })
  it('each has its pair written in the table', () => {
    expect([...agents].sort()).toEqual(Object.keys(PAIRS).sort())
  })
  it.each(Object.keys(PAIRS))('%s keeps the pair the owner chose', (file) => {
    expect(frontMatter(file)).toEqual(PAIRS[file])
  })
})
