import { describe, expect, it } from 'vitest'
import { dossierPath, entityKey, fileAt, holderOf } from './file-key'

describe('Which entity file a dossier page works on (#1176)', () => {
  it("reaches an order's file by the order, as before", () => {
    expect(fileAt('sub-1')`/tax/form`).toBe('subscriptions/sub-1/entity-file/tax/form')
    expect(fileAt('sub-1')``).toBe('subscriptions/sub-1/entity-file')
    expect(dossierPath('sub-1')).toBe('/engagement/sub-1/dossier')
    expect(holderOf('sub-1')).toBeNull()
  })

  it("reaches an entity's own file by its holder, outside any order", () => {
    const key = entityKey('h-1')
    expect(holderOf(key)).toBe('h-1')
    expect(fileAt(key)`/people/${'p-1'}/card`).toBe('holders/h-1/entity-file/people/p-1/card')
    expect(dossierPath(key)).toBe('/entites/h-1/dossier')
  })

  it('makes a path unsafe when an id is not one segment, so no call leaves', () => {
    expect(fileAt('a/b')`/tax`).toContain('!')
    expect(fileAt(entityKey('a/../b'))`/tax`).toContain('!')
    expect(fileAt(entityKey(''))`/tax`).toContain('!')
    expect(fileAt('sub-1')`/people/${'x?y'}/card`).toContain('!')
    expect(dossierPath(entityKey('a/b'))).toContain('!')
    expect(dossierPath('a/b')).toContain('!')
  })
})
