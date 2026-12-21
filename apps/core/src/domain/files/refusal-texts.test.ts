import { describe, expect, it } from 'vitest'
import { parameterCheck } from '../parameters/service'
import { FILE_DEFAULTS, VALIDITY_PARAMETER } from './parameters'
import { REFUSAL_REASONS } from './refusal'
import {
  REFUSAL_TEXTS_DEFAULT,
  REFUSAL_TEXTS_PARAMETER,
  SHAREABLE_REASONS_DEFAULT,
  SHAREABLE_REASONS_PARAMETER,
  TEXTED_REASONS,
} from './refusal-texts'

// BO-94 « Conformité », its second part (#574; D3 v189 `BO-94-motif`, `-validite`, `-partageable`,
// v190's states 2 to 4): what `core` accepts for each, the defaults included.
const x = (n: number) => 'x'.repeat(n)

describe('the texts of a piece’s refusal', () => {
  const check = parameterCheck(REFUSAL_TEXTS_PARAMETER)
  it('holds every reason but « Autre », each in French and in English, 300 characters at most', () => {
    expect(TEXTED_REASONS).toEqual(REFUSAL_REASONS.filter((r) => r !== 'other'))
    expect(check?.(REFUSAL_TEXTS_DEFAULT)).toBeNull()
    const d = REFUSAL_TEXTS_DEFAULT
    for (const bad of [
      { ...d, illegible: { fr: d.illegible.fr, en: '' } },
      { ...d, illegible: { fr: x(301), en: d.illegible.en } },
      { ...d, illegible: { fr: ` ${d.illegible.fr}`, en: d.illegible.en } },
      { ...d, other: { fr: 'a', en: 'b' } },
      { ...d, illegible: { ...d.illegible, de: 'c' } },
      Object.fromEntries(Object.entries(d).slice(1)),
    ])
      expect(check?.(bad)).toEqual({ value: 'texts_fr_en_per_reason' })
    expect(check?.({ ...d, illegible: { fr: x(300), en: x(300) } })).toBeNull()
  })
})

describe('the shareable reasons of a refused file', () => {
  const check = parameterCheck(SHAREABLE_REASONS_PARAMETER)
  it('holds labels of 60 characters once each, their texts of 300, none at all allowed', () => {
    expect(check?.(SHAREABLE_REASONS_DEFAULT)).toBeNull()
    expect(check?.([])).toBeNull()
    const one = { label: 'Dossier incomplet', fr: 'Texte.', en: 'Text.' }
    expect(check?.([{ ...one, label: x(60) }])).toBeNull()
    expect(
      check?.(Array.from({ length: 30 }, (_, i) => ({ ...one, label: `Motif ${i}` }))),
    ).toBeNull()
    for (const bad of [
      [{ ...one, label: x(61) }],
      [{ ...one, fr: x(301) }],
      [{ ...one, en: '' }],
      [{ ...one, extra: 1 }],
      [{ label: 'Sans textes' }],
      Array.from({ length: 31 }, (_, i) => ({ ...one, label: `Motif ${i}` })),
      'Dossier incomplet',
    ])
      expect(check?.(bad)).toEqual({ value: 'reasons_with_texts' })
    // The same label twice, case, accents and spaces aside (state 4: « Ce motif existe déjà »).
    expect(check?.([one, { ...one, label: 'dossier  INCOMPLET' }])).toEqual({
      value: 'labels_once',
    })
    expect(check?.([one, { ...one, label: 'Résidence' }, { ...one, label: 'residence' }])).toEqual({
      value: 'labels_once',
    })
  })
})

describe('« Validité des pièces »', () => {
  const check = parameterCheck(VALIDITY_PARAMETER)
  const v = FILE_DEFAULTS.validity
  it('holds the months from 1 to 24 and a reason per row, never « Autre »', () => {
    expect(check?.(v)).toBeNull()
    expect(check?.({ ...v, homeInsuranceMonths: 24, registerExtractMonths: 1 })).toBeNull()
    for (const bad of [
      { ...v, homeInsuranceMonths: 25 },
      { ...v, registerExtractMonths: 0 },
      { ...v, homeInsuranceMonths: 1.5 },
      { ...v, reasons: { ...v.reasons, bills: 'other' } },
      { ...v, reasons: { ...v.reasons, identity: 'lost' } },
      { ...v, reasons: { ...v.reasons, bank_details: 'too_old' } },
      { ...v, extra: true },
      { homeInsuranceMonths: 3, registerExtractMonths: 3 },
    ])
      expect(check?.(bad)).toEqual({ value: 'months_1_to_24_and_a_reason_per_row' })
  })
})
