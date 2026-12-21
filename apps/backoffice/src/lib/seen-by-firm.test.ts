// BO-31 « Documents », « Vu par »: what the referent firm reads of a holder's documents.
import { describe, expect, it } from 'vitest'
import type { DocumentRow } from './core'
import type { HolderOrder } from './records'
import { seenByFirm } from './seen-by-firm'

const doc = (more: Partial<DocumentRow>): DocumentRow => ({
  id: 'd',
  class: 'personal',
  category: 'proof',
  title: 'Justificatif',
  subscriptionId: null,
  investorFileId: null,
  mimeType: 'application/pdf',
  sizeBytes: 1,
  source: 'generated',
  publishedAt: null,
  ...more,
})
const orders = [
  { id: 's-advised', channel: 'advised' },
  { id: 's-direct', channel: 'direct' },
] as HolderOrder[]

describe('seenByFirm', () => {
  it('reads her own documents and an advised order’s, never a direct order’s', () => {
    expect(
      [doc({}), doc({ subscriptionId: 's-advised' }), doc({ subscriptionId: 's-direct' })].map(
        (d) => seenByFirm(d, true, orders),
      ),
    ).toEqual([true, true, false])
    expect(seenByFirm(doc({}), false, orders)).toBe(false)
  })

  it('reads a redemption’s notice only when the firm prepared the request (#841)', () => {
    const notice = (firmReads: boolean) =>
      doc({ category: 'contract_note', redemption: { centralisation: '2026-12-31', firmReads } })
    expect([
      seenByFirm(notice(true), true, orders),
      seenByFirm(notice(false), true, orders),
    ]).toEqual([true, false])
  })

  it('reads a subscription’s notice as core says, even of an advised order (#919, #253)', () => {
    const notice = (firmReads: boolean) =>
      doc({
        category: 'contract_note',
        subscriptionId: 's-advised',
        subscriptionNotice: { fund: '1vest Capital Europe 3', firmReads },
      })
    expect([
      seenByFirm(notice(true), true, orders),
      seenByFirm(notice(false), true, orders),
    ]).toEqual([true, false])
  })
})
