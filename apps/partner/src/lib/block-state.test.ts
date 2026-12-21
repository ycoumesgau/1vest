import { describe, expect, it } from 'vitest'
import { blockStateKey, blockStateTone } from './block-state'

describe('a block of the client’s file (PAR-20, PAR-21)', () => {
  it('reads awaiting validation once she confirmed it, not « À mettre à jour » (#709)', () => {
    expect(blockStateKey('pending_validation')).toBe('partner.client.block.pending_validation')
    expect(blockStateTone('pending_validation')).toBe('info')
    expect(blockStateKey('up_to_date')).toBe('partner.client.block.up_to_date')
    expect(blockStateKey('missing')).toBe('partner.client.block.missing')
    expect([blockStateKey('overdue'), blockStateKey('due_soon')]).toEqual([
      'partner.client.block.to_update',
      'partner.client.block.to_update',
    ])
    expect([blockStateTone('up_to_date'), blockStateTone('missing')]).toEqual([
      'success',
      'warning',
    ])
  })
})
