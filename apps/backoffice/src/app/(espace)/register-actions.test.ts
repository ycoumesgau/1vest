import { describe, expect, it, vi } from 'vitest'

// BO-42 « 3. Registres » (D3 v187): « Clore le point » and a request from a point send their
// fields to `core`; a request from a point goes back to the registers. `core` and Next stood in for.
const core = vi.hoisted(() => ({ write: vi.fn(), subscriptionOf: vi.fn() }))
vi.mock('../../lib/core', () => core)
vi.mock('../../lib/copilot', () => ({ decideDraft: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))
vi.mock('@1vest/portal/server', () => ({ PATHS: { signIn: '/connexion' } }))

const { fileAction } = await import('./actions')

const form = (values: Record<string, string>) => {
  const data = new FormData()
  for (const [k, v] of Object.entries(values)) data.set(k, v)
  return data
}

describe('the registers’ points from the back office', () => {
  it('closes a point with its outcome and reason, and comes back to the registers', async () => {
    core.write.mockResolvedValue({ status: 200, body: {} })
    await expect(
      fileAction(
        form({
          file: 'f1',
          action: 'close_register_gap',
          back: '/conformite/entites/f1',
          gapId: 'g1',
          outcome: 'explained',
          reason: 'Registre pas encore à jour',
        }),
      ),
    ).rejects.toThrow('redirect /conformite/entites/f1?fait=file.close_register_gap')
    expect(core.write.mock.calls.at(-1)).toEqual([
      'files/f1/actions/close_register_gap',
      { reason: 'Registre pas encore à jour', gapId: 'g1', outcome: 'explained' },
    ])
  })

  it('ties a request to its point and goes back to the registers, not to the decision', async () => {
    core.write.mockResolvedValue({ status: 201, body: {} })
    const base = { file: 'f1', action: 'request_info', back: '/conformite/dossiers/f1/demande' }
    await expect(
      fileAction(form({ ...base, subject: '3. Registres, Capital', registerGapId: 'g1' })),
    ).rejects.toThrow('redirect /conformite/entites/f1?fait=file.request_info')
    expect(core.write.mock.calls.at(-1)?.[1]).toEqual({
      subject: '3. Registres, Capital',
      registerGapId: 'g1',
    })
    await expect(fileAction(form({ ...base, subject: 'Kbis' }))).rejects.toThrow(
      'redirect /conformite/dossiers/f1?onglet=decision&fait=file.request_info',
    )
  })

  it('asks a person’s identity document from a report on her card, and only that item (#1095)', async () => {
    core.write.mockResolvedValue({ status: 201, body: {} })
    const base = { file: 'f1', action: 'request_info', back: '/conformite/dossiers/f1/demande' }
    const subject = 'Une pièce d’identité plus récente de Hugues Montclar'
    await expect(
      fileAction(
        form({
          ...base,
          subject,
          registryReportId: 'r1',
          requirementKind: 'people_identity_documents',
        }),
      ),
    ).rejects.toThrow('redirect /conformite/entites/f1?fait=file.request_info')
    expect(core.write.mock.calls.at(-1)?.[1]).toEqual({
      subject,
      registryReportId: 'r1',
      requirementKind: 'people_identity_documents',
    })
    // No other item rides on a report's request by the hidden field.
    await expect(
      fileAction(
        form({ ...base, subject, registryReportId: 'r1', requirementKind: 'annual_accounts' }),
      ),
    ).rejects.toThrow('redirect /conformite/entites/f1')
    expect(core.write.mock.calls.at(-1)?.[1]).toEqual({ subject, registryReportId: 'r1' })
  })

  it('goes back to BO-42 with a toast, no banner, after a request on a person’s card (D3 v225 8)', async () => {
    core.write.mockResolvedValue({ status: 201, body: {} })
    const base = { file: 'f1', action: 'request_info', back: '/conformite/dossiers/f1/demande' }
    await expect(
      fileAction(
        form({ ...base, subject: 'Une pièce', registryReportId: 'r1', personReport: '1' }),
      ),
    ).rejects.toThrow(/^redirect \/conformite\/entites\/f1\?toast=asked&signalement=r1$/)
    // Refused: back to the composer, the refusal under its field (v209), never BO-42.
    core.write.mockResolvedValue({
      status: 422,
      body: { error: 'invalid', fields: { dueOn: 'past' } },
    })
    await expect(
      fileAction(
        form({ ...base, subject: 'Une pièce', registryReportId: 'r1', personReport: '1' }),
      ),
    ).rejects.toThrow(/^redirect \/conformite\/dossiers\/f1\/demande\?erreur=/)
  })
})
