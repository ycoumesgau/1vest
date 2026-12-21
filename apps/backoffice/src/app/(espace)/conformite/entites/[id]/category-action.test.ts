import { beforeEach, describe, expect, it, vi } from 'vitest'

// BO-42 « 5. Catégorie d'investisseur » (D3 v186 state 1): « Enregistrer » sends the regulated
// status first, when the block asks it, then the category; the first refused stops the second.
const core = vi.hoisted(() => ({ write: vi.fn() }))
vi.mock('../../../../../lib/core', () => core)
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))
vi.mock('@1vest/portal/server', () => ({ PATHS: { signIn: '/connexion' } }))

const { categoryAction } = await import('./actions')

const form = (values: Record<string, string>) => {
  const data = new FormData()
  for (const [k, v] of Object.entries(values)) data.set(k, v)
  return data
}

beforeEach(() => core.write.mockReset())

describe('the investor category retained from BO-42', () => {
  it('retains the class alone when no status is declared', async () => {
    core.write.mockResolvedValue({ status: 200, body: {} })
    await expect(categoryAction(form({ file: 'f1', value: 'retail' }))).rejects.toThrow(
      'redirect /conformite/entites/f1?fait=file.retain_category',
    )
    expect(core.write.mock.calls).toEqual([
      ['files/f1/actions/retain_category', { value: 'retail' }],
    ])
  })

  it('sends the refusal’s reason with « Non professionnel », and none when it is empty (#1133)', async () => {
    core.write.mockResolvedValue({ status: 200, body: {} })
    await expect(
      categoryAction(form({ file: 'f1', value: 'retail', refusal: ' Seuils non atteints ' })),
    ).rejects.toThrow('fait=file.retain_category')
    await expect(
      categoryAction(form({ file: 'f1', value: 'retail', refusal: '   ' })),
    ).rejects.toThrow('fait=file.retain_category')
    expect(core.write.mock.calls).toEqual([
      ['files/f1/actions/retain_category', { value: 'retail', reason: 'Seuils non atteints' }],
      ['files/f1/actions/retain_category', { value: 'retail' }],
    ])
  })

  it('sets the status aside with its reason, then retains the class', async () => {
    core.write.mockResolvedValue({ status: 200, body: {} })
    await expect(
      categoryAction(
        form({ file: 'f1', status: 'set_aside', reason: ' Hors fonds ', value: 'retail' }),
      ),
    ).rejects.toThrow('fait=file.retain_category')
    expect(core.write.mock.calls).toEqual([
      ['files/f1/actions/set_aside_regulated_status', { reason: 'Hors fonds' }],
      ['files/f1/actions/retain_category', { value: 'retail' }],
    ])
  })

  it('stops at a refusal and reopens the form with its error', async () => {
    core.write.mockResolvedValueOnce({
      status: 400,
      body: { error: 'invalid', fields: { reason: 'required' } },
    })
    await expect(
      categoryAction(form({ file: 'f1', status: 'set_aside', value: 'retail' })),
    ).rejects.toThrow(
      'redirect /conformite/entites/f1?categorie=modifier&erreur=invalid.reason.required',
    )
    expect(core.write.mock.calls.length).toBe(1)
  })
  it('changes the class alone after « Modifier » on a decided status', async () => {
    core.write.mockResolvedValue({ status: 200, body: {} })
    for (const [status, current] of [
      ['confirm', 'confirmed'],
      ['set_aside', 'not_retained'],
    ] as const) {
      core.write.mockClear()
      await expect(
        categoryAction(form({ file: 'f1', status, current, reason: 'Vu', value: 'retail' })),
      ).rejects.toThrow('fait=file.retain_category')
      expect(core.write.mock.calls).toEqual([
        ['files/f1/actions/retain_category', { value: 'retail' }],
      ])
    }
    // Changed from not retained to confirmed: the confirmation goes, with its reason.
    core.write.mockClear()
    await expect(
      categoryAction(
        form({
          file: 'f1',
          status: 'confirm',
          current: 'not_retained',
          reason: 'Lu',
          value: 'retail',
        }),
      ),
    ).rejects.toThrow('fait=file.retain_category')
    expect(core.write.mock.calls[0]).toEqual([
      'files/f1/actions/confirm_regulated_status',
      { reason: 'Lu' },
    ])
  })
})
