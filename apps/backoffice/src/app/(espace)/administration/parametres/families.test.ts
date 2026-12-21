import { describe, expect, it } from 'vitest'
import { familiesHeld } from './families'

// BO-94 « Paramètres » (#574): the tab opens on the first family `core` holds values for, and no
// section leads to a family whose page could not show them (it would answer « Page introuvable »).
const compliance = [
  { key: 'compliance.risk_grid', value: { pep: 'enhanced' } },
  { key: 'compliance.review_period_years', value: { enhanced: 1, standard: 3, simplified: 5 } },
  { key: 'compliance.rescreen_days', value: 30 },
  { key: 'compliance.countries_at_risk', value: ['IR', 'KP'] },
  { key: 'compliance.sectors', value: { codes: ['naf_a'], atRisk: [] } },
]
const work = { key: 'work.task_delays', value: {} }
const keys = (params: { key: string; value: unknown }[]) => familiesHeld(params).map((f) => f.key)

describe('the families of « Paramètres »', () => {
  it('opens on « Conformité » when `core` holds all it shows, then « File de travail »', () => {
    expect(keys([...compliance, work])).toEqual(['compliance', 'work'])
    expect(familiesHeld([...compliance, work])[0]?.href).toBe(
      '/administration/parametres/conformite',
    )
  })

  it('leaves out « Conformité » when one of its values is missing or unreadable', () => {
    expect(keys([...compliance.slice(1), work])).toEqual(['work'])
    const bad = compliance.map((p) =>
      p.key === 'compliance.countries_at_risk' ? { ...p, value: ['ir'] } : p,
    )
    expect(keys([...bad, work])).toEqual(['work'])
    expect(keys([...compliance])).toEqual(['compliance'])
    expect(keys([])).toEqual([])
  })
})
