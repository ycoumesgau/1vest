import { beforeEach, describe, expect, it, vi } from 'vitest'

// D3 v221: a gesture on a person's card closes its point in block 3, with no banner (the frame
// draws none); a register's point keeps its banner (v219).
const core = vi.hoisted(() => ({ write: vi.fn() }))
vi.mock('../../../../../lib/core', () => core)
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))
vi.mock('@1vest/portal/server', () => ({ PATHS: { signIn: '/connexion' } }))

const { registryReportAction } = await import('./actions')

const form = (values: Record<string, string>) => {
  const data = new FormData()
  for (const [k, v] of Object.entries(values)) data.set(k, v)
  return data
}

beforeEach(() => core.write.mockReset())

describe('the gestures on a person’s card', () => {
  it('goes back to BO-42 with a toast, no banner, the register’s keeping its own', async () => {
    core.write.mockResolvedValue({ status: 200, body: {} })
    const retain = { file: 'f1', action: 'retain_registry', reportId: 'p1', answer: 'Vu.' }
    await expect(
      registryReportAction(form({ ...retain, person: '1', gesture: 'document' })),
    ).rejects.toThrow(/^redirect \/conformite\/entites\/f1\?toast=retained&signalement=p1$/)
    await expect(
      registryReportAction(form({ ...retain, person: '1', gesture: 'empty' })),
    ).rejects.toThrow('?toast=empty&signalement=p1')
    await expect(registryReportAction(form(retain))).rejects.toThrow(
      'redirect /conformite/entites/f1?fait=file.retain_registry',
    )
    await expect(
      registryReportAction(
        form({
          file: 'f1',
          action: 'correct_person_report',
          reportId: 'p1',
          field: 'birth_date',
          value: '14/03/1962',
          documentId: 'cni',
        }),
      ),
    ).rejects.toThrow(/^redirect \/conformite\/entites\/f1\?toast=corrected&signalement=p1$/)
    expect(core.write.mock.calls[3]).toEqual([
      'files/f1/actions/correct_person_report',
      { reportId: 'p1', field: 'birth_date', value: '1962-03-14', documentId: 'cni' },
    ])
  })
})
