import { describe, expect, it } from 'vitest'
import {
  coreReason,
  entryChange,
  labelKey,
  panelReason,
  pieceMessage,
  readMonths,
  readReasonTexts,
  readShareable,
  refusalsHeld,
  shareableEdit,
  shareableOf,
  textsOf,
  validityOf,
} from './refusal-params'

// BO-94 « Conformité », its second part (#574; D3 v189 `BO-94-motif`, `-validite`,
// `-partageable`, v190 states 2 to 4): what the page reads of `core`'s values, what a panel's
// fields say, and how a change lands on what `core` holds.
const x = (n: number) => 'x'.repeat(n)
const T = { fr: 'Texte.', en: 'Text.' }
const TEXTS = Object.fromEntries(
  [
    'illegible',
    'incomplete',
    'expired',
    'too_old',
    'wrong_person',
    'declaration_mismatch',
    'wrong_type',
  ].map((r) => [r, T]),
)
const VALIDITY = {
  homeInsuranceMonths: 3,
  registerExtractMonths: 6,
  reasons: {
    bills: 'too_old',
    home_insurance: 'too_old',
    tax_notice: 'too_old',
    identity: 'expired',
    company_register_extract: 'too_old',
  },
}
const field =
  (values: Record<string, string>) =>
  (name: string): string =>
    values[name] ?? ''

describe('what the page reads of `core`', () => {
  it('reads each section on its own, none when its value is unreadable', () => {
    const held = refusalsHeld(
      (k) =>
        ({
          'compliance.refusal_texts': TEXTS,
          'file.proof_max_months': 2,
          'file.piece_validity': VALIDITY,
          'file.id_card_extension': false,
          'compliance.shareable_reasons': [],
        })[k],
    )
    expect(held.texts?.illegible).toEqual(T)
    expect(held.validity).toEqual({
      months: { bills: 2, home_insurance: 3, company_register_extract: 6 },
      reasons: VALIDITY.reasons,
      idExtension: false,
    })
    expect(held.shareable).toEqual([])
    expect(refusalsHeld(() => undefined)).toEqual({
      texts: null,
      validity: null,
      shareable: null,
    })
    expect(textsOf({ ...TEXTS, illegible: { fr: 'a', en: '' } })).toBeNull()
    expect(validityOf(25, VALIDITY, true)).toBeNull()
    expect(
      validityOf(3, { ...VALIDITY, reasons: { ...VALIDITY.reasons, bills: 'other' } }, true),
    ).toBeNull()
    expect(validityOf(3, VALIDITY, 'yes')).toBeNull()
    expect(shareableOf([{ label: x(61), ...T }])).toBeNull()
  })

  it('fills a refusal’s message from the texts in the reader’s language, the panel’s names mapped', () => {
    const texts = {
      locale: 'en' as const,
      pieces: { wrong_person: 'Not yours.', illegible: 'Blurred.' },
      shareable: [],
    }
    const fallback = (k: string) => `fallback ${k}`
    expect(pieceMessage(texts, 'not_the_person', fallback)).toBe('Not yours.')
    expect(pieceMessage(texts, 'illegible', fallback)).toBe('Blurred.')
    expect(pieceMessage(null, 'not_as_declared', fallback)).toBe(
      'fallback bo.req.refuse.message.not_as_declared',
    )
    expect([coreReason('not_as_declared'), panelReason('declaration_mismatch')]).toEqual([
      'declaration_mismatch',
      'not_as_declared',
    ])
  })
})

