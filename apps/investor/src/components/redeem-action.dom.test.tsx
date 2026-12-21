// INV-21 « Demander un rachat » (#897): offered to a signatory of the holder only. A viewer or a
// preparer reads the position; `core` refuses them the request (`redemption.request`). In its
// place, where a signatory would get one, the line of D1 suite v10 `PositionLecteur`.

import { describe, expect, it, vi } from 'vitest'
import type { Position } from '@/lib/core'
import type { Texts } from '@/lib/text'

const who = vi.hoisted(() => ({
  role: 'signatory' as string | null,
  terms: { open: true, nav: { value: 1 }, availableScaled: 1000, dates: {} } as Record<
    string,
    unknown
  >,
}))
vi.mock('react', async (load) => ({ ...(await load<object>()), cache: (f: unknown) => f }))
vi.mock('next/link', () => ({ default: () => null }))
vi.mock('@/lib/core', () => ({
  holderRole: async () => who.role,
  api: {
    holder: async () => ({
      type: 'person',
      person: { civility: 'Mme', firstNames: 'Camille', lastName: 'Vasseur' },
      // Her adviser: the window of advised units would show to a signatory.
      referent: { name: 'Florent Adviser', email: 'demo@example.test' },
    }),
  },
}))
vi.mock('@1vest/portal/redemptions/server', () => ({
  redemptionCalls: () => ({ terms: async () => who.terms }),
}))

const { redeemAction } = await import('./redeem-action')
const x = { say: (k: string) => k, day: (d: string) => d, l: 'fr' } as unknown as Texts
const position = {
  id: 'p-1',
  shareClass: { id: 'c-1' },
  unitsScaled: 1000,
  nav: { date: '2026-11-13', value: '105.00' },
} as unknown as Position
const LINE = { key: 'inv.pos.viewer.person', name: 'Camille Vasseur' }

const evergreen = { fundType: 'evergreen', liquidity: { redemption: 'monthly', from: null } }
const closed = { fundType: 'closed_end', liquidity: { redemption: null, from: null } }

describe('« Demander un rachat » (INV-21, #897)', () => {
  it('is offered to a signatory of the holder', async () => {
    who.role = 'signatory'
    who.terms = { open: true, nav: { value: 1 }, availableScaled: 1000, dates: {} }
    const offered = await redeemAction('h-1', position, x, evergreen)
    expect(offered?.action != null && offered.viewer === null).toBe(true)
  })

  it('offers the adviser’s window on advised units only, never on none', async () => {
    who.role = 'signatory'
    who.terms = {
      open: true,
      nav: { value: 1 },
      availableScaled: 0,
      dates: { lastDay: '2026-12-31', centralisation: '2027-01-05' },
    }
    expect((await redeemAction('h-1', position, x, evergreen))?.action != null).toBe(true)
    const none = { ...position, unitsScaled: 0 } as Position
    expect(await redeemAction('h-1', none, x, evergreen)).toBe(null)
  })

  it('is not offered to a viewer or a preparer, whom core refuses: the line names who asks', async () => {
    // `core` answers the terms to a signatory alone: a reader is told from the fund's liquidity.
    who.terms = null as never
    for (const role of ['viewer', 'preparer']) {
      who.role = role
      expect(await redeemAction('h-1', position, x, evergreen)).toEqual({
        action: null,
        viewer: LINE,
      })
    }
  })

  it('says nothing to a viewer on a fund that takes no request', async () => {
    who.role = 'viewer'
    expect(await redeemAction('h-1', position, x, closed)).toBe(null)
    expect(await redeemAction('h-1', position, x, null)).toBe(null)
  })
})
