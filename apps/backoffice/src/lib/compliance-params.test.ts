import { describe, expect, it } from 'vitest'
import {
  addCountry,
  countriesOf,
  durationChanges,
  durationEdits,
  durationsOf,
  factorChange,
  factorKey,
  gridRows,
  isEuList,
  listChange,
  readDurations,
  sectorGroups,
  sectorsOf,
} from './compliance-params'

const typed = (values: Record<string, string>) => (name: string) => values[name] ?? ''
const fine = { enhanced: '1', standard: '3', simplified: '5', rescreen: '30' }

describe('BO-94 « Conformité »', () => {
  it('lists the seven factors in the canvas’s order, with the effect `core` holds', () => {
    const rows = gridRows({ pep: 'enhanced', regulated: 'simplified', sector: 'one_up', x: 'no' })
    expect(rows.map((r) => r.code)).toEqual([
      'pep',
      'screening',
      'country',
      'sector',
      'payer_amount',
      'entity_chain',
      'regulated',
    ])
    expect(rows.map((r) => r.effect)).toEqual([
      'enhanced',
      null,
      null,
      'one_up',
      null,
      null,
      'simplified',
    ])
    expect([factorKey('pep'), factorKey('entity_chain')]).toEqual([
      'bo.grid.factor.pep',
      'bo.params.co.factor.entity_chain',
    ])
  })

  it('reads the durations typed, each within its bounds (state 6)', () => {
    const error = (values: Record<string, string>, field: string) => {
      const read = readDurations(typed(values))
      return 'errors' in read ? read.errors[field as 'enhanced'] : undefined
    }
    expect(readDurations(typed({ ...fine, standard: ' 3 ' }))).toEqual({
      value: { years: { enhanced: 1, standard: 3, simplified: 5 }, rescreen: 30 },
    })
    // The EU AML Regulation's longest gaps (art. 26(2)): one year enhanced, five the others.
    expect(
      readDurations(typed({ ...fine, enhanced: '1', standard: '5', simplified: '5' })),
    ).toHaveProperty('value')
    for (const bad of ['2', '0'])
      expect(error({ ...fine, enhanced: bad }, 'enhanced')).toEqual({
        key: 'bo.params.co.error.years.one',
      })
    expect(readDurations(typed({ ...fine, rescreen: '365' }))).toHaveProperty('value')
    for (const bad of ['0', '-1', '', 'deux', '6'])
      expect(error({ ...fine, simplified: bad }, 'simplified')).toEqual({
        key: 'bo.params.co.error.years.range',
      })
    for (const bad of ['1,5', '2.5'])
      expect(error({ ...fine, standard: bad }, 'standard')).toEqual({
        key: 'bo.params.co.error.years.whole',
      })
    expect(error({ ...fine, rescreen: '366' }, 'rescreen')).toEqual({
      key: 'bo.params.co.error.days.range',
    })
    expect(error({ ...fine, rescreen: '7,5' }, 'rescreen')).toEqual({
      key: 'bo.params.co.error.days.whole',
    })
  })

  it('says a closer review after a wider one under the closer, with the wider’s years', () => {
    const next = readDurations(typed({ ...fine, standard: '5', simplified: '4' }))
    expect(next).toEqual({
      errors: { standard: { key: 'bo.params.co.error.after.standard', values: { n: 4 } } },
    })
    // Equal periods are in order; a field already wrong is not compared.
    expect(readDurations(typed({ ...fine, standard: '5', simplified: '5' }))).toHaveProperty(
      'value',
    )
    const wrong = readDurations(typed({ ...fine, standard: '5', simplified: 'x' }))
    expect('errors' in wrong && Object.keys(wrong.errors)).toEqual(['simplified'])
  })

  it('counts the fields that differ from what `core` holds', () => {
    const held = { years: { enhanced: 1, standard: 3, simplified: 5 }, rescreen: 30 }
    expect(durationChanges(held, typed(fine))).toBe(0)
    expect(durationChanges(held, typed({ ...fine, enhanced: ' 1 ' }))).toBe(0)
    expect(durationChanges(held, typed({ ...fine, enhanced: '2', rescreen: '31' }))).toBe(2)
    expect(durationsOf({ enhanced: 1, standard: 3 }, 30)).toBeNull()
    expect(durationsOf({ enhanced: 1, standard: 3, simplified: 5 }, 0)).toBeNull()
  })

  it('finds a factor’s latest change in the grid’s history, and what it was', () => {
    const by = { id: 'u1', name: 'Camille Rousseau' }
    const history = [
      {
        before: { country: 'enhanced', pep: 'enhanced' },
        after: { country: 'one_up', pep: 'enhanced' },
        by,
        at: '2026-12-07T10:00:00.000Z',
      },
      {
        before: { country: 'one_up', pep: 'enhanced' },
        after: { country: 'one_up', pep: 'enhanced_escalation' },
        by: null,
        at: '2026-12-07T11:00:00.000Z',
      },
      {
        before: null,
        after: { country: 'enhanced', pep: 'enhanced' },
        by: null,
        at: '2026-12-01T09:00:00.000Z',
      },
    ]
    expect(factorChange(history, 'country')).toEqual({
      at: '2026-12-07T10:00:00.000Z',
      by,
      was: 'enhanced',
    })
    expect(factorChange(history, 'pep')?.was).toBe('enhanced')
    expect(factorChange(history, 'sector')).toBeNull()
  })

  it('knows the EU’s list in any order, and splits the sectors as the panel shows them', () => {
    const eu = ['RU', 'KP', 'IR', 'AF', 'DZ', 'AO', 'BO', 'VG', 'CM', 'CI', 'CD', 'HT', 'KE']
    const rest = ['LA', 'LB', 'MC', 'MM', 'NA', 'NP', 'SS', 'SY', 'TT', 'VU', 'VE', 'VN', 'YE']
    expect(isEuList([...eu, ...rest])).toBe(true)
    expect(isEuList([...eu, ...rest, 'ML'])).toBe(false)
    expect(isEuList([...eu, ...rest.slice(1), 'ML'])).toBe(false)
    expect(sectorGroups(['naf_a', 'art_antiques', 'naf_b', 'crypto'])).toEqual({
      apart: ['art_antiques', 'crypto'],
      naf: ['naf_a', 'naf_b'],
    })
  })

  it('adds a country after the others, once', () => {
    expect(addCountry(['SY', 'IR'], 'ML')).toEqual({ added: true, list: ['SY', 'IR', 'ML'] })
    expect(addCountry(['SY', 'IR'], 'SY')).toEqual({ added: false })
  })

  it('sends only what was typed, on top of what `core` holds now', () => {
    const d = (e: number, s: number, x: number, r: number) => ({
      years: { enhanced: e, standard: s, simplified: x },
      rescreen: r,
    })
    // Shown 1/3/5 and 30; a colleague saved 60 days since; this page typed 2 years.
    expect(durationEdits(d(1, 3, 5, 30), d(2, 3, 5, 30), d(1, 3, 5, 60))).toEqual(d(2, 3, 5, 60))
    // Nothing typed: what `core` holds, whatever the page showed.
    expect(durationEdits(d(1, 3, 5, 30), d(1, 3, 5, 30), d(1, 2, 5, 60))).toEqual(d(1, 2, 5, 60))
  })

  it('reads a posted list of countries and the sectors as `core` takes them', () => {
    expect(countriesOf(['IR', 'KP'])).toEqual(['IR', 'KP'])
    for (const bad of [['ir'], ['IR', 'IR'], ['IRN'], 'IR', null, [1]])
      expect(countriesOf(bad)).toBeNull()
    expect(sectorsOf({ codes: ['naf_a', 'crypto_assets'], atRisk: ['crypto_assets'] })).toEqual({
      codes: ['naf_a', 'crypto_assets'],
      atRisk: ['crypto_assets'],
    })
    for (const bad of [null, { codes: ['naf_a'] }, { codes: 'naf_a', atRisk: [] }, [1]])
      expect(sectorsOf(bad)).toBeNull()
  })

  it('finds a list’s latest change and the list before it', () => {
    const by = { id: 'u1', name: 'Camille Rousseau' }
    expect(
      listChange([
        { before: null, after: ['IR'], by: null, at: '2026-12-01T09:00:00.000Z' },
        { before: ['IR'], after: ['IR', 'ML'], by, at: '2026-12-07T10:00:00.000Z' },
        { before: ['IR', 'ML'], after: ['IR', 'ML'], by: null, at: '2026-12-07T11:00:00.000Z' },
      ]),
    ).toEqual({ at: '2026-12-07T10:00:00.000Z', by, was: ['IR'] })
    expect(listChange([])).toBeNull()
  })
})
