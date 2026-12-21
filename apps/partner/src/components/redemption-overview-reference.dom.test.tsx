// @vitest-environment happy-dom
// The firm's draft on the « Synthèse » has no reference until it is sent (D2 v182
// `PAR-21-rachat-suite` 8): « Donnée à l'envoi à la cliente », « au client », « au représentant
// légal ».
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

const draft = {
  id: 'r-draft',
  reference: null,
  status: 'draft',
  kind: 'units',
  amount: null,
  unitsScaled: 20,
  currency: 'EUR',
  requestedAt: '2026-12-01T09:12:00.000Z',
  updatedAt: '2026-12-01T09:12:00.000Z',
  confirmedAt: null,
  holder: { id: 'h-1', name: 'Camille Vasseur' },
  preparedBy: { userId: 'u-julien', name: 'Julien Abadie', firmId: 'f', firmName: 'C' },
  fund: { id: 'f', name: '1vest Capital Europe 3', shortName: 'VCE 3' },
  shareClass: { id: 'c-a', code: 'A', isin: null, unitDecimals: 0 },
  estimate: null,
  dates: { lastDay: '2026-12-21', centralisation: '2026-12-31', cutOffAt: '' },
  capped: false,
}
vi.mock('@1vest/portal/redemptions/server', () => ({
  redemptionCalls: () => ({
    list: async () => [{ id: 'r-draft', status: 'draft' }],
    detail: async () => draft,
  }),
}))
vi.mock('../app/(parcours)/clients/[id]/rachat/actions', () => ({
  withdrawRedemptionDraft: vi.fn(),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}))

const { redemptionOverview } = await import('./redemption-overview')

let root: Root | null = null
afterEach(() => {
  act(() => root?.unmount())
  root = null
})

async function reference(female: boolean, company = false) {
  const { boxes } = await redemptionOverview('h-1', female, 'fr', company)
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(<>{boxes}</>))
  const dt = [...document.querySelectorAll('dt')].find((d) => d.textContent === 'Référence')
  act(() => root?.unmount())
  root = null
  return (dt?.nextElementSibling?.textContent ?? '').replace(/[  ]/g, ' ')
}

describe('the draft’s « Référence » (D2 v182 `PAR-21-rachat-suite` 8)', () => {
  it('follows who will receive it', async () => {
    expect(await reference(true)).toBe('Donnée à l’envoi à la cliente')
    expect(await reference(false)).toBe('Donnée à l’envoi au client')
    expect(await reference(false, true)).toBe('Donnée à l’envoi au représentant légal')
  })
})
