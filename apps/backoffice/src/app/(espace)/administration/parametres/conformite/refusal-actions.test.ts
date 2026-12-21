import { beforeEach, describe, expect, it, vi } from 'vitest'

// BO-94 « Conformité »'s second part (#574): what its panels send `core`, only what they changed,
// on top of what `core` holds at that moment, and nothing when nothing changed. `core` and Next's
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

const { removeShareable, saveReasonText, saveShareable, saveValidity } = await import(
  './refusal-actions'
)

const BACK = '/administration/parametres/conformite'
const only = new RegExp(`^redirect ${BACK}$`)
const done = (what: string) => new RegExp(`^redirect ${BACK}\\?fait=${what}$`)
const failed = (why: string) => new RegExp(`^redirect ${BACK}\\?erreur=${why}$`)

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
  registerExtractMonths: 3,
  reasons: {
    bills: 'too_old',
    home_insurance: 'too_old',
    tax_notice: 'too_old',
    identity: 'expired',
    company_register_extract: 'too_old',
  },
}
const A = { label: 'Dossier incomplet', ...T }
const B = { label: 'Part fermée', ...T }

function holds(values: Record<string, unknown> = {}) {
  const all = {
    'compliance.refusal_texts': TEXTS,
    'compliance.shareable_reasons': [A, B],
    'file.proof_max_months': 3,
    'file.piece_validity': VALIDITY,
    'file.id_card_extension': true,
    ...values,
  }
  core.bo.parameters.mockResolvedValue(Object.entries(all).map(([key, value]) => ({ key, value })))
}

function form(fields: Record<string, string>) {
  const f = new FormData()
  for (const [k, v] of Object.entries(fields)) f.append(k, v)
  return f
}

const sent = () =>
  core.write.mock.calls.map(([path, body]) => [
    decodeURIComponent(String(path).replace('parameters/', '')),
    (body as { value: unknown }).value,
  ])

beforeEach(() => {
  core.write.mockReset()
  core.write.mockResolvedValue({ status: 200, body: {} })
  holds()
})

describe('« Modifier un motif de refus »', () => {
  it('sends the reason’s two texts, the others as `core` holds them now', async () => {
    const now = { ...TEXTS, wrong_type: { fr: 'D’un collègue.', en: 'A colleague’s.' } }
    holds({ 'compliance.refusal_texts': now })
    const typed = { reason: 'illegible', fr: ' Flou. ', en: 'Blurred.' }
    await expect(saveReasonText(form(typed))).rejects.toThrow(done('reason.saved'))
    expect(sent()).toEqual([
      ['compliance.refusal_texts', { ...now, illegible: { fr: 'Flou.', en: 'Blurred.' } }],
    ])
  })

  it('sends nothing unchanged, nor a text missing, nor « Autre »', async () => {
    await expect(saveReasonText(form({ reason: 'illegible', ...T }))).rejects.toThrow(only)
    await expect(saveReasonText(form({ reason: 'illegible', fr: 'a', en: '' }))).rejects.toThrow(
      failed('invalid.texts'),
    )
    await expect(saveReasonText(form({ reason: 'other', fr: 'a', en: 'b' }))).rejects.toThrow(
      failed('unavailable'),
    )
    expect(sent()).toEqual([])
  })
})

