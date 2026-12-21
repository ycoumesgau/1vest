import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { coreReason } from './refusal-params'
import { REFUSAL_REASONS, requirementBody } from './requests'

/**
 * `core`'s codes, read from its file (the back office may not import `core`, AGENTS.md rule 5),
 * so that a code added or renamed there turns this red (#322).
 */
const CORE = [
  ...(
    readFileSync(
      join(import.meta.dirname, '../../../core/src/domain/files/refusal.ts'),
      'utf8',
    ).match(/REFUSAL_REASONS = \[([^\]]*)\]/)?.[1] ?? ''
  ).matchAll(/'([a-z_]+)'/g),
].map((m) => m[1])

describe('a piece refused from the panel (D3 v123, #689)', () => {
  it('names each of the panel’s reasons by a code core knows', () => {
    expect(REFUSAL_REASONS.map(coreReason)).toEqual(CORE)
  })

  it('sends the code and the words the sender reads; a free refusal is « Autre »', () => {
    expect(requirementBody('reject', 'wrong_person', 'Pas à son nom.')).toEqual({
      reason: 'wrong_person',
      message: 'Pas à son nom.',
    })
    expect(requirementBody('reject', '', 'Flou.')).toEqual({ reason: 'other', message: 'Flou.' })
    expect(requirementBody('waive', '', 'Reçu par courrier')).toEqual({
      reason: 'Reçu par courrier',
    })
  })
})
