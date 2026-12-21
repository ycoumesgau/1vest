import { describe, expect, it } from 'vitest'
import type { DocumentRow } from './core'
import { decisionHeld, payerEvidence } from './payer-case'

const doc = (id: string, over: Partial<DocumentRow>): DocumentRow => ({
  id,
  class: 'personal',
  category: 'other',
  title: id,
  subscriptionId: null,
  investorFileId: null,
  mimeType: 'application/pdf',
  sizeBytes: 1,
  source: 'upload',
  publishedAt: '2026-12-01T09:00:00Z',
  ...over,
})

describe('another payer (BO-80, #897)', () => {
  it('offers as evidence only the personal documents published, never one held', () => {
    const shown = payerEvidence([
      doc('a', {}),
      doc('held', { publishedAt: null }),
      doc('fund', { class: 'fund' }),
    ])
    expect(shown.map((d) => d.id)).toEqual(['a'])
  })

  it('holds the decision while the order is not approved', () => {
    expect(decisionHeld('approved')).toBe(false)
    expect(['under_review', 'funded', 'signed'].every(decisionHeld)).toBe(true)
  })
})