describe('what a panel’s fields say (D3 v190 states 2 to 4)', () => {
  it('asks both texts of a reason, at most 300 characters, the count once over', () => {
    expect(readReasonTexts(field({ fr: ' Lisible. ', en: 'Legible.' }))).toEqual({
      value: { fr: 'Lisible.', en: 'Legible.' },
    })
    expect(readReasonTexts(field({ fr: x(300), en: x(300) }))).toEqual({
      value: { fr: x(300), en: x(300) },
    })
    expect(readReasonTexts(field({ fr: x(318), en: '  ' }))).toEqual({
      errors: {
        fr: { key: 'bo.params.re.error.long', values: { max: 300, n: 318 } },
        en: { key: 'bo.params.re.error.reason.en' },
      },
    })
  })

  it('asks a label no other reason has, case, accents and spaces aside', () => {
    const others = ['Dossier incomplet', 'Résidence hors du périmètre']
    const typed = { label: 'Part fermée', fr: 'Fermée.', en: 'Closed.' }
    expect(readShareable(field(typed), others)).toEqual({ value: typed })
    expect(readShareable(field({ ...typed, label: 'dossier  INCOMPLET' }), others)).toEqual({
      errors: { label: { key: 'bo.params.re.error.taken' } },
    })
    expect(
      readShareable(field({ ...typed, label: 'residence hors du perimetre' }), others),
    ).toEqual({ errors: { label: { key: 'bo.params.re.error.taken' } } })
    expect(readShareable(field({ label: x(61) }), others)).toEqual({
      errors: {
        label: { key: 'bo.params.re.error.long', values: { max: 60, n: 61 } },
        fr: { key: 'bo.params.re.error.shared.fr' },
        en: { key: 'bo.params.re.error.shared.en' },
      },
    })
    expect(readShareable(field({ ...typed, label: '' }), others)).toEqual({
      errors: { label: { key: 'bo.params.re.error.label' } },
    })
    expect(labelKey('  Résidence   Hors ')).toBe('residence hors')
  })

  it('takes a whole number of months from 1 to 24', () => {
    expect(readMonths(' 24 ')).toEqual({ value: 24 })
    expect(readMonths('1')).toEqual({ value: 1 })
    for (const bad of ['0', '25', '36', '2,5', '', 'trois'])
      expect(readMonths(bad)).toEqual({ error: { key: 'bo.params.re.error.months' } })
  })
})

describe('a change, over what `core` holds now', () => {
  const a = { label: 'Dossier incomplet', ...T }
  const b = { label: 'Part fermée', ...T }
  const c = { label: 'Résidence', ...T }
  it('adds last, changes and removes the reason the panel showed, a colleague’s change kept', () => {
    expect(shareableEdit([a, b], { was: null, next: c })).toEqual([a, b, c])
    const changed = { ...b, fr: 'Autre texte.' }
    expect(shareableEdit([a, b, c], { was: 'part FERMÉE', next: changed })).toEqual([a, changed, c])
    expect(shareableEdit([a, b, c], { was: 'Part fermée', next: null })).toEqual([a, c])
  })

  it('refuses a reason gone since, or a label another took since', () => {
    expect(shareableEdit([a], { was: 'Part fermée', next: b })).toBeNull()
    expect(
      shareableEdit([a, b], { was: null, next: { ...c, label: 'dossier incomplet' } }),
    ).toBeNull()
    expect(
      shareableEdit([a, b], { was: 'Part fermée', next: { ...b, label: 'Dossier incomplet' } }),
    ).toBeNull()
  })

  it('finds the latest change of one entry, none for an addition', () => {
    const line = (at: string, before: unknown, after: unknown) => ({
      at,
      by: { id: 'u', name: 'Isabelle Kerjean' },
      before,
      after,
    })
    const pick = (v: unknown) => (v as Record<string, number> | null)?.k
    const history = [
      line('2026-12-01T10:00:00Z', { k: 1 }, { k: 2 }),
      line('2026-12-03T10:00:00Z', { k: 2, j: 1 }, { k: 2, j: 2 }),
      line('2026-12-02T10:00:00Z', { k: 2 }, { k: 3 }),
    ]
    expect(entryChange(history, pick)).toMatchObject({ at: '2026-12-02T10:00:00Z', was: 2 })
    expect(entryChange([line('2026-12-01T10:00:00Z', {}, { k: 1 })], pick)).toBeNull()
    expect(entryChange([], pick)).toBeNull()
  })
})
