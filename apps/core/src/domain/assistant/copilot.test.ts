import { describe, expect, it } from 'vitest'
import { byExpiry, compare, differsFromDeclaration, monthsAfter } from './copilot'

describe('the expiry horizon of the cross-check (BO-46)', () => {
  it('is the same day some months on', () => {
    expect(monthsAfter('2026-12-01', 3)).toBe('2027-03-01')
    expect(monthsAfter('2026-11-15', 3)).toBe('2027-02-15')
  })
  it('is the last day of a shorter month, never a day of the next one', () => {
    expect(monthsAfter('2026-11-30', 3)).toBe('2027-02-28')
    expect(monthsAfter('2027-11-30', 3)).toBe('2028-02-29')
    expect(monthsAfter('2027-03-31', 3)).toBe('2027-06-30')
  })
})

describe('what differs between a listed person and the holder (BO-46, a screening hit)', () => {
  it('is the same whatever the case and the accents, different otherwise, unknown when one is missing', () => {
    expect(compare('Saint-Étienne', ' saint-etienne ')).toBe('same')
    expect(compare('FR', 'BE')).toBe('different')
    expect(compare('1980-02-03', null)).toBe('unknown')
    expect(compare('', 'FR')).toBe('unknown')
  })
})

type Line = Parameters<typeof byExpiry>[0][number]
const piece = (
  pieceId: string,
  expiresOn: string | null,
  read?: Partial<{ expiresOn: string; warning: string }>,
): Line => ({
  pieceId,
  kind: 'identity_document',
  kindLabel: pieceId,
  status: 'accepted',
  expiresOn,
  hasDocument: true,
  decidedAt: null,
  automaticReading: read
    ? {
        read: true,
        differsFromDeclaration: null,
        warning: read.warning ?? null,
        expiresOn: read.expiresOn ?? null,
        documentDate: null,
      }
    : null,
})

describe('what the cross-check says has expired or is about to (BO-46)', () => {
  it('puts each piece on the right side of today and of the horizon, both included', () => {
    const { expired, expiring } = byExpiry(
      [
        piece('yesterday', '2026-11-30'),
        piece('today', '2026-12-01'),
        piece('horizon', '2027-03-01'),
        piece('after', '2027-03-02'),
        piece('far', '2031-05-10'),
        piece('none', null),
        piece('read', null, { expiresOn: '2027-01-15' }),
        piece('old', null, { warning: 'document_too_old' }),
      ],
      '2026-12-01',
      '2027-03-01',
    )
    expect(expired.map((p) => p.pieceId)).toEqual(['yesterday', 'old'])
    expect(expiring.map((p) => p.pieceId)).toEqual(['today', 'horizon', 'read'])
  })
})

describe('what the automatic reading found to differ (BO-46, foundations 11.2)', () => {
  it('is a fact of a comparison the reading refused, never its proposal', () => {
    expect(
      differsFromDeclaration({ state: 'proposed', decision: 'reject', rule: 'holder_name' }),
    ).toBe('holder_name')
    expect(
      differsFromDeclaration({ state: 'proposed', decision: 'accept', rule: 'holder_name' }),
    ).toBe(null)
    expect(
      differsFromDeclaration({ state: 'proposed', decision: 'reject', rule: 'unreadable' }),
    ).toBe(null)
    expect(differsFromDeclaration({ state: 'failed', decision: 'reject', rule: 'address' })).toBe(
      null,
    )
    expect(differsFromDeclaration(null)).toBe(null)
  })
})
