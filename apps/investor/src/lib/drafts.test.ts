import { describe, expect, it } from 'vitest'
import { deletedHref, deletedOf, draftOn, parisDay, TO_COMPLETE } from './drafts'

describe('her own draft (D1 v236)', () => {
  it('completes her draft and an order back to her on « Continuer » of the declarations', () => {
    expect(TO_COMPLETE.includes('draft')).toBe(true)
    expect(TO_COMPLETE.includes('awaiting_investor')).toBe(true)
    expect(TO_COMPLETE.includes('awaiting_signature')).toBe(false)
  })

  it('lands on INV-33 with the day in Paris she started it, never the day in UTC', () => {
    expect(parisDay('2026-11-30T23:30:00Z')).toBe('2026-12-01')
    expect(deletedHref({ fundId: 'f 1', createdAt: '2026-11-30T23:30:00Z' })).toBe(
      '/souscriptions?supprime=f%201&le=2026-12-01',
    )
  })

  it('says a draft deleted only for a fund of the catalogue and a day that is one', () => {
    const catalogue = [{ id: 'f1', name: '1vest Capital Europe 3' }]
    expect(deletedOf({ supprime: 'f1', le: '2026-12-01' }, catalogue)).toEqual({
      fund: '1vest Capital Europe 3',
      day: '2026-12-01T12:00:00Z',
    })
    expect(deletedOf({ supprime: 'f1', le: '2026-13-01' }, catalogue)).toBe(null)
    expect(deletedOf({ supprime: 'f1', le: '2026-02-30' }, catalogue)).toBe(null)
    expect(deletedOf({ supprime: 'f1', le: '01/12/2026' }, catalogue)).toBe(null)
    expect(deletedOf({ supprime: 'f2', le: '2026-12-01' }, catalogue)).toBe(null)
    expect(deletedOf({}, catalogue)).toBe(null)
  })

  it('finds her newest draft on the fund, for the holder she subscribes as', () => {
    const subs = [
      { id: 'a', status: 'draft', fundId: 'f1', holderId: 'h1', createdAt: '2026-11-30T09:00:00Z' },
      { id: 'b', status: 'draft', fundId: 'f1', holderId: 'h1', createdAt: '2026-12-01T09:00:00Z' },
      { id: 'c', status: 'draft', fundId: 'f1', holderId: 'h2', createdAt: '2026-12-01T10:00:00Z' },
      {
        id: 'd',
        status: 'awaiting_adviser',
        fundId: 'f1',
        holderId: 'h1',
        createdAt: '2026-12-01T11:00:00Z',
      },
      { id: 'e', status: 'draft', fundId: 'f2', holderId: 'h1', createdAt: '2026-12-01T12:00:00Z' },
    ]
    expect(draftOn(subs, 'f1', 'h1')?.id).toBe('b')
    expect(draftOn(subs, 'f3', 'h1')).toBe(undefined)
  })
})
