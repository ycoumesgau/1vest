import { describe, expect, it } from 'vitest'
import { type PhaseKey, type PhaseState, phasesOf } from './tunnel'

const states = (phases: ReturnType<typeof phasesOf>) =>
  Object.fromEntries(phases.map((p) => [p.key, p.lockedBy ? `${p.state}:${p.lockedBy}` : p.state]))

describe('the five phases of an institutional subscription (investor PRD 10.1)', () => {
  it('keeps the fixed order', () => {
    expect(phasesOf('invited', false).map((p) => p.key)).toEqual<PhaseKey[]>([
      'vehicle',
      'entity_file',
      'commitment',
      'signatures',
      'acceptance',
    ])
  })

  it('opens the file and the commitment once the entity is chosen', () => {
    expect(states(phasesOf('invited', false))).toEqual({
      vehicle: 'current',
      entity_file: 'locked:vehicle',
      commitment: 'locked:vehicle',
      signatures: 'locked:file_approval',
      acceptance: 'locked:signatures',
    })
    expect(states(phasesOf('kyb_in_progress', false))).toEqual({
      vehicle: 'done',
      entity_file: 'current',
      commitment: 'open',
      signatures: 'locked:file_approval',
      acceptance: 'locked:signatures',
    })
  })

  it('fills the commitment while the file is in review, without opening the signatures', () => {
    expect(states(phasesOf('kyb_in_progress', true))).toMatchObject({
      entity_file: 'current',
      commitment: 'done',
      signatures: 'locked:file_approval',
    })
  })

  it('keeps the signatures locked by the commitment once the file is approved (#66)', () => {
    expect(states(phasesOf('compliance_approved', false))).toMatchObject({
      entity_file: 'done',
      commitment: 'current',
      signatures: 'locked:commitment',
    })
    expect(states(phasesOf('compliance_approved', true))).toMatchObject({
      commitment: 'done',
      signatures: 'current',
      acceptance: 'locked:signatures',
    })
  })

  it('waits on 1vest once signed, and ends confirmed', () => {
    expect(states(phasesOf('signed', true))).toMatchObject({
      signatures: 'done',
      acceptance: 'waiting',
    })
    expect(Object.values(states(phasesOf('commitment_confirmed', true)))).toEqual<PhaseState[]>(
      Array(5).fill('done'),
    )
  })

  it('keeps the commitment done once signed, whatever a newer text asks', () => {
    // A signature on paper (BO-61) or a version of INV-67's texts published after the signatures:
    // what was signed stands.
    expect(states(phasesOf('signed', false))).toMatchObject({
      commitment: 'done',
      signatures: 'done',
      acceptance: 'waiting',
    })
    expect(Object.values(states(phasesOf('commitment_confirmed', false)))).toEqual<PhaseState[]>(
      Array(5).fill('done'),
    )
  })

  it('gives no current phase nor reason once cancelled', () => {
    const phases = phasesOf('cancelled', false)
    expect(phases.every((p) => p.state === 'locked' && p.lockedBy === null)).toBe(true)
  })
})