describe('« Modifier la validité d’une pièce »', () => {
  it('sends the bills’ months as their own value, the reason in the validity', async () => {
    await expect(
      saveValidity(form({ row: 'bills', months: '6', motif: 'expired' })),
    ).rejects.toThrow(done('validity.saved'))
    expect(sent()).toEqual([
      ['file.proof_max_months', 6],
      ['file.piece_validity', { ...VALIDITY, reasons: { ...VALIDITY.reasons, bills: 'expired' } }],
    ])
  })

  it('sends a dated row’s months in the validity, and the identity card’s extension', async () => {
    await expect(
      saveValidity(form({ row: 'company_register_extract', months: '12', motif: 'too_old' })),
    ).rejects.toThrow(done('validity.saved'))
    expect(sent()).toEqual([['file.piece_validity', { ...VALIDITY, registerExtractMonths: 12 }]])
    core.write.mockClear()
    // Unticked, the box posts nothing: the extension is turned off.
    await expect(saveValidity(form({ row: 'identity', motif: 'expired' }))).rejects.toThrow(
      done('validity.saved'),
    )
    expect(sent()).toEqual([['file.id_card_extension', false]])
  })

  it('sends nothing unchanged, nor months out of bounds, nor « Autre »', async () => {
    await expect(
      saveValidity(form({ row: 'bills', months: '3', motif: 'too_old' })),
    ).rejects.toThrow(only)
    await expect(
      saveValidity(form({ row: 'identity', motif: 'expired', extension: 'on' })),
    ).rejects.toThrow(only)
    await expect(
      saveValidity(form({ row: 'bills', months: '36', motif: 'too_old' })),
    ).rejects.toThrow(failed('invalid.months'))
    await expect(saveValidity(form({ row: 'bills', months: '3', motif: 'other' }))).rejects.toThrow(
      failed('unavailable'),
    )
    expect(sent()).toEqual([])
  })
})

describe('« Motifs partageables d’un refus »', () => {
  const C = { label: 'Résidence', fr: 'Ailleurs.', en: 'Elsewhere.' }
  it('adds a reason last, over a colleague’s change since', async () => {
    const colleague = { label: 'Part fermée', fr: 'Changé.', en: 'Changed.' }
    holds({ 'compliance.shareable_reasons': [A, colleague] })
    await expect(saveShareable(form({ was: '', ...C }))).rejects.toThrow(done('shareable.added'))
    expect(sent()).toEqual([['compliance.shareable_reasons', [A, colleague, C]]])
  })

  it('adds none past `core`’s thirty, but still changes one', async () => {
    const thirty = Array.from({ length: 30 }, (_, i) => ({ label: `Motif ${i}`, ...T }))
    holds({ 'compliance.shareable_reasons': thirty })
    await expect(saveShareable(form({ was: '', ...C }))).rejects.toThrow(
      failed('invalid.value.reasons_with_texts'),
    )
    expect(sent()).toEqual([])
    await expect(saveShareable(form({ was: 'Motif 0', ...C }))).rejects.toThrow(
      done('shareable.saved'),
    )
    expect(sent()).toEqual([['compliance.shareable_reasons', [C, ...thirty.slice(1)]]])
  })

  it('changes the reason the panel showed, by its label', async () => {
    const next = { label: 'Part non ouverte', fr: 'Fermée.', en: 'Closed.' }
    await expect(saveShareable(form({ was: 'Part fermée', ...next }))).rejects.toThrow(
      done('shareable.saved'),
    )
    expect(sent()).toEqual([['compliance.shareable_reasons', [A, next]]])
  })

  it('refuses a label taken, sends nothing unchanged', async () => {
    await expect(
      saveShareable(form({ was: '', ...C, label: 'dossier  INCOMPLET' })),
    ).rejects.toThrow(failed('invalid.value.labels_once'))
    await expect(saveShareable(form({ was: 'Part fermée', ...B }))).rejects.toThrow(only)
    // The reason changed was removed since: nothing is sent.
    await expect(saveShareable(form({ was: 'Partie', ...C }))).rejects.toThrow(failed('notfound'))
    expect(sent()).toEqual([])
  })

  it('removes a reason once confirmed; gone already, nothing is sent', async () => {
    await expect(removeShareable(form({ label: 'Dossier incomplet' }))).rejects.toThrow(
      done('shareable.removed'),
    )
    expect(sent()).toEqual([['compliance.shareable_reasons', [B]]])
    core.write.mockClear()
    await expect(removeShareable(form({ label: 'Partie' }))).rejects.toThrow(only)
    expect(sent()).toEqual([])
  })
})
