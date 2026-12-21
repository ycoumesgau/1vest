import { beforeEach, describe, expect, it, vi } from 'vitest'

// BO-94 « Conformité »'s writes (#574): what they send `core`, only what the panel changed, on top
// of what `core` holds at that moment, and nothing when nothing changed. `core` and Next's
// redirect and cache are stood in for.
const core = vi.hoisted(() => ({ bo: { parameters: vi.fn() }, write: vi.fn() }))
vi.mock('../../../../../lib/core', () => core)
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))
vi.mock('@1vest/portal/server', () => ({ PATHS: { signIn: '/connexion' } }))

const { saveCountries, saveDurations, saveFactor, saveSectors } = await import('./actions')

const BACK = '/administration/parametres/conformite'
/** Back to the page, with no outcome: the panel closes, nothing was saved. */
const only = new RegExp(`^redirect ${BACK}$`)
const GRID = {
  pep: 'enhanced',
  screening: 'enhanced_escalation',
  country: 'enhanced',
  sector: 'one_up',
  payer_amount: 'enhanced',
  entity_chain: 'one_up',
  regulated: 'simplified',
}

/** What `core` holds now. */
function holds(values: Record<string, unknown>) {
  core.bo.parameters.mockResolvedValue(
    Object.entries(values).map(([key, value]) => ({ key, value })),
  )
}

function form(fields: Record<string, string | string[]>) {
  const f = new FormData()
  for (const [k, v] of Object.entries(fields))
    for (const one of Array.isArray(v) ? v : [v]) f.append(k, one)
  return f
}

/** The PUTs sent, as `[key, value]`. */
const sent = () =>
  core.write.mock.calls.map(([path, body]) => [
    decodeURIComponent(String(path).replace('parameters/', '')),
    (body as { value: unknown }).value,
  ])

beforeEach(() => {
  core.write.mockReset()
  core.write.mockResolvedValue({ status: 200, body: {} })
})

describe('« Durées de revue et de criblage »', () => {
  const shown = JSON.stringify({ years: { enhanced: 1, standard: 3, simplified: 5 }, rescreen: 30 })

  it('sends only the field typed otherwise, a colleague’s change since kept', async () => {
    // Shown 1/3/5 and 30 days; a colleague saved 60 days since; this page typed 4 years.
    holds({
      'compliance.review_period_years': { enhanced: 1, standard: 3, simplified: 5 },
      'compliance.rescreen_days': 60,
    })
    const f = form({ enhanced: '1', standard: '4', simplified: '5', rescreen: '30', shown })
    await expect(saveDurations(f)).rejects.toThrow(`redirect ${BACK}?fait=durations.saved`)
    expect(sent()).toEqual([
      ['compliance.review_period_years', { enhanced: 1, standard: 4, simplified: 5 }],
    ])
  })

  it('sends nothing for a field read wrong', async () => {
    holds({
      'compliance.review_period_years': { enhanced: 1, standard: 3, simplified: 5 },
      'compliance.rescreen_days': 30,
    })
    const f = form({ enhanced: '2', standard: '3', simplified: '5', rescreen: '30', shown })
    await expect(saveDurations(f)).rejects.toThrow(`redirect ${BACK}?erreur=invalid.durations`)
    expect(sent()).toEqual([])
  })
})

describe('« Modifier un facteur »', () => {
  it('sends the whole grid as held, with the one factor changed', async () => {
    holds({ 'compliance.risk_grid': { ...GRID, sector: 'enhanced' } })
    await expect(saveFactor(form({ factor: 'pep', effect: 'one_up' }))).rejects.toThrow(
      `redirect ${BACK}?fait=factor.saved`,
    )
    expect(sent()).toEqual([
      ['compliance.risk_grid', { ...GRID, sector: 'enhanced', pep: 'one_up' }],
    ])
  })

  it('sends nothing, and logs nothing, for the effect the factor already has', async () => {
    holds({ 'compliance.risk_grid': GRID })
    await expect(saveFactor(form({ factor: 'pep', effect: 'enhanced' }))).rejects.toThrow(only)
    expect(sent()).toEqual([])
  })
})

describe('« Pays à risque »', () => {
  it('applies what the panel changed over what `core` holds now', async () => {
    // Shown IR, KP; a colleague added ML since; this panel added SY and removed KP.
    holds({ 'compliance.countries_at_risk': ['IR', 'KP', 'ML'] })
    const f = form({ codes: '["IR","SY"]', shown: '["IR","KP"]' })
    await expect(saveCountries(f)).rejects.toThrow(`redirect ${BACK}?fait=countries.saved`)
    expect(sent()).toEqual([['compliance.countries_at_risk', ['IR', 'ML', 'SY']]])
  })

  it('sends nothing for a list left as it was', async () => {
    holds({ 'compliance.countries_at_risk': ['IR', 'KP'] })
    const f = form({ codes: '["IR","KP"]', shown: '["IR","KP"]' })
    await expect(saveCountries(f)).rejects.toThrow(only)
    expect(sent()).toEqual([])
  })
})

describe('« Secteurs à risque »', () => {
  const codes = ['naf_a', 'naf_b', 'crypto_assets']

  it('keeps a ticked code only among those `core` offers, a colleague’s tick kept', async () => {
    // Shown: crypto_assets at risk; a colleague ticked naf_a since; this panel ticked naf_b and a
    // code `core` does not offer.
    holds({ 'compliance.sectors': { codes, atRisk: ['crypto_assets', 'naf_a'] } })
    const f = form({ risk: ['crypto_assets', 'naf_b', 'forged'], shown: '["crypto_assets"]' })
    await expect(saveSectors(f)).rejects.toThrow(`redirect ${BACK}?fait=sectors.saved`)
    expect(sent()).toEqual([
      ['compliance.sectors', { codes, atRisk: ['crypto_assets', 'naf_a', 'naf_b'] }],
    ])
  })

  it('sends nothing when no box changed', async () => {
    holds({ 'compliance.sectors': { codes, atRisk: ['crypto_assets'] } })
    const f = form({ risk: ['crypto_assets'], shown: '["crypto_assets"]' })
    await expect(saveSectors(f)).rejects.toThrow(only)
    expect(sent()).toEqual([])
  })
})
