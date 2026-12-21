import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { Risk } from '../../../../lib/risk'

// BO-31's side box for compliance, now that `core` reads BO-41's grid (#574): its factors in
// words, never their codes. `core` stood in for.
vi.mock('@1vest/portal/server', () => ({ callCore: vi.fn(), caller: vi.fn() }))
vi.mock('../../actions', () => ({ requirementAction: vi.fn(), fileAction: vi.fn() }))

const { formatsOf } = await import('../../../../lib/formats')
const { VigilanceBox } = await import('./parts')

type Props = Parameters<typeof VigilanceBox>[0]
const w = formatsOf('fr') as unknown as Props['w']
const file = {
  vigilanceLevel: 'enhanced',
  approvedBy: null,
  approvedAt: null,
  nextReviewAt: null,
  riskReasons: [],
  blocks: [],
  status: 'in_review',
} as unknown as Props['file']
const risk = {
  proposed: 'enhanced',
  escalation: false,
  factors: [
    {
      code: 'pep',
      raised: true,
      effect: 'enhanced',
      origin: { kind: 'pep', declaredOn: '2026-11-08', confirmedOn: null, screenedOn: null },
    },
  ],
  before: null,
  nextReview: { simplified: '2031-11-12', standard: '2029-11-12', enhanced: '2027-11-12' },
} as Risk

describe('BO-31 « Vigilance », a factor raised by the grid', () => {
  it('names it as BO-41 does', () => {
    const html = renderToStaticMarkup(
      createElement(VigilanceBox, { file, risk, names: new Map(), w }),
    )
    expect(html.includes('Personne politiquement exposée, ou proche')).toBe(true)
    expect(/>pep</.test(html)).toBe(false)
  })
})
