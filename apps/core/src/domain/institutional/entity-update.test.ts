import { describe, expect, it } from 'vitest'
import { OPEN_TO_HOLDER } from '../files/blocks'
import { cardState, sendable, TEAM_OPEN, UPDATE_OPEN, updateOpen } from './entity-update'
import { fieldsOf } from './entity-update-edit'

describe('INV-71 an entity file whose update is open', () => {
  it('is update_due or restricted, nothing else', () => {
    expect(updateOpen({ status: 'update_due' })).toBe(true)
    expect(updateOpen({ status: 'restricted' })).toBe(true)
    for (const status of [
      'draft',
      'submitted',
      'in_review',
      'info_requested',
      'approved',
      'rejected',
      null,
    ])
      expect(updateOpen({ status })).toBe(false)
  })
})

describe('INV-71 the statuses the team writes its entity file in (#1224)', () => {
  it('are those open to it and those of its open update, overdue included', () => {
    expect([...TEAM_OPEN].sort()).toEqual([...new Set([...OPEN_TO_HOLDER, ...UPDATE_OPEN])].sort())
  })
})

describe('INV-71 a card of the update (D1 v249, v52 12)', () => {
  const card = (v: Partial<Parameters<typeof cardState>[0]>) =>
    cardState({ confirmed: false, changed: false, renewed: false, owed: 0, ...v })
  it('is to confirm while an item is owed or nothing was done, else changed or confirmed', () => {
    expect(card({})).toBe('to_confirm')
    expect(card({ confirmed: true })).toBe('confirmed')
    // A piece renewed confirms the card (v52 12 a, « Personnes »).
    expect(card({ renewed: true })).toBe('confirmed')
    // An expired piece opens the card again, confirmed or changed.
    expect(card({ confirmed: true, owed: 1 })).toBe('to_confirm')
    expect(card({ changed: true, owed: 2 })).toBe('to_confirm')
    expect(card({ changed: true })).toBe('changed')
    expect(card({ changed: true, confirmed: true, renewed: true })).toBe('changed')
  })

  it('is in progress while a change opened from it is not saved, owed or not ((suite) v61 4 e)', () => {
    expect(card({ inProgress: true })).toBe('in_progress')
    expect(card({ inProgress: true, owed: 1, confirmed: true })).toBe('in_progress')
    expect(card({ inProgress: true, changed: true })).toBe('in_progress')
  })

  it('lets the update go once every card is confirmed or changed', () => {
    expect(sendable(['confirmed', 'changed', 'confirmed'])).toBe(true)
    expect(sendable(['confirmed', 'to_confirm'])).toBe(false)
    expect(sendable([])).toBe(false)
    expect(sendable(['confirmed', 'changed', 'in_progress'])).toBe(false)
  })
})

describe('INV-71 the tax residences changed (D1 (suite) v67 1 e)', () => {
  const was = { answers: { residences: [{ country: 'FR', tin: '1' }], us: 'no' } }
  it('names a number changed in the same countries « numéro fiscal »', () => {
    expect(
      fieldsOf(was, { answers: { residences: [{ country: 'FR', tin: '2' }], us: 'no' } }),
    ).toEqual(['answers.tin'])
  })
  it('names a country added or changed « résidence fiscale »', () => {
    expect(
      fieldsOf(was, {
        answers: { residences: [{ country: 'FR', tin: '1' }, { country: 'BE' }], us: 'yes' },
      }),
    ).toEqual(['answers.residences', 'answers.us'])
  })
})
