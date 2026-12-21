import type { Field, PayloadRequest } from 'payload'
import { describe, expect, it } from 'vitest'
import { Glossary, slugRule, urlRule } from './Glossary'

/** The lexicon's collection (#92): what a builder may write, and what nobody may remove. */
const field = (name: string) =>
  Glossary.fields.find((f) => 'name' in f && f.name === name) as Field & {
    access?: { update?: (args: unknown) => unknown }
  }
const builder = { user: { id: 1 } } as unknown as PayloadRequest

describe('the glossary collection', () => {
  it('takes a key of lowercase words joined by hyphens, nothing else', () => {
    for (const ok of ['dpi', 'valeur-liquidative', 'frais-d-entree', 'eltif-2']) {
      expect(slugRule(ok), ok).toBe(true)
    }
    for (const bad of [
      'DPI',
      'Valeur-Liquidative',
      'valeur liquidative',
      '-dpi',
      'dpi-',
      '',
      null,
    ]) {
      expect(typeof slugRule(bad), String(bad)).toBe('string')
    }
  })

  it('takes a source link only when it is secure', () => {
    expect(urlRule('https://www.amf-france.org/fr')).toBe(true)
    expect(urlRule(null)).toBe(true)
    expect(urlRule('')).toBe(true)
    for (const bad of ['http://www.amf-france.org', 'javascript:alert(1)', 'www.amf-france.org']) {
      expect(typeof urlRule(bad), bad).toBe('string')
    }
  })

  it('keeps every entry and its key: no delete, the key fixed once created', async () => {
    const remove = Glossary.access?.delete as (args: { req: PayloadRequest }) => unknown
    expect(await remove({ req: builder })).toBe(false)
    expect(field('slug').access?.update?.({ req: builder })).toBe(false)
    const update = Glossary.access?.update as (args: { req: PayloadRequest }) => unknown
    expect(await update({ req: builder })).toBe(true)
  })
})
