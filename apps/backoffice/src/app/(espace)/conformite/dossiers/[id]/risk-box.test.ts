import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { Risk, RiskFactor } from '../../../../../lib/risk'

// BO-41 « Risque » (D3 v150 `BO-41-decision`, v181 `BO-41-mise-a-jour-decision`, v185): the grid
// `core` reads, as the table shows it. `core` stood in for.
vi.mock('@1vest/portal/server', () => ({ callCore: vi.fn(), caller: vi.fn() }))
vi.mock('../../../actions', () => ({ requirementAction: vi.fn(), fileAction: vi.fn() }))

const { formatsOf } = await import('../../../../../lib/formats')
const { RiskBox } = await import('./parts')

type Props = Parameters<typeof RiskBox>[0]
const w = formatsOf('fr') as unknown as Props['w']
const name: Props['name'] = (id) => (id === 'u-isabelle' ? 'Isabelle K. (vous)' : null)
const file = { vigilanceLevel: 'standard', riskScore: null } as unknown as Props['file']

const factors = (over: Partial<Record<string, Partial<RiskFactor>>> = {}): RiskFactor[] =>
  (
    [
      {
        code: 'pep',
        effect: 'enhanced',
        origin: {
          kind: 'pep',
          declaredOn: '2026-11-08',
          confirmedOn: null,
          screenedOn: '2026-11-09',
        },
      },
      {
        code: 'screening',
        effect: 'enhanced_escalation',
        origin: {
          kind: 'screening',
          screenedOn: '2026-11-09',
          possible: 1,
          pending: 0,
          cleared: 0,
          clearedOn: null,
          confirmed: 1,
          confirmedOn: '2026-11-12',
          confirmedBy: 'u-isabelle',
        },
      },
      {
        code: 'country',
        effect: 'enhanced',
        origin: { kind: 'country', residence: 'FR', nationalities: ['FR'] },
      },
      {
        code: 'sector',
        effect: 'one_up',
        origin: { kind: 'sector', sector: 'naf_k', declaredOn: '2026-11-08' },
      },
      {
        code: 'payer_amount',
        effect: 'one_up',
        origin: {
          kind: 'payer_amount',
          orders: 1,
          orderOn: '2026-11-09',
          paid: false,
          wealthDeclared: true,
        },
      },
    ] as Omit<RiskFactor, 'raised'>[]
  ).map((f) => ({ raised: false, ...f, ...(over[f.code] ?? {}) }) as RiskFactor)

const NEXT = { simplified: '2031-11-12', standard: '2029-11-12', enhanced: '2027-11-12' }
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

describe('« 2. Risque » of a first review', () => {
  const risk: Risk = {
    proposed: 'enhanced',
    escalation: true,
    factors: factors({ screening: { raised: true } }),
    before: null,
    nextReview: NEXT,
  }
  const html = renderToStaticMarkup(
    createElement(RiskBox, { file, risk, w, name, hitHref: '/conformite/correspondances/h1' }),
  )
  it('says the level proposed and each factor with its origin and effect', () => {
    expect(text(html)).toContain('Niveau proposé : renforcée .')
    expect(text(html)).toContain(
      'Correspondance confirmée au criblage Présent 1 correspondance possible, confirmée le 12/11/2026 , par Isabelle K. (vous) Renforcée, et escalade',
    )
    expect(text(html)).toContain('Résidence : France. Nationalité : française')
    expect(text(html)).toContain('Un niveau au-dessus')
  })
  it('sets a raised factor in bold, and links the match to BO-43', () => {
    expect(html.includes('<b>Présent</b>')).toBe(true)
    expect(html.includes('href="/conformite/correspondances/h1"')).toBe(true)
    expect((html.match(/<b>/g) ?? []).length).toBe(2)
  })
})

describe('« 1. Risque, avant et après » of an update', () => {
  const before = {
    proposed: 'standard' as const,
    escalation: false,
    asOf: '2024-03-14T10:00:00Z',
    factors: factors(),
  }
  const risk: Risk = {
    proposed: 'enhanced',
    escalation: false,
    factors: factors({
      country: {
        raised: true,
        changed: true,
        origin: { kind: 'country', residence: 'BE', nationalities: ['FR'] },
      },
      sector: { changed: false },
    }),
    before,
    nextReview: NEXT,
  }
  const html = renderToStaticMarkup(createElement(RiskBox, { file, risk, w, name, update: true }))
  it('puts the approved file beside the update, and the level each proposes', () => {
    expect(text(html)).toContain('1. Risque, avant et après')
    expect(text(html)).toContain('Niveau proposé : renforcée , au lieu de standard au 14/03/2024.')
    expect(text(html)).toContain('Facteur Au 14/03/2024 Avec la mise à jour Effet si présent')
    expect(text(html)).toContain(
      'Absent Résidence : France Présent Résidence : Belgique. Changé Renforcée',
    )
    expect(text(html)).toContain('Situation inchangée')
    expect(text(html)).toContain('Niveau proposé Standard Renforcée')
  })
  it('sets a factor changed in bold even when it is not raised, as v181 draws Belgium', () => {
    const moved = factors({
      country: {
        changed: true,
        origin: { kind: 'country', residence: 'BE', nationalities: ['FR'] },
      },
    })
    const calm = renderToStaticMarkup(
      createElement(RiskBox, {
        file,
        risk: { ...risk, proposed: 'standard', factors: moved },
        w,
        name,
        update: true,
      }),
    )
    expect(calm.includes('<b>Absent</b>')).toBe(true)
    // The level in the lead and in the last row, and the one cell.
    expect((calm.match(/<b>/g) ?? []).length).toBe(3)
  })
})
