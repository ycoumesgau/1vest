import { describe, expect, it } from 'vitest'
import type { CatalogueFund, ClientLine } from './core'
import { clientChoices, clientDocMeta, fundChoices, isFresh, picked } from './documents-page'

const fund = (
  id: string,
  over: { status?: string; firm?: boolean; held?: boolean; retail?: boolean } = {},
) =>
  ({
    id,
    name: `Fund ${id}`,
    status: over.status ?? 'open',
    heldByClients: over.held ?? false,
    shareClasses: [
      {
        id: `${id}-A`,
        code: 'A',
        retailJourneys: over.retail !== false,
        openToFirm: over.firm ?? true,
      },
    ],
  }) as unknown as CatalogueFund

describe('PAR-50 funds', () => {
  it('keeps the funds the firm sells and the ones its clients hold, in order', () => {
    const list = fundChoices([
      fund('sold'),
      fund('notfirm', { firm: false }),
      fund('held', { status: 'closed', firm: false, held: true }),
      fund('closed', { status: 'closed' }),
      fund('pro', { retail: false }),
    ])
    expect(list.map((c) => c.value)).toEqual(['sold', 'held'])
    expect(list[0]?.label).toBe('Fund sold')
  })
})

describe('PAR-50 clients', () => {
  it('sorts the clients by name, accents aside', () => {
    const line = (id: string, name: string) => ({ id, name }) as ClientLine
    expect(
      clientChoices([line('1', 'Vételay'), line('2', 'Étienne'), line('3', 'Albane')], 'fr').map(
        (c) => c.value,
      ),
    ).toEqual(['3', '2', '1'])
  })
})

describe('the choice the address names', () => {
  const choices = [{ value: 'a' }, { value: 'b' }]
  it('takes it when the list holds it', () => {
    expect(picked(choices, 'b')).toBe('b')
  })
  it('falls back to the first, and to null on an empty list', () => {
    expect(picked(choices, 'zzz')).toBe('a')
    expect(picked(choices, undefined)).toBe('a')
    expect(picked([], 'a')).toBeNull()
  })
})

describe('« Nouveau »', () => {
  const now = new Date('2026-11-30T12:00:00Z')
  it('marks a document published in the last 30 days', () => {
    expect(isFresh({ publishedAt: '2026-11-01T12:00:01Z' }, now)).toBe(true)
    expect(isFresh({ publishedAt: '2026-10-31T12:00:00Z' }, now)).toBe(false)
  })
  it('never marks a document the adviser already opened', () => {
    expect(isFresh({ publishedAt: '2026-11-25T12:00:00Z', openedByMe: true }, now)).toBe(false)
    expect(isFresh({ publishedAt: '2026-11-25T12:00:00Z', openedByMe: false }, now)).toBe(true)
  })
  it('never marks an undated or future document', () => {
    expect(isFresh({ publishedAt: null }, now)).toBe(false)
    expect(isFresh({ publishedAt: '2026-12-01' }, now)).toBe(false)
    expect(isFresh({ publishedAt: 'not a date' }, now)).toBe(false)
  })
})

describe('the line under a client document', () => {
  it('gives the kind unless the title says it, and the day when dated', () => {
    expect(
      clientDocMeta(
        { title: 'Déclaration d’adéquation', category: 'suitability_report', publishedAt: null },
        'fr',
      ),
    ).toBe('')
    expect(
      clientDocMeta({ title: 'Scan 1', category: 'identity', publishedAt: '2026-11-12' }, 'fr'),
    ).toBe('Pièce d’identité · 12/11/2026')
  })
})
