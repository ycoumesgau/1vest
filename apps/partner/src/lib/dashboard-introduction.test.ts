// « Ce qui attend de vous » (D2 PAR-20 · Mise en relation, états, state 1): a request 1vest
// proposed leads to its page (#253, PR #271).
import { describe, expect, it } from 'vitest'
import type { DashboardLine } from './core'
import { hrefOf } from './dashboard'

describe('PAR-10, a request 1vest proposed', () => {
  it('opens PAR-20-relation', () => {
    const line = {
      kind: 'introduction_proposed',
      introductionId: 'i1',
      clientName: 'Inès Kervella',
      since: '2026-11-30T08:46:00Z',
    } as DashboardLine
    expect(hrefOf(line)).toBe('/clients/relations/i1')
  })

  it('opens the clients’ list when core names no request', () => {
    const line = { kind: 'introduction_proposed', clientName: 'Inès Kervella' } as DashboardLine
    expect(hrefOf(line)).toBe('/clients')
  })
})
