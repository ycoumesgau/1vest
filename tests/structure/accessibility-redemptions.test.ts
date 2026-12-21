import { describe, expect, it } from 'vitest'
// @ts-expect-error: a plain ES module of the repository's scripts, with no declarations.
import { REDEMPTION_READS } from '../../scripts/accessibility-backoffice-redemptions.mjs'
// @ts-expect-error: a plain ES module of the repository's scripts, with no declarations.
import { HOLDER_ID, partnerRead } from '../../scripts/accessibility-partner.mjs'

type Line = {
  status: string
  kind: string
  requestedAt: string
  paidAt: string | null
  navExample: boolean
  reference: string | null
}

/**
 * The redemption states the accessibility audit draws (#439, step 2): the stand-ins answer the
 * branches D2 v166 and D3 v161 drew, so that a page the audit passes holds them.
 */
describe('the redemption states in the accessibility audit', () => {
  const reads = REDEMPTION_READS as Record<string, unknown>
  const list = Object.entries(reads).find(([k]) => k.endsWith('/redemptions'))?.[1] as {
    items: Line[]
    page: { current: number; pages: number }
    next: { lines: { request: Line }[] }
  }

  it('gives BO-83 a list of more than one page, oldest first, one line of each state', () => {
    // D3 v161 17: the pager and « Demandes 1 à 50 sur N » are drawn on a first page of several.
    expect(list.page.current === 1 && list.page.pages > 1).toBe(true)
    const days = list.items.map((l) => l.requestedAt)
    expect(days).toEqual([...days].sort())
    const states = new Set(list.items.map((l) => l.status))
    for (const s of [
      'awaiting_confirmation',
      'requested',
      'cancelled',
      'centralised',
      'executed',
      'not_executed',
    ]) {
      expect([s, states.has(s)]).toEqual([s, true])
    }
    const executed = list.items.filter((l) => l.status === 'executed')
    // « Payé le … » and « À payer au plus tard le … », and the NAV « d'exemple » (D3 v161 16).
    expect(executed.some((l) => l.paidAt !== null)).toBe(true)
    expect(executed.some((l) => l.paidAt === null)).toBe(true)
    expect(list.items.some((l) => l.navExample)).toBe(true)
    expect(list.items.some((l) => l.kind === 'amount')).toBe(true)
  })

  it('puts a request by amount in the run of step 2 (D3 v161 15)', () => {
    const kinds = list.next.lines.map((l) => l.request.kind)
    expect(kinds.includes('amount') && kinds.includes('units')).toBe(true)
  })

  it('gives PAR-21 the firm’s draft, and its units held as « Un autre brouillon »', () => {
    const lines = partnerRead(`/v1/partner/holders/${HOLDER_ID}/redemption-requests`).body as {
      items: Line[]
    }
    expect(lines.items.some((l) => l.status === 'draft' && l.reference === null)).toBe(true)
    const terms = partnerRead(`/v1/partner/holders/${HOLDER_ID}/redemption-terms`).body as {
      inRequests: { reference: string | null }[]
    }
    expect(terms.inRequests.some((r) => r.reference === null)).toBe(true)
    expect(terms.inRequests.some((r) => r.reference !== null)).toBe(true)
  })
})
