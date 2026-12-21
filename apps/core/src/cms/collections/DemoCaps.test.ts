import { describe, expect, it } from 'vitest'
import { LIMIT_MAX } from '../../domain/demo/limit-value'
import { closedField } from '../access'
import { capRule, DemoCaps } from './DemoCaps'

/** The value a builder writes in the admin: what `limitOf` reads, or empty for the code's. */
describe('a cap’s value in the CMS', () => {
  it('takes a whole number from 0 to the bound, or nothing', () => {
    for (const ok of [0, 1, 80, LIMIT_MAX, null, undefined])
      expect(capRule(ok), String(ok)).toBe(true)
  })

  it('refuses a negative, a fraction, a number past the bound or a text', () => {
    for (const bad of [-1, 1.5, LIMIT_MAX + 1, '20', Number.NaN]) {
      expect(typeof capRule(bad), String(bad)).toBe('string')
    }
  })
})

describe('the fields of a cap', () => {
  it('lets no one change a key, its description or the code’s value, only the value', () => {
    const field = (name: string) =>
      DemoCaps.fields.find((f) => 'name' in f && f.name === name) as {
        access?: { update?: unknown }
      }
    for (const name of ['key', 'description', 'standard']) {
      expect(field(name).access?.update, name).toBe(closedField)
    }
    expect(field('value').access?.update).toBe(undefined)
  })
})
