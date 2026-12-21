import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { texts } from '../texts.generated.js'
import { FAMILY, SILENT, spokenStep, stepOf } from './steps.js'

const portal = readFileSync(
  join(import.meta.dirname, '../../../../packages/portal/src/assistant/turn.ts'),
  'utf8',
)

/** The entries of a `{ name: 'value', … }` table of the portal's file. */
function tableOf(name: string) {
  const block = portal.match(new RegExp(`const ${name}[^{]*\\{([^}]*)\\}`))?.[1] ?? ''
  return Object.fromEntries([...block.matchAll(/(\w+): '(\w+)'/g)].map((m) => [m[1], m[2]]))
}

describe('the step lines', () => {
  it('are the chat’s: the same families and the same silent tools as the portal', () => {
    expect(FAMILY).toEqual(tableOf('FAMILY'))
    const silent = portal.match(/const SILENT = new Set\(\[([^\]]*)\]\)/)?.[1] ?? ''
    expect([...SILENT].sort()).toEqual([...silent.matchAll(/'(\w+)'/g)].map((m) => m[1]).sort())
  })

  it('names a line for every family, in both languages', () => {
    for (const family of new Set([...Object.values(FAMILY), 'other'])) {
      const key = `assistant.step.${family}`
      expect(key in texts.fr && key in texts.en).toBe(true)
    }
  })

  it('says nothing for a silent tool, and « Je cherche » for one it does not know', () => {
    expect(stepOf('get_portfolio')).toBe('assistant.step.portfolio')
    expect(stepOf('suggest_follow_ups')).toBeNull()
    expect(stepOf('open_screen')).toBeNull()
    expect(stepOf('a_new_tool')).toBe('assistant.step.other')
  })

  it('ends a line with a full stop when spoken', () => {
    expect(spokenStep('Je consulte votre portefeuille…')).toBe('Je consulte votre portefeuille. ')
  })
})
